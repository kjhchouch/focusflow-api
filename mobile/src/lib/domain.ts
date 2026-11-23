export function dayKey(value: string | Date = new Date()): string {
  const d = typeof value === 'string' ? new Date(value) : value
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function tasksOnDay<T extends { scheduledStart: string | null }>(tasks: T[], day: Date): T[] {
  return tasks.filter(t => t.scheduledStart && dayKey(t.scheduledStart) === dayKey(day))
}

export type FocusClock = {
  plannedSeconds: number
  remainingSeconds: number
  /** Exact paused time; optional for drafts saved by older versions. */
  remainingMs?: number
  deadline: number | null
}

export function remainingMillis(clock: FocusClock, now = Date.now()): number {
  const value = clock.deadline === null ? clock.remainingMs ?? clock.remainingSeconds * 1000 : clock.deadline - now
  return Math.max(0, Math.min(clock.plannedSeconds * 1000, value))
}
export function remaining(clock: FocusClock, now = Date.now()): number {
  return Math.ceil(remainingMillis(clock, now) / 1000)
}

export function actualMinutes(clock: FocusClock, now = Date.now()): number {
  return Math.floor((clock.plannedSeconds - remaining(clock, now)) / 60)
}

export const sunlightFor = (minutes: number) => Math.max(0, Math.floor(minutes))
export const treeStage = (minutes: number) => minutes >= 60 ? '大树' : minutes >= 40 ? '中树' : minutes >= 20 ? '小树' : '树苗'
export const SPECIES_THRESHOLDS = [1, 3, 5, 8, 10, 12]

export function scheduleInput(date: string, time: string): string | null {
  if (!date.trim()) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('请输入有效日期 YYYY-MM-DD 和时间 HH:mm')
  const value = new Date(`${date}T${time}:00`)
  if (!Number.isFinite(+value) || dayKey(value) !== date) throw new Error('日期不存在，请重新选择')
  return value.toISOString()
}
