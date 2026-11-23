package expo.modules.focusguard

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView

/**
 * 专注期间的桌面悬浮计时胶囊（需悬浮窗权限）。
 * 以前台服务运行，避免被系统闲置回收；显示剩余时间，点击回到本 App。
 */
class FocusOverlayService : Service() {

  private var overlayView: View? = null
  private val handler = Handler(Looper.getMainLooper())
  private var displayEndMs = 0L

  private val ticker = object : Runnable {
    override fun run() {
      val view = overlayView
      // 与 App 内计时器一致：倒计时到专注结束时间点，到 0 后停住
      val nowMs = System.currentTimeMillis()
      val remainSec = FocusCountdown.remainingSeconds(displayEndMs, nowMs).toInt()
      val m = remainSec / 60
      val s = remainSec % 60
      if (remainSec == 0) {
        getSharedPreferences(FocusGuardModule.PREFS_NAME, MODE_PRIVATE).edit().putBoolean(FocusGuardModule.GUARD_ENABLED_KEY, false).apply()
        FocusGuardModule.restoreDnd(this@FocusOverlayService)
        stopSelf()
        return
      }
      val text = view?.findViewById<TextView>(R.id.overlay_time)
      text?.text = String.format("%02d:%02d", m, s)
      handler.postDelayed(this, FocusCountdown.nextTickDelay(displayEndMs, nowMs))
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val prefs = getSharedPreferences(FocusGuardModule.PREFS_NAME, MODE_PRIVATE)
    displayEndMs = intent?.getLongExtra(EXTRA_DISPLAY_END, 0L) ?: prefs.getLong(FocusGuardModule.DISPLAY_END_KEY, 0L)
    startForegroundCompat()
    if (overlayView == null && Settings.canDrawOverlays(this)) addOverlay()
    handler.removeCallbacks(ticker)
    ticker.run()
    return START_STICKY
  }

  /** 前台服务：防止专注期间被系统按闲置回收 */
  private fun startForegroundCompat() {
    val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      nm.createNotificationChannel(
        NotificationChannel(CHANNEL_ID, "专注中", NotificationManager.IMPORTANCE_LOW),
      )
    }
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION") Notification.Builder(this)
    }
    builder.setContentTitle("专注中")
      .setContentText("专注计时进行中，点击返回")
      .setSmallIcon(android.R.drawable.ic_menu_mylocation)
      .setOngoing(true)
    val contentIntent = android.app.PendingIntent.getActivity(
      this,
      0,
      packageManager.getLaunchIntentForPackage(packageName),
      android.app.PendingIntent.FLAG_IMMUTABLE,
    )
    builder.setContentIntent(contentIntent)
    startForeground(NOTIF_ID, builder.build())
  }

  @SuppressLint("ClickableViewAccessibility")
  private fun addOverlay() {
    val wm = getSystemService(WINDOW_SERVICE) as WindowManager

    val pill = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(28, 12, 28, 12)
      background = GradientDrawable().apply {
        setColor(Color.parseColor("#D91A3725"))
        cornerRadius = 999f
      }
    }

    val tree = TextView(this).apply {
      text = "🌲"
      textSize = 16f
    }
    pill.addView(tree)

    val time = TextView(this).apply {
      id = R.id.overlay_time
      text = "--:--"
      textSize = 16f
      setTextColor(Color.WHITE)
      setPadding(12, 0, 0, 0)
    }
    pill.addView(time)

    // 拖动 + 点击：短按回到本 App，长按拖到顺手的位置
    var downX = 0f
    var downY = 0f
    var paramsX = 0
    var paramsY = 0
    var dragged = false

    val params = WindowManager.LayoutParams(
      WindowManager.LayoutParams.WRAP_CONTENT,
      WindowManager.LayoutParams.WRAP_CONTENT,
      WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
      PixelFormat.TRANSLUCENT,
    ).apply {
      gravity = Gravity.TOP or Gravity.START
      x = 40
      y = 160
    }

    pill.setOnTouchListener { _, ev ->
      when (ev.action) {
        MotionEvent.ACTION_DOWN -> {
          downX = ev.rawX
          downY = ev.rawY
          paramsX = params.x
          paramsY = params.y
          dragged = false
          false
        }
        MotionEvent.ACTION_MOVE -> {
          val dx = ev.rawX - downX
          val dy = ev.rawY - downY
          if (dragged || Math.abs(dx) > 12 || Math.abs(dy) > 12) {
            dragged = true
            params.x = paramsX + dx.toInt()
            params.y = paramsY + dy.toInt()
            wm.updateViewLayout(pill, params)
          }
          dragged
        }
        MotionEvent.ACTION_UP -> {
          if (!dragged) {
            // 点击回到专注界面
            val launch = packageManager.getLaunchIntentForPackage(packageName)
            launch?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            startActivity(launch)
          }
          !dragged
        }
        else -> false
      }
    }

    overlayView = pill
    wm.addView(pill, params)
  }

  override fun onDestroy() {
    handler.removeCallbacks(ticker)
    getSharedPreferences(FocusGuardModule.PREFS_NAME, MODE_PRIVATE).edit().putBoolean(FocusGuardModule.GUARD_ENABLED_KEY, false).apply()
    FocusGuardModule.restoreDnd(this)
    overlayView?.let {
      try {
        (getSystemService(WINDOW_SERVICE) as WindowManager).removeView(it)
      } catch (e: Exception) { /* already removed */ }
    }
    overlayView = null
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } else {
      @Suppress("DEPRECATION") stopForeground(true)
    }
    super.onDestroy()
  }

  companion object {
    const val EXTRA_DISPLAY_END = "displayEnd"
    const val CHANNEL_ID = "focus_guard"
    const val NOTIF_ID = 42
  }
}
