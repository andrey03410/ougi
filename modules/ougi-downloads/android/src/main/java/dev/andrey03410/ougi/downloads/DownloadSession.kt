package dev.andrey03410.ougi.downloads

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobScheduler
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Build
import android.os.PersistableBundle
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.facebook.react.ReactApplication
import com.facebook.react.ReactInstanceEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext

/**
 * Keeps the process working while the JS queue downloads (Ougi 03, T04): a user-initiated
 * data transfer job on Android 14+, a foreground service before it and where the vendor cuts jobs.
 * Main thread only.
 */
internal object DownloadSession {
  const val JOB_ID = 0x0461
  const val NOTIFICATION_ID = 0x0461
  private const val CHANNEL = "downloads"
  private const val TASK = "OugiDownloads"

  /** What currently holds the process: the running job or service. */
  interface Holder {
    fun show(notification: Notification)
    fun finish()
  }

  var holder: Holder? = null
  /** Tells JS about «Приостановить» and about a stop by the system. */
  var listener: ((event: String) -> Unit)? = null
  /** The network rule the running job was scheduled with. */
  var wifiOnly = true
  const val WIFI_ONLY = "wifiOnly"
  private const val JOBS_CUT = "jobsCutBy"
  var pauseRequested = false
  private var text = "Готовим список файлов…"
  private var progress = -1

  private val hasJobs get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE

  /**
   * HyperOS cuts every job 10 s after its start, also a user-initiated one (Ougi 05). By then the phone may be
   * locked and the service refused, so Xiaomi never gets a job. Other vendors are noticed by the first cut;
   * the system build is stored, so an update of the system gives jobs another try.
   */
  private fun usesJob(context: Context) =
    hasJobs && !Build.MANUFACTURER.equals("Xiaomi", ignoreCase = true) &&
      prefs(context).getString(JOBS_CUT, null) != Build.FINGERPRINT

  private fun prefs(context: Context) = context.getSharedPreferences("ougi-downloads", Context.MODE_PRIVATE)

  /** The system ended a healthy job: the service holds the process from now on. */
  fun replaceJob(context: Context) {
    prefs(context).edit().putString(JOBS_CUT, Build.FINGERPRINT).apply()
    start(context, wifiOnly)
  }

  fun start(context: Context, wifiOnly: Boolean): Boolean {
    val usesJob = usesJob(context)
    val scheduled = usesJob && scheduler(context).getPendingJob(JOB_ID) != null
    if (holder != null || scheduled) {
      if (!usesJob || wifiOnly == this.wifiOnly) return true
      // The network rule is fixed when the job is scheduled.
      stop(context)
    }
    this.wifiOnly = wifiOnly
    return try {
      if (usesJob) schedule(context) else {
        ContextCompat.startForegroundService(context, Intent(context, DownloadForegroundService::class.java))
        true
      }
    } catch (error: RuntimeException) {
      // Not on the screen: the system allows a start only from a visible app.
      Log.w("OugiDownloads", "background download not started", error)
      false
    }
  }

  fun update(context: Context, text: String, progress: Int) {
    this.text = text
    this.progress = progress
    holder?.show(notification(context))
  }

  /** With `keepPending` a job that waits for its network stays scheduled: the system starts it later. */
  fun stop(context: Context, keepPending: Boolean = false) {
    val current = holder
    holder = null
    current?.finish()
    if (hasJobs && !keepPending) scheduler(context).cancel(JOB_ID)
  }

  /** The owner stopped the downloads outside the app. JS takes the flag: it may not be running yet. */
  fun pause() {
    pauseRequested = true
    listener?.invoke("pause")
  }

  private fun scheduler(context: Context) = context.getSystemService(JobScheduler::class.java)

  @androidx.annotation.RequiresApi(Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
  private fun schedule(context: Context): Boolean {
    val network = NetworkRequest.Builder()
      .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
      // A VPN over Wi‑Fi is fine.
      .removeCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN)
      .apply {
        if (wifiOnly) {
          addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
          addTransportType(NetworkCapabilities.TRANSPORT_ETHERNET)
        }
      }
      .build()
    val job = JobInfo.Builder(JOB_ID, ComponentName(context, DownloadJobService::class.java))
      .setUserInitiated(true)
      .setRequiredNetwork(network)
      .setExtras(PersistableBundle().apply { putBoolean(WIFI_ONLY, wifiOnly) })
      .build()
    return scheduler(context).schedule(job) == JobScheduler.RESULT_SUCCESS
  }

  fun notification(context: Context): Notification {
    val manager = context.getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.getNotificationChannel(CHANNEL) == null)
      manager.createNotificationChannel(
        NotificationChannel(CHANNEL, "Скачивание", NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
    val open = context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
      PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    val pause = PendingIntent.getBroadcast(context, 0, Intent(context, PauseReceiver::class.java), PendingIntent.FLAG_IMMUTABLE)
    return NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(android.R.drawable.stat_sys_download)
      .setContentTitle("Скачивание медиатеки")
      .setContentText(text)
      .setProgress(100, progress.coerceIn(0, 100), progress < 0)
      .setContentIntent(open)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setCategory(NotificationCompat.CATEGORY_PROGRESS)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .addAction(0, "Приостановить", pause)
      .build()
  }

  /** Runs the JS task: React Native stops timers of a hidden app unless a headless task is running. */
  fun runJs(context: Context) {
    val host = (context.applicationContext as? ReactApplication)?.reactHost ?: return
    val launch = { react: ReactContext ->
      HeadlessJsTaskContext.getInstance(react)
        .startTask(HeadlessJsTaskConfig(TASK, Arguments.createMap(), 0L, true))
      Unit
    }
    val current = host.currentReactContext
    if (current != null) return launch(current)
    // The process was killed and the system restarted the job: bring JS up without a screen.
    host.addReactInstanceEventListener(object : ReactInstanceEventListener {
      override fun onReactContextInitialized(context: ReactContext) {
        host.removeReactInstanceEventListener(this)
        launch(context)
      }
    })
    host.start()
  }
}

/** «Приостановить» in the notification. */
class PauseReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    DownloadSession.pause()
    DownloadSession.stop(context.applicationContext)
  }
}
