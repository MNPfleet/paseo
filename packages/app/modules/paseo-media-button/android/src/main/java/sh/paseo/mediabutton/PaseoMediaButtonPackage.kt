package sh.paseo.mediabutton

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener

class PaseoMediaButtonPackage : Package {
  override fun createReactActivityLifecycleListeners(activityContext: Context): List<ReactActivityLifecycleListener> = listOf(
    object : ReactActivityLifecycleListener {
      override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
        MediaButton.attach(activity)
        MediaButton.captureLaunch(activity)
      }
      override fun onNewIntent(intent: Intent): Boolean = MediaButton.captureNewIntent(intent)
      override fun onDestroy(activity: Activity) { MediaButton.detach() }
    }
  )
}
