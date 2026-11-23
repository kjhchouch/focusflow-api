package expo.modules.focusguard

import org.junit.Assert.assertEquals
import org.junit.Test

class FocusCountdownTest {
  @Test fun roundsUpExactlyLikeThePage() {
    val deadline = 100_500L
    assertEquals(2L, FocusCountdown.remainingSeconds(deadline, 99_499L))
    assertEquals(1L, FocusCountdown.remainingSeconds(deadline, 99_500L))
    assertEquals(1L, FocusCountdown.remainingSeconds(deadline, 100_499L))
    assertEquals(0L, FocusCountdown.remainingSeconds(deadline, 100_500L))
    assertEquals(0L, FocusCountdown.remainingSeconds(deadline, 101_000L))
  }

  @Test fun schedulesAtTheNextSecondBoundary() {
    assertEquals(1L, FocusCountdown.nextTickDelay(100_500L, 99_499L))
    assertEquals(1000L, FocusCountdown.nextTickDelay(100_500L, 99_500L))
    assertEquals(500L, FocusCountdown.nextTickDelay(100_500L, 100_000L))
  }
}
