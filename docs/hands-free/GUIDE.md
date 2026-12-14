# Rebuilding the hands-free Paseo Android app

How to rebuild the patched Paseo Android app whenever Paseo releases a new version.

- Patch branch: `hands-free-voice` in `/home/x/paseo-build/paseo` (2 commits on top of `main`).
- Exported patches: `patches/0001-app-*.patch`, `patches/0002-server-*.patch` (in this folder).
- Decisions and why they were made: `DECISIONS.md`.

## 0. Current state (last rebuilt 2026-12-13)

| Thing | Value |
| --- | --- |
| Built on | Paseo `0.21.2`, `getpaseo/paseo` main at `ba8558d` |
| Latest at the last check | `v0.21.3` (`78ce8ef3`) - not rebuilt yet |
| Installed daemon / CLI | 0.21.2 (`/home/x/.npm-global/lib/node_modules/@getpaseo/cli`) |
| Repo checkout | `/home/x/paseo-build/paseo` |
| Toolchain | `/home/x/paseo-build/toolchain` (see `env.sh` there) |
| Artifact | `artifacts/paseo-dogfood-universal.apk` inside the checkout |
| Delivered as | Paseo asset "Paseo Android APK - hands-free voice build" (group "Paseo Android hands-free build") |

## 1. Toolchain

Everything is user-local; nothing needs root.

```bash
. /home/x/paseo-build/toolchain/env.sh
```

That file exports `JAVA_HOME` (Temurin 21), `ANDROID_HOME` (cmdline-tools + platform-tools +
platforms;android-35 + build-tools;35.0.0 + emulator + a system image), and puts Node 22.20.0 first
on `PATH`. `/home/x/Android/Sdk` is a symlink to the same SDK so tools that look in the default
location (the Paseo Devices plugin) find it.

Installed SDK packages: `platform-tools`, `platforms;android-35`, `build-tools;35.0.0`, `emulator`,
`system-images;android-35;google_apis;x86_64`. Add packages with
`sdkmanager "platforms;android-XX"`.

## 2. Update the checkout to a new Paseo version

```bash
cd /home/x/paseo-build/paseo
git fetch origin --tags
git switch hands-free-voice
git rebase v0.21.4        # or origin/main; use the release tag you want to build
```

Expected conflicts: none so far. The app patches touch `app.config.js` (plugins array),
`src/app/_layout.tsx` (mounting `AssistLaunchHandler`), `src/composer/input/input.tsx` (media button
subscription) and new files under `src/voice/` and `modules/paseo-media-button/`. The server patch
touches `packages/server/src/server/agent/providers/pi/agent.ts` (`detectMcpSupport`). If a release
changed those regions, resolve by keeping upstream's changes and re-applying the patch's intent.

If the rebase goes badly: `git rebase --abort`, then apply the exported patches instead:

```bash
git checkout -b hands-free-voice v0.21.4
git am /home/x/.paseo/plugin-data/firstmate/home/data/paseo-android-rebuild/patches/*.patch
```

Re-export the patches after any change: `git format-patch -2 -o data/paseo-android-rebuild/patches/`.

## 3. Install dependencies

`npm ci` from the repo root (needs the toolchain on `PATH`). Re-run it when `package-lock.json`
changes; it takes about 3 minutes and runs `patch-package` + `lefthook install`.

## 4. Build the APK

```bash
cd /home/x/paseo-build/paseo
. /home/x/paseo-build/toolchain/env.sh
npm run build:apk          # universal; add :arm64 for an arm64-only, much smaller APK
```

About 45 min cold, 15-20 min with the gradle cache warm. Output:
`artifacts/paseo-dogfood-universal.apk` (release build, debug signing, production package id
`sh.paseo`, so uninstall the Play Store app before installing it).

The build runs `expo prebuild` itself; do not commit `packages/app/android/` (generated).

## 5. Verify in the emulator (no phone needed)

```bash
. /home/x/paseo-build/toolchain/env.sh
emulator -avd paseo-test -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect -no-snapshot &
adb wait-for-device
adb install -r artifacts/paseo-dogfood-universal.apk
adb logcat -c
adb shell am start -a android.intent.action.ASSIST -n sh.paseo/.MainActivity
adb logcat -d | grep -E "PaseoMediaButton|AssistLaunch"
```

A good run logs `assistant launch consumed` and `voice for <serverId> <agentId>` (or retries with
`Voice not ready yet` until the runtime is up). The AVD `paseo-test` already exists.

## 6. Deliver to the phone

1. `save_asset` the APK to the Paseo Assets library (title/group above) - the phone can download it
   from the app's Assets tab, since the app reaches the daemon through the relay.
2. For a direct link, serve the file and open a quick tunnel (the router blocks LAN access):

   ```bash
   cd /home/x/paseo-build/paseo
   python3 -m http.server 8765 --bind 0.0.0.0 --directory artifacts &
   cloudflared tunnel --no-autoupdate --url http://localhost:8765 &
   # read the https://*.trycloudflare.com URL from its output
   ```

   Cloudflare may answer `429 Tunnelstore request failed`; retry after a minute. Stop both when done.

## 7. The daemon-side change (separate from the APK)

The second patch (memoizing the Pi MCP-support probe) is server code, so it applies to the
**installed daemon**, not the APK:

```bash
cd /home/x/paseo-build/paseo
. /home/x/paseo-build/toolchain/env.sh
npm run build --workspace=@getpaseo/server
INST=/home/x/.npm-global/lib/node_modules/@getpaseo/cli/node_modules/@getpaseo/server/dist/server/server/agent/providers/pi/agent.js
cp -a "$INST" "$INST.bak-$(date -u +%Y%m%dT%H%M%SZ)"
cp packages/server/dist/server/server/agent/providers/pi/agent.js "$INST"
node --check "$INST"        # sanity check before restarting
```

Then restart the daemon (`paseo restart`, or restart from the app). The supervisor keeps running;
the worker swaps. A restart interrupts running agents, so do it when nothing is mid-turn. To roll
back, copy the `.bak-*` file back and restart.

## 8. Pitfalls seen so far

- `git commit` runs lefthook (format + lint + full typecheck). Fix lint first, or use
  `--no-verify` once the checks have been run by hand.
- `paseo provider models pi` used to error because of the Token Harbor wrapper; the wrapper is
  archived at `~/.paseo/archive/tokenharbor-wrapper-2026-12-12/` and `pi` now runs directly.
- `adb reverse tcp:6767 tcp:6768` points the emulator app at a scratch daemon; remember to remove
  it before testing against the real one.
- A `paseo restart` typed from inside an agent's own shell can kill its own command; schedule it
  (`nohup bash -c 'sleep 30; paseo restart' &`) or restart from the app.
