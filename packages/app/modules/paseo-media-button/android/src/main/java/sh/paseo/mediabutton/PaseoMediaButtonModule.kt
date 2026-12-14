package sh.paseo.mediabutton

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Bridges Android media-button presses (earbud play/pause/headset hook) to JS.
 *
 * The MediaSession itself lives in `MediaButton`, attached from [PaseoMediaButtonPackage] so it
 * survives as long as the activity does, not just while a component subscribes.
 */
class PaseoMediaButtonModule : Module() {
  internal fun emit(key: String) {
    sendEvent("onMediaButton", mapOf("key" to key))
  }

  internal fun emitAssist() {
    sendEvent("onAssistLaunch", emptyMap<String, Any>())
  }

  override fun definition() = ModuleDefinition {
    Name("PaseoMediaButton")
    Events("onMediaButton", "onAssistLaunch")
    OnCreate { instance = this@PaseoMediaButtonModule }
    OnDestroy {
      if (instance === this@PaseoMediaButtonModule) instance = null
    }
    // One-shot: the assistant launch is acted on once and forgotten.
    Function("consumeLaunchAction") {
      val action = MediaButton.pendingLaunchAction
      MediaButton.pendingLaunchAction = null
      action
    }
  }

  companion object {
    @Volatile internal var instance: PaseoMediaButtonModule? = null
  }
}
