package dev.andrey03410.ougi.downloads

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.content.ContextCompat
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.security.MessageDigest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** JS side of [DownloadSession] (Ougi 03, T04). */
class OugiDownloadsModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context is not available" }.applicationContext

  override fun definition() = ModuleDefinition {
    Name("OugiDownloads")
    Events("onSession")

    OnCreate {
      DownloadSession.listener = { event -> sendEvent("onSession", mapOf("event" to event)) }
    }
    OnDestroy { DownloadSession.listener = null }

    AsyncFunction("start") { wifiOnly: Boolean -> DownloadSession.start(context, wifiOnly) }.runOnQueue(Queues.MAIN)
    AsyncFunction("update") { text: String, progress: Int -> DownloadSession.update(context, text, progress) }.runOnQueue(Queues.MAIN)
    AsyncFunction("stop") { keepPending: Boolean -> DownloadSession.stop(context, keepPending) }.runOnQueue(Queues.MAIN)

    Function("takePause") {
      val requested = DownloadSession.pauseRequested
      DownloadSession.pauseRequested = false
      requested
    }

    /** Asks once per call; without the permission downloads run, only the notification is hidden. */
    Function("askNotifications") {
      val activity = appContext.currentActivity
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && activity != null &&
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
          activity.requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 461)
    }

    AsyncFunction("sha256") Coroutine { path: String ->
      withContext(Dispatchers.IO) {
        val sha = MessageDigest.getInstance("SHA-256")
        File(Uri.parse(path).path ?: path).inputStream().use { input ->
          val buffer = ByteArray(1 shl 16)
          while (true) {
            val read = input.read(buffer)
            if (read < 0) break
            sha.update(buffer, 0, read)
          }
        }
        sha.digest().joinToString("") { "%02x".format(it) }
      }
    }
  }
}
