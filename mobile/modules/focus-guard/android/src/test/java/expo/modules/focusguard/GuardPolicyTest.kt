package expo.modules.focusguard

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GuardPolicyTest {
  @Test fun blockingModesRespectWhitelist() {
    assertFalse(GuardPolicy.shouldBlock("social.app", "none", emptySet(), null, null))
    assertTrue(GuardPolicy.shouldBlock("social.app", "full", emptySet(), null, null))
    assertFalse(GuardPolicy.shouldBlock("maps.app", "whitelist", setOf("maps.app"), null, null))
    assertTrue(GuardPolicy.shouldBlock("social.app", "whitelist", setOf("maps.app"), null, null))
    assertFalse(GuardPolicy.shouldBlock("social.app", "invalid", emptySet(), null, null))
  }
  @Test fun essentialSurfacesRemainAccessible() {
    for (pkg in listOf("android", "com.android.systemui", "com.android.phone", "com.android.server.telecom", "com.android.settings", "com.android.permissioncontroller", "com.google.android.permissioncontroller", "com.example.inputmethod", "home.app", "dialer.app")) {
      assertFalse(pkg, GuardPolicy.shouldBlock(pkg, "full", emptySet(), "home.app", "dialer.app"))
    }
  }
}
