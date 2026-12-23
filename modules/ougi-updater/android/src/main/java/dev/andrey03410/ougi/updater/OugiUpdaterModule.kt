package dev.andrey03410.ougi.updater

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.ContextCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.security.MessageDigest

/**
 * Self-update of the sideloaded APK (Ougi 02, T07). The APK goes through a
 * PackageInstaller session; on Android 12+ the session asks for no user action, which
 * the system grants when the app updates itself and holds UPDATE_PACKAGES_WITHOUT_USER_ACTION.
 * Otherwise the system returns a confirmation intent that `confirm()` shows later.
 * HyperOS rejects an update without a confirmation («Permission denied»), so Xiaomi always asks (Ougi 06).
 */
class OugiUpdaterModule : Module() {
  private var pendingConfirm: Intent? = null
  private var pendingPromise: Promise? = null
  private var receiver: BroadcastReceiver? = null

  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "React context is not available" }

  private val action: String
    get() = context.packageName + ".OUGI_INSTALL_STATUS"

  private val silent: Boolean
    get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !Build.MANUFACTURER.equals("Xiaomi", ignoreCase = true)

  override fun definition() = ModuleDefinition {
    Name("OugiUpdater")
    Events("onInstallStatus")

    Function("installsSilently") { silent }

    Function("versionCode") {
      val info = context.packageManager.getPackageInfo(context.packageName, 0)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode.toDouble() else @Suppress("DEPRECATION") info.versionCode.toDouble()
    }

    Function("canRequestInstalls") {
      Build.VERSION.SDK_INT < Build.VERSION_CODES.O || context.packageManager.canRequestPackageInstalls()
    }

    Function("openInstallSettings") {
      val intent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.packageName))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
    }

    Function("hasPendingConfirmation") { pendingConfirm != null }

    Function("confirm") {
      val intent = pendingConfirm ?: return@Function false
      val activity = appContext.currentActivity
      if (activity != null) activity.startActivity(intent) else context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      pendingConfirm = null
      true
    }

    AsyncFunction("install") { path: String, sha256: String, promise: Promise ->
      if (pendingPromise != null) return@AsyncFunction promise.resolve("failed:busy")
      var sessionId = -1
      try {
        val file = File(Uri.parse(path).path ?: path)
        if (!file.isFile) return@AsyncFunction promise.resolve("failed:missing")
        if (!digest(file).equals(sha256, ignoreCase = true)) return@AsyncFunction promise.resolve("failed:checksum")
        listen()
        val installer = context.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        params.setAppPackageName(context.packageName)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S)
          params.setRequireUserAction(
            if (silent) PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED
            else PackageInstaller.SessionParams.USER_ACTION_REQUIRED)
        sessionId = installer.createSession(params)
        installer.openSession(sessionId).use { session ->
          session.openWrite("ougi.apk", 0, file.length()).use { output ->
            file.inputStream().use { input -> input.copyTo(output) }
            session.fsync(output)
          }
          pendingPromise = promise
          val flags = PendingIntent.FLAG_UPDATE_CURRENT or
            (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
          val status = PendingIntent.getBroadcast(context, sessionId, Intent(action).setPackage(context.packageName), flags)
          session.commit(status.intentSender)
        }
      } catch (error: Exception) {
        pendingPromise = null
        // A session that was never committed would stay on the device until the next reboot.
        if (sessionId != -1) runCatching { context.packageManager.packageInstaller.abandonSession(sessionId) }
        promise.resolve("failed:" + (error.message ?: error.javaClass.simpleName))
      }
    }

    OnDestroy {
      receiver?.let { runCatching { context.unregisterReceiver(it) } }
      receiver = null
    }
  }

  private fun listen() {
    if (receiver != null) return
    val created = object : BroadcastReceiver() {
      override fun onReceive(ctx: Context, intent: Intent) {
        val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
        val result = when (status) {
          PackageInstaller.STATUS_PENDING_USER_ACTION -> {
            @Suppress("DEPRECATION")
            pendingConfirm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU)
              intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
            else intent.getParcelableExtra(Intent.EXTRA_INTENT)
            "confirm"
          }
          PackageInstaller.STATUS_SUCCESS -> "installed"
          else -> "failed:" + (intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: status.toString())
        }
        sendEvent("onInstallStatus", mapOf("status" to result))
        pendingPromise?.resolve(result)
        pendingPromise = null
      }
    }
    ContextCompat.registerReceiver(context, created, IntentFilter(action), ContextCompat.RECEIVER_NOT_EXPORTED)
    receiver = created
  }

  private fun digest(file: File): String {
    val sha = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { input ->
      val buffer = ByteArray(1 shl 16)
      while (true) {
        val read = input.read(buffer)
        if (read < 0) break
        sha.update(buffer, 0, read)
      }
    }
    return sha.digest().joinToString("") { "%02x".format(it) }
  }
}
