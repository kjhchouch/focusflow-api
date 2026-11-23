export type Continuation = { taskId: string; nextAction: string; updatedAt: string; completionCriterion?: string | null }
type Store = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<unknown> }

/** Per-account durable queue. Serialize writes so a retry cannot erase a newer note. */
export class ContinuationQueue {
  private lock: Promise<unknown> = Promise.resolve()
  constructor(private store: Store, private owner: () => Promise<string | null>, private send: (item: Continuation, userId: string) => Promise<void>) {}
  private key(userId: string) { return `gf-continuations:${userId}` }
  private run<T>(fn: () => Promise<T>): Promise<T> { const next = this.lock.then(fn, fn); this.lock = next.catch(() => {}); return next }
  async read(userId: string): Promise<Continuation[]> {
    const raw = await this.store.getItem(this.key(userId))
    if (!raw) return []
    const value: unknown = JSON.parse(raw)
    if (!Array.isArray(value)) throw new Error('续写记录格式异常')
    return value as Continuation[]
  }
  enqueue(item: Continuation): Promise<void> {
    return this.run(async () => {
      const user = await this.owner(); if (!user) throw new Error('请先登录')
      const previous = await this.read(user)
      const existing = previous.find(x => x.taskId === item.taskId)
      const all = previous.filter(x => x.taskId !== item.taskId || x.updatedAt > item.updatedAt)
      if (!all.some(x => x.taskId === item.taskId)) all.push({ ...item, ...(item.completionCriterion === undefined && existing?.completionCriterion !== undefined ? { completionCriterion: existing.completionCriterion } : {}) })
      await this.store.setItem(this.key(user), JSON.stringify(all))
    })
  }
  flush(): Promise<number> {
    return this.run(async () => {
      const user = await this.owner(); if (!user) return 0
      const all = await this.read(user)
      for (const item of [...all]) {
        if (await this.owner() !== user) break
        try { await this.send(item, user) } catch { break }
        all.splice(all.indexOf(item), 1)
        await this.store.setItem(this.key(user), JSON.stringify(all))
      }
      return all.length
    })
  }
}

export function applyContinuations<T extends { id: string; nextAction?: string | null; completionCriterion?: string | null; nextActionUpdatedAt?: string | null }>(tasks: T[], pending: Continuation[]): T[] {
  return tasks.map(task => {
    const note = pending.find(x => x.taskId === task.id)
    return note && (!task.nextActionUpdatedAt || note.updatedAt >= task.nextActionUpdatedAt)
      ? { ...task, nextAction: note.nextAction || null, nextActionUpdatedAt: note.updatedAt, ...(note.completionCriterion !== undefined ? { completionCriterion: note.completionCriterion } : {}) } : task
  })
}
