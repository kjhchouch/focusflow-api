package expo.modules.focusguard

import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.ApplicationInfo
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class FocusGuardModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext)

  private val prefs: SharedPreferences
    get() = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  private val notificationManager: NotificationManager
    get() = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  private fun isAccessibilityOn(): Boolean {
    val expected = ComponentName(context, FocusAccessibilityService::class.java)
    val enabled = Settings.Secure.getString(
      context.contentResolver,
      Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES,
    ) ?: return false
    val flat = expected.flattenToString()
    val short = expected.flattenToShortString()
    return enabled.split(':').any { it.equals(flat, true) || it.equals(short, true) }
  }

  override fun definition() = ModuleDefinition {
    Name("FocusGuard")

    /** 已安装的可在桌面启动的应用（含系统标记，由 JS 侧过滤展示） */
    Function("getInstalledApps") {
      val pm = context.packageManager
      val result = LinkedHashMap<String, MutableMap<String, Any>>()
      for (ai in pm.getInstalledApplications(0)) {
        val pkg = ai.packageName
        if (pkg == context.packageName) continue
        val launchIntent = pm.getLaunchIntentForPackage(pkg) ?: continue
        val label = try { ai.loadLabel(pm).toString() } catch (e: Exception) { pkg }
        val entry = result.getOrPut(pkg) {
          mutableMapOf<String, Any>(
            "pkg" to pkg,
            "label" to label,
            "isSystem" to ((ai.flags and ApplicationInfo.FLAG_SYSTEM) != 0),
          )
        }
        if (label.isNotBlank() && label != pkg) entry["label"] = label
      }
      result.values.sortedBy { (it["label"] as String).lowercase() }
    }

    /** 无障碍服务是否已开启 */
    Function("isAccessibilityOn") { isAccessibilityOn() }

    Function("openAccessibilitySettings") {
      context.startActivity(
        Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      )
    }

    Function("isDndGranted") { notificationManager.isNotificationPolicyAccessGranted }

    Function("openDndSettings") {
      context.startActivity(
        Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      )
    }

    /** 开关勿扰（记录/恢复进入前的模式） */
    Function("setDnd") { on: Boolean ->
      if (!notificationManager.isNotificationPolicyAccessGranted) return@Function false
      if (on) {
        // 只记录进入勿扰前的模式；重复开启时不覆盖恢复值
        val cur = notificationManager.currentInterruptionFilter
        if (!prefs.getBoolean(DND_ACTIVE_KEY, false)) {
          prefs.edit().putInt(DND_RESTORE_KEY, cur).putBoolean(DND_ACTIVE_KEY, true).apply()
        }
        notificationManager.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_NONE)
      } else {
        restoreDnd(context)
      }
      true
    }

    /** 开始屏蔽：mode = none | whitelist | full；displayEndMs 为专注结束（胶囊显示用），guardUntilMs 为自动失效兜底 */
    Function("startGuard") { mode: String, whitelist: List<String>, displayEndMs: Double, guardUntilMs: Double, dndOnFocus: Boolean ->
      // 自愈：无障碍“已启用但事件不投递”（模拟器/设备重启后偶发）时，重绑服务组件
      if (isAccessibilityOn()) {
        val hb = prefs.getLong(HEARTBEAT_KEY, 0L)
        if (System.currentTimeMillis() - hb > 8000) {
          val pm = context.packageManager
          val comp = ComponentName(context, FocusAccessibilityService::class.java)
          runCatching {
            pm.setComponentEnabledSetting(
              comp,
              android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
              android.content.pm.PackageManager.DONT_KILL_APP,
            )
            Thread.sleep(250)
            pm.setComponentEnabledSetting(
              comp,
              android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
              android.content.pm.PackageManager.DONT_KILL_APP,
            )
          }
        }
      }
      prefs.edit()
        .putBoolean(GUARD_ENABLED_KEY, true)
        .putString(MODE_KEY, mode)
        .putStringSet(WHITELIST_KEY, whitelist.toSet())
        .putLong(GUARD_UNTIL_KEY, guardUntilMs.toLong())
        .putLong(DISPLAY_END_KEY, displayEndMs.toLong())
        .apply()
      if (dndOnFocus && notificationManager.isNotificationPolicyAccessGranted) {
        if (!prefs.getBoolean(DND_ACTIVE_KEY, false)) {
          prefs.edit().putInt(DND_RESTORE_KEY, notificationManager.currentInterruptionFilter).putBoolean(DND_ACTIVE_KEY, true).apply()
        }
        notificationManager.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_NONE)
      }
      // 桌面悬浮计时胶囊（需悬浮窗权限），按专注结束时间倒计时
      run {
        context.startService(
          Intent(context, FocusOverlayService::class.java)
            .putExtra(FocusOverlayService.EXTRA_DISPLAY_END, displayEndMs.toLong()),
        )
      }
    }

    /** 结束屏蔽并恢复勿扰前的通知模式 */
    Function("stopGuard") {
      prefs.edit().putBoolean(GUARD_ENABLED_KEY, false).apply()
      context.stopService(Intent(context, FocusOverlayService::class.java))
      if (notificationManager.isNotificationPolicyAccessGranted) {
        restoreDnd(context)
      }
    }

    /** 悬浮窗权限（显示桌面计时胶囊用） */
    Function("isOverlayGranted") { Settings.canDrawOverlays(context) }

    Function("openOverlaySettings") {
      context.startActivity(
        Intent(
          Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
          android.net.Uri.parse("package:${context.packageName}"),
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      )
    }

    /** 无障碍服务心跳（最近一次窗口事件时间），用于检测“已绑定但不投递”的假死状态 */
    Function("getServiceHeartbeat") {
      prefs.getLong(HEARTBEAT_KEY, 0L)
    }

    OnCreate { /* 预热 */ }
  }

  companion object {
    const val PREFS_NAME = "focus_guard"
    const val GUARD_ENABLED_KEY = "guardEnabled"
    const val MODE_KEY = "mode"
    const val WHITELIST_KEY = "whitelist"
    const val GUARD_UNTIL_KEY = "guardUntil"
    const val DND_ACTIVE_KEY = "dndActive"
    const val DISPLAY_END_KEY = "displayEnd"
    fun restoreDnd(context: Context) {
      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (prefs.getBoolean(DND_ACTIVE_KEY, false) && nm.isNotificationPolicyAccessGranted) {
        nm.setInterruptionFilter(prefs.getInt(DND_RESTORE_KEY, NotificationManager.INTERRUPTION_FILTER_ALL))
        prefs.edit().putBoolean(DND_ACTIVE_KEY, false).apply()
      }
    }
    const val DND_RESTORE_KEY = "dndRestore"
    const val HEARTBEAT_KEY = "heartbeat"
  }
}
