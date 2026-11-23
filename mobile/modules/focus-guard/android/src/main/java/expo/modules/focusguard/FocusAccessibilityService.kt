package expo.modules.focusguard

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.content.SharedPreferences
import android.view.accessibility.AccessibilityEvent

/**
 * 专注屏蔽服务：监听前台窗口变化。
 * 屏蔽策略（SharedPreferences: focus_guard）：
 *   guardEnabled=false            → 不干预
 *   mode=none                     → 不干预
 *   mode=whitelist                → 拦截白名单之外的应用
 *   mode=full                     → 拦截所有第三方应用（系统/桌面/输入法除外）
 * 拦截方式：将 BlockActivity 提到前台盖住目标应用。
 */
class FocusAccessibilityService : AccessibilityService() {

  private val prefs: SharedPreferences
    get() = getSharedPreferences(FocusGuardModule.PREFS_NAME, MODE_PRIVATE)

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    val e = event ?: return
    if (e.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
    // 心跳：证明事件投递存活（用于检测“已绑定但不投递”的异常状态）
    prefs.edit().putLong(HEARTBEAT_KEY, System.currentTimeMillis()).apply()
    val pkg = e.packageName?.toString() ?: return
    if (pkg.isBlank() || pkg == packageName) return

    if (!prefs.getBoolean(FocusGuardModule.GUARD_ENABLED_KEY, false)) return

    // 自动失效：超过计划结束时间后不再拦截（应用被杀时的兜底）
    val until = prefs.getLong(FocusGuardModule.GUARD_UNTIL_KEY, 0L)
    if (until > 0 && System.currentTimeMillis() > until) {
      prefs.edit().putBoolean(FocusGuardModule.GUARD_ENABLED_KEY, false).apply()
      FocusGuardModule.restoreDnd(this)
      stopService(Intent(this, FocusOverlayService::class.java))
      return
    }

    if (shouldBlock(pkg, prefs)) {
      val intent = Intent(this, BlockActivity::class.java).addFlags(
        Intent.FLAG_ACTIVITY_NEW_TASK
          or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
          or Intent.FLAG_ACTIVITY_SINGLE_TOP,
      )
      applicationContext.startActivity(intent)
    }
  }

  private fun shouldBlock(pkg: String, prefs: SharedPreferences): Boolean {
    val mode = prefs.getString(FocusGuardModule.MODE_KEY, "none") ?: "none"
    val whitelist = prefs.getStringSet(FocusGuardModule.WHITELIST_KEY, emptySet()) ?: emptySet()
    val dialer = try { packageManager.resolveActivity(Intent(Intent.ACTION_DIAL), 0)?.activityInfo?.packageName } catch (e: Exception) { null }
    return GuardPolicy.shouldBlock(pkg, mode, whitelist, homePackageName(), dialer)
  }

  private fun homePackageName(): String? {
    val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
    return try {
      packageManager.resolveActivity(home, 0)?.activityInfo?.packageName
    } catch (e: Exception) {
      null
    }
  }

  companion object {
    const val HEARTBEAT_KEY = "heartbeat"
  }

  override fun onInterrupt() {}
}
