package dev.andrey03410.ougi.downloads

import android.app.Notification
import android.app.job.JobParameters
import android.app.job.JobService
import android.os.Build
import android.util.Log
import androidx.annotation.RequiresApi

/** User-initiated data transfer (Android 14+): no quotas, runs with the screen off. */
@RequiresApi(Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
class DownloadJobService : JobService(), DownloadSession.Holder {
  private var params: JobParameters? = null

  override fun onStartJob(params: JobParameters): Boolean {
    this.params = params
    DownloadSession.holder = this
    // The process may have been restarted for this job: the rule is known from the job only.
    DownloadSession.wifiOnly = params.extras.getBoolean(DownloadSession.WIFI_ONLY, true)
    show(DownloadSession.notification(this))
    DownloadSession.runJs(this)
    return true
  }

  override fun onStopJob(params: JobParameters): Boolean {
    this.params = null
    if (DownloadSession.holder === this) DownloadSession.holder = null
    Log.i("OugiDownloads", "job stopped, reason ${params.stopReason}")
    // Not the owner's pause, whatever the reason: only our own buttons pause the queue (Ougi 04).
    // Without the job the files go on while the app is open; its next opening or sync starts a new one.
    DownloadSession.listener?.invoke("stopped")
    // The network is gone or the system needs a break: start again when the conditions are back.
    return params.stopReason != JobParameters.STOP_REASON_USER
  }

  override fun show(notification: Notification) {
    params?.let { setNotification(it, DownloadSession.NOTIFICATION_ID, notification, JOB_END_NOTIFICATION_POLICY_REMOVE) }
  }

  override fun finish() {
    params?.let { jobFinished(it, false) }
    params = null
  }
}
