# Decisions behind the hands-free Paseo app

Every decision taken while building this, so a later agent can re-derive them instead of guessing.
Format: the question, the options, what was chosen, why, and what would change the answer.
The rebuild steps are in `GUIDE.md`.

## D1. Plugin or app patch?

- Question: hands-free voice on Android - can it be a Paseo plugin?
- Options: a plugin; a change to the app.
- Chosen: **app change**.
- Why: the plugin API contributes UI, hooks, MCP servers and agent tools, and `playAudio` for
  output. It cannot capture the microphone, start or stop a voice call, or read the audio session.
  A plugin cannot make voice mode hands-free.
- Revisit if: Paseo's plugin API grows voice-session control.

## D2. Which trigger starts the call?

- Question: earbud button, or the Android assistant gesture?
- Options: a MediaSession media button; register as the digital assistant (`ASSIST` intent).
- Chosen: **both**, with the assistant gesture as the primary, working path.
- Why: a passive MediaSession does not win Android's "media button session" (verified in the
  emulator: `dumpsys media_session` reports it null and the press goes to another app's session,
  usually Google Assistant's). The assistant gesture is routed by the OS to the chosen assistant
  app, so it is reliable.
- Cost: the user must set Paseo as the default digital assistant, which replaces Google Assistant
  for that gesture.
- Revisit if: Paseo becomes a full media app (foreground service), which would win the button but
  fight the music apps.

## D3. MediaSession design

- Chosen: **passive** - no playing state and no notification, just an active session with a
  media-button receiver.
- Why: a session in a playing state would steal play/pause from music apps. Passive means we only
  get the press when nothing else is playing.
- Known limit: that also means presses are often missed (`the tap gets missed a lot`).
- Revisit if: the captain prefers button priority over music control.

## D4. How the assistant launch is detected

- Chosen: the activity's launch intent is captured natively and consumed **once**
  (`consumeLaunchAction`), and a warm re-open is delivered as an `onAssistLaunch` event.
- Why: the intent persists for the activity's lifetime; without clearing it, every app start would
  re-trigger a call. `onNewIntent` covers presses while the app is already running.
- Revisit if: Paseo adds deep links that carry the intent.

## D5. Starting voice right after a cold start

- Chosen: **retry** every second for up to 30 seconds until the voice runtime is ready.
- Why: on a cold start neither the session list nor the voice runtime exists yet; the first
  attempt fails with `Voice runtime is not ready for host`.
- Revisit if: Paseo exposes a "runtime ready" hook.

## D6. Which session the call belongs to

- Chosen: the agent with the latest activity that is top-level (no parent), not archived, not
  closed.
- Why: subagents and archived schedule runs are noise; the captain wants their current
  conversation. The store can be stale right after a cold start, which the retry loop absorbs.
- Revisit if: the app exposes the session currently on screen.

## D7. Earbud button mapping

- Chosen: single press starts a call when idle, mutes while in a call; a double press (within
  500 ms) ends the call; a dedicated `KEYCODE_MUTE` mutes; the assistant gesture mutes when a call
  is already active.
- Why: one button cannot be three actions without gestures, and mute is the most frequent action
  during a call. Ending stays reachable but out of the way.
- Revisit if: the phone test shows accidental double presses.

## D8. Pi MCP-support probe (server side)

- Question: voice toggling took 10-20 s; where?
- Evidence: instrumented dev daemon showed ~90 % in `reloadAgentSession`, dominated by a full
  throwaway Pi boot in `detectMcpSupport` (`prepareMcpInjection` → probe → `get_commands`), plus
  Pi's own start.
- Chosen: **memoize the probe per client** (`this.mcpSupportProbe ??=`), keeping the reset on
  error.
- Why: the answer depends on the installed Pi and its extensions, not on the agent, cwd or
  session. Measured effect: MCP injection 3.7 s → 0 ms, toggle 10.8 s → 2.9 s (enable) and
  8.7 s → 2.4 s (disable).
- Trade-off: if the MCP adapter extension is installed while the daemon runs, the stale answer
  lasts until restart. The pre-existing code already tolerated that within a client's lifetime.
- Revisit if: Pi startup itself is worth attacking (see D9).

## D9. What is left of the startup time

- Measured: Pi boot with the real configuration answers in ~1.65 s versus ~0.18 s clean; a 3.5 MB
  session file adds nothing measurable. So ~1.5 s is loading the 7-9 installed packages and the
  local extension.
- Decision: **stop here**; trimming packages was done for `ask-secret` and `atrium` (unused) as
  hygiene, but the A/B runs are too noisy to claim a speedup.
- Revisit if: Pi upstream makes extension loading lazy, or a package turns out to be expensive
  under a proper benchmark.

## D10. Build and distribution

- Chosen: build from `main` with `npm run build:apk` (release, debug signing, package id
  `sh.paseo`), deliver as a Paseo asset plus an optional `trycloudflare` quick tunnel.
- Why: the phone cannot reach the LAN file server (router blocks it), the Paseo app already reaches
  the daemon through the relay, and the dogfood APK is the documented personal-use artifact.
- Cost: uninstalling the Play Store app before installing (signature differs).
- Revisit if: a proper signing key is set up, or the phone can reach the LAN.

## D11. Verification

- Chosen: an Android 35 emulator (`paseo-test`) for verification, never the captain's phone.
- Why: no device here; the emulator can prove intent capture, retry and navigation, though not the
  real earbud hardware.
- Known gap: a successful call start was not verified end-to-end in the emulator, because it would
  have started a call on a live agent.

## D12. Configurable earbud gestures

- Question: should tap gestures be remappable, and where does the mapping live?
- Options: native module; session-reader plugin; app settings store with an action registry.
- Chosen: **app settings store (`earbudGestures`) + an app-owned action registry**; plugins contribute actions by id.
- Why: the native module only translates hardware keys; the reader plugin cannot touch voice. A registry keeps new actions from touching native code or the settings schema.
- Limits agreed by committee: one tap vs two is reliable, **triple tap and long press are not**; the 500 ms disambiguation window means single-tap actions are not instant, so starting a call stays on the assistant gesture.
- Revisit if: Paseo exposes media-button events to plugins directly.

## D13. Which session a hands-free action targets

- Question: always the most recent session, or a chosen one?
- Chosen: **`voiceTargetAgentId` setting** (default null = most recent live, top-level, non-archived, non-closed agent), pickable in Settings → Voice.
- Why: the captain wants to call a specific lane (Ellis, firstmate) without hunting for it in the UI, and a stale store right after a cold start is absorbed by the existing retry loop.
- Revisit if: the app exposes the session currently on screen, which would be a better default.
