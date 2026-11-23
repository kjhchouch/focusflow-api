package expo.modules.focusguard

/** Keep essential phone and system surfaces accessible in every mode. */
internal object GuardPolicy {
  fun shouldBlock(pkg: String, mode: String, whitelist: Set<String>, home: String?, dialer: String?): Boolean {
    if (pkg == "android" || pkg.startsWith("com.android.systemui") || pkg == "com.android.phone" ||
        pkg == "com.android.server.telecom" || pkg == "com.android.settings" ||
        pkg == "com.android.permissioncontroller" || pkg == "com.google.android.permissioncontroller" ||
        pkg.contains("inputmethod", ignoreCase = true) || pkg == home || pkg == dialer) return false
    return when (mode) {
      "full" -> true
      "whitelist" -> pkg !in whitelist
      else -> false
    }
  }
}
