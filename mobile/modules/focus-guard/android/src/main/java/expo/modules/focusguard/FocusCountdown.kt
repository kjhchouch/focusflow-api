package expo.modules.focusguard

/** Same absolute deadline and ceiling convention as the React Native timer. */
internal object FocusCountdown {
  fun remainingMs(deadlineMs: Long, nowMs: Long): Long = (deadlineMs - nowMs).coerceAtLeast(0)
  fun remainingSeconds(deadlineMs: Long, nowMs: Long): Long = (remainingMs(deadlineMs, nowMs) + 999L) / 1000L
  fun nextTickDelay(deadlineMs: Long, nowMs: Long): Long {
    val remainder = remainingMs(deadlineMs, nowMs) % 1000L
    return if (remainder == 0L) 1000L else remainder
  }
}
