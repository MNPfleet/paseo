package sh.paseo.mediabutton

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import android.view.KeyEvent

/**
 * Receives media-button presses that the system routes to Paseo's MediaSession.
 *
 * The session hands the system this receiver as its media-button target (`setMediaButtonReceiver`),
 * which is what makes the framework treat it as a real media button session. The press arrives as
 * an ordered broadcast carrying the [KeyEvent] in [Intent.EXTRA_KEY_EVENT].
 */
class MediaButtonReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_MEDIA_BUTTON) return
    val event = intent.keyEvent() ?: return
    Log.d(MediaButton.TAG, "receiver key=${event.keyCode} action=${event.action}")
    MediaButton.handle(event)
  }
}
