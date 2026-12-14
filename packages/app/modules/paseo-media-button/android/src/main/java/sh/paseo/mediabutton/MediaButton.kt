package sh.paseo.mediabutton

import android.app.Activity
import android.app.PendingIntent
import android.content.Intent
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.util.Log
import android.view.KeyEvent

/**
 * Owns one process-wide MediaSession so earbud buttons reach the app.
 *
 * It stays deliberately passive: no playing state and no notification, so a music app that is
 * actually playing keeps the button. When nothing else is playing, the press arrives here - through
 * [MediaButtonReceiver], which the system treats as this session's media button target - and is
 * forwarded to JS as `playpause`, `play` or `pause`.
 */
internal object MediaButton {
  const val TAG = "PaseoMediaButton"
  private var session: MediaSession? = null

  /** Set when Android started or re-opened the activity through the assistant gesture. */
  @Volatile var pendingLaunchAction: String? = null

  /** Reads a cold-start ASSIST intent once, then replaces it so a later launch does not repeat it. */
  fun captureLaunch(activity: Activity) {
    val intent = activity.intent ?: return
    if (intent.action != Intent.ACTION_ASSIST) return
    pendingLaunchAction = Intent.ACTION_ASSIST
    activity.intent = Intent(Intent.ACTION_MAIN).setClass(activity, activity.javaClass)
  }

  /** Reads a warm-start ASSIST intent. Returns whether the intent was ours. */
  fun captureNewIntent(intent: Intent?): Boolean {
    if (intent?.action != Intent.ACTION_ASSIST) return false
    val module = PaseoMediaButtonModule.instance
    if (module != null) module.emitAssist() else pendingLaunchAction = Intent.ACTION_ASSIST
    return true
  }

  fun attach(activity: Activity) {
    if (session != null) return
    Log.d(TAG, "attach")
    val created = MediaSession(activity, "Paseo")
    @Suppress("DEPRECATION")
    created.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS)
    created.setMediaButtonReceiver(mediaButtonReceiver(activity))
    created.setCallback(
      object : MediaSession.Callback() {
        override fun onMediaButtonEvent(mediaButtonIntent: Intent): Boolean =
          mediaButtonIntent.keyEvent()?.let(::handle) ?: false

        // The platform turns a bare play/pause key into these when nothing intercepts the key
        // event first, so handle them too.
        override fun onPlay() { Log.d(TAG, "onPlay"); PaseoMediaButtonModule.instance?.emit("playpause") }
        override fun onPause() { Log.d(TAG, "onPause"); PaseoMediaButtonModule.instance?.emit("playpause") }
        override fun onStop() { Log.d(TAG, "onStop") }
      }
    )
    created.setPlaybackState(
      PlaybackState.Builder()
        .setState(PlaybackState.STATE_NONE, PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f)
        .setActions(
          PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or
            PlaybackState.ACTION_PLAY_PAUSE or PlaybackState.ACTION_STOP
        )
        .build()
    )
    created.isActive = true
    session = created
  }

  fun detach() {
    Log.d(TAG, "detach")
    session?.release()
    session = null
  }

  /** Maps a media key press to the JS event. Returns whether the key belongs to us. */
  fun handle(event: KeyEvent): Boolean {
    Log.d(TAG, "handle key=${event.keyCode} action=${event.action}")
    val key = when (event.keyCode) {
      KeyEvent.KEYCODE_HEADSETHOOK, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> "playpause"
      KeyEvent.KEYCODE_MEDIA_PLAY -> "play"
      KeyEvent.KEYCODE_MEDIA_PAUSE -> "pause"
      KeyEvent.KEYCODE_MUTE -> "mute"
      else -> return false
    }
    if (event.action == KeyEvent.ACTION_DOWN) PaseoMediaButtonModule.instance?.emit(key)
    // Consume the matching up event too, so it is not replayed to another session.
    return event.action == KeyEvent.ACTION_DOWN || event.action == KeyEvent.ACTION_UP
  }

  private fun mediaButtonReceiver(context: android.content.Context): PendingIntent {
    val intent = Intent(Intent.ACTION_MEDIA_BUTTON).setClass(context, MediaButtonReceiver::class.java)
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
    return PendingIntent.getBroadcast(context, 0, intent, flags)
  }
}

internal fun Intent.keyEvent(): KeyEvent? =
  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
    getParcelableExtra(Intent.EXTRA_KEY_EVENT, KeyEvent::class.java)
  } else {
    @Suppress("DEPRECATION")
    getParcelableExtra(Intent.EXTRA_KEY_EVENT)
  }
