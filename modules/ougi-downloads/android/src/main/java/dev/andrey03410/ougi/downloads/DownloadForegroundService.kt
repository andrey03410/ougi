package dev.andrey03410.ougi.downloads

import android.app.Notification
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.wifi.WifiManager
import android.os.IBinder
import android.os.PowerManager
import android.util.Log
import androidx.core.app.ServiceCompat

/** Android 13 and older, and phones that cut jobs short. Android 15 limits it to 6 hours a day in the background. */
class DownloadForegroundService : Service(), DownloadSession.Holder {
  private var wake: PowerManager.WakeLock? = null
  private var wifi: WifiManager.WifiLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    try {
      ServiceCompat.startForeground(this, DownloadSession.NOTIFICATION_ID, DownloadSession.notification(this),
        ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    } catch (error: IllegalStateException) {
      // Android 12+ may refuse when the system itself restarts the service of a hidden app.
      stopSelf()
      return START_NOT_STICKY
    }
    if (DownloadSession.holder === this) return START_STICKY
    DownloadSession.holder = this
    wake = getSystemService(PowerManager::class.java)
      .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ougi:downloads").apply { setReferenceCounted(false); acquire() }
    @Suppress("DEPRECATION")
    wifi = applicationContext.getSystemService(WifiManager::class.java)
      ?.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "ougi:downloads")?.apply { setReferenceCounted(false); acquire() }
    DownloadSession.runJs(this)
    return START_STICKY
  }

  override fun show(notification: Notification) {
    getSystemService(NotificationManager::class.java).notify(DownloadSession.NOTIFICATION_ID, notification)
  }

  override fun finish() {
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  /** Android 15+: the daily limit is over; opening the app resets it and starts the service again. */
  override fun onTimeout(startId: Int, fgsType: Int) {
    Log.i("OugiDownloads", "service stopped, daily limit")
    if (DownloadSession.holder === this) DownloadSession.holder = null
    DownloadSession.listener?.invoke("stopped")
    finish()
  }

  override fun onDestroy() {
    if (DownloadSession.holder === this) DownloadSession.holder = null
    wake?.release()
    wifi?.release()
    super.onDestroy()
  }
}
