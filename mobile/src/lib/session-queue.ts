import type { FocusSession, SessionInput } from './api'

export type PendingSession = SessionInput & { id: string }
type Store = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<unknown> }

/** Serialize read/modify/write so finishing and retrying cannot overwrite each other. */
export class SessionQueue {
  private lock: Promise<unknown> = Promise.resolve()
  constructor(private storage: Store, private owner: () => Promise<string | null>, private send: (item: PendingSession, userId: string) => Promise<unknown>) {}
  private key(userId: string) { return `gf-pending-sessions:${userId}` }
  private run<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.lock.then(fn, fn)
    this.lock = next.catch(() => {})
    return next
  }
  async read(userId: string): Promise<PendingSession[]> {
    const raw = await this.storage.getItem(this.key(userId))
    if (!raw) return []
    const data: unknown = JSON.parse(raw)
    if (!Array.isArray(data)) throw new Error('专注记录存储格式异常，请保留应用数据并联系支持')
    return data as PendingSession[]
  }
  enqueue(item: PendingSession): Promise<void> {
    return this.run(async () => {
      const userId = await this.owner()
      if (!userId) throw new Error('请先登录')
      const pending = await this.read(userId)
      if (!pending.some(x => x.id === item.id)) pending.push(item)
      await this.storage.setItem(this.key(userId), JSON.stringify(pending))
    })
  }
  flush(): Promise<number> {
    return this.run(async () => {
      const userId = await this.owner()
      if (!userId) return 0
      const pending = await this.read(userId)
      for (const item of [...pending]) {
        if (await this.owner() !== userId) break
        try { await this.send(item, userId) } catch { break }
        pending.splice(pending.findIndex(x => x.id === item.id), 1)
        await this.storage.setItem(this.key(userId), JSON.stringify(pending))
      }
      return pending.length
    })
  }
}

export function mergeSessions(remote: FocusSession[], pending: PendingSession[]): FocusSession[] {
  const merged = new Map(remote.map(s => [s.id, s]))
  for (const item of pending) {
    if (!merged.has(item.id)) merged.set(item.id, { ...item, taskId: item.taskId ?? null, plannedMinutes: item.plannedMinutes ?? 25, actualMinutes: item.actualMinutes ?? 0, endReason: item.endReason ?? 'completed' })
  }
  return [...merged.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt))
}
