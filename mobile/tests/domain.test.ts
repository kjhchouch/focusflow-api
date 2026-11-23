import test from 'node:test'
import assert from 'node:assert/strict'
import { remaining, remainingMillis, actualMinutes, tasksOnDay, scheduleInput, sunlightFor, treeStage } from '../src/lib/domain'
import { SessionQueue, mergeSessions, type PendingSession } from '../src/lib/session-queue'

test('pause and resume count only active time, without rest time', () => {
  const running = { plannedSeconds: 1500, remainingSeconds: 1500, deadline: 1_500_000 }
  assert.equal(remaining(running, 300_000), 1200)
  const paused = { ...running, remainingSeconds: 1200, deadline: null }
  assert.equal(remaining(paused, 900_000), 1200)
  assert.equal(actualMinutes(paused, 900_000), 5)
  const resumed = { ...paused, deadline: 2_100_000 }
  assert.equal(actualMinutes(resumed, 1_200_000), 10)
  assert.equal(actualMinutes(resumed, 9_000_000), 25)
})

test('repeated pause and resume preserves subsecond time without granting extra seconds', () => {
  let clock = { plannedSeconds: 300, remainingSeconds: 300, remainingMs: 300000, deadline: 300000 as number | null }
  let now = 0
  for (let i = 0; i < 10; i++) {
    now += 450
    const left = remainingMillis(clock, now)
    clock = { ...clock, remainingSeconds: Math.ceil(left / 1000), remainingMs: left, deadline: null }
    now += 9000
    clock = { ...clock, deadline: now + remainingMillis(clock, now) }
  }
  assert.equal(remainingMillis(clock, now), 295500)
  assert.equal(remaining(clock, now), 296)
})

test('daily grouping does not repeat the whole week, including midnight', () => {
  const tasks = [{ scheduledStart: '2026-11-09T00:00:00' }, { scheduledStart: '2026-11-10T23:59:00' }, { scheduledStart: null }]
  assert.equal(tasksOnDay(tasks, new Date('2026-11-09T12:00:00')).length, 1)
  assert.equal(tasksOnDay(tasks, new Date('2026-11-11T12:00:00')).length, 0)
})

test('schedule validates impossible dates and preserves local date/time', () => {
  assert.equal(scheduleInput('', '09:00'), null)
  assert.throws(() => scheduleInput('2026-02-30', '09:00'))
  assert.throws(() => scheduleInput('2026-11-11', '25:00'))
  const date = new Date(scheduleInput('2026-11-11', '23:30')!)
  assert.equal(date.getDate(), 11)
  assert.equal(date.getHours(), 23)
})

test('focus and garden use consistent rewards', () => {
  assert.equal(sunlightFor(25), 25)
  assert.equal(treeStage(5), '树苗')
  assert.equal(treeStage(25), '小树')
  assert.equal(treeStage(60), '大树')
})

const entry = (id: string): PendingSession => ({ id, startedAt: '2026-11-11T01:00:00Z', endedAt: '2026-11-11T01:25:00Z', actualMinutes: 25, plannedMinutes: 25, endReason: 'completed' })
function memoryStore() {
  const data = new Map<string, string>()
  return { data, getItem: async (key: string) => data.get(key) ?? null, setItem: async (key: string, value: string) => { data.set(key, value) } }
}

test('offline records survive failure and concurrent enqueue; retry uses stable IDs', async () => {
  const storage = memoryStore()
  let online = false
  const sent: string[] = []
  const queue = new SessionQueue(storage, async () => 'alice', async item => { if (!online) throw Error('offline'); sent.push(item.id) })
  await Promise.all([queue.enqueue(entry('focus-a')), queue.enqueue(entry('focus-b')), queue.enqueue(entry('focus-a'))])
  assert.equal(await queue.flush(), 2)
  assert.equal((await queue.read('alice')).length, 2)
  online = true
  await Promise.all([queue.flush(), queue.enqueue(entry('focus-c')), queue.flush()])
  assert.deepEqual(sent, ['focus-a', 'focus-b', 'focus-c'])
  assert.equal((await queue.read('alice')).length, 0)
})

test('account switch cannot submit old-owner records under the new owner', async () => {
  let owner = 'alice'
  const storage = memoryStore()
  const sent: string[] = []
  const queue = new SessionQueue(storage, async () => owner, async item => { sent.push(item.id); owner = 'bob' })
  await queue.enqueue(entry('focus-a')); await queue.enqueue(entry('focus-b'))
  assert.equal(await queue.flush(), 1)
  assert.deepEqual(sent, ['focus-a'])
  assert.equal((await queue.read('alice')).length, 1)
  assert.equal((await queue.read('bob')).length, 0)
})

test('a restarted queue preserves a completed record, and remote data wins deduplication', async () => {
  const storage = memoryStore()
  const first = new SessionQueue(storage, async () => 'alice', async () => {})
  await first.enqueue(entry('focus-a'))
  const restarted = new SessionQueue(storage, async () => 'alice', async () => {})
  assert.equal((await restarted.read('alice')).length, 1)
  const remote = { ...entry('focus-a'), taskId: null, actualMinutes: 20 } as any
  assert.equal(mergeSessions([remote], [entry('focus-a')]).length, 1)
  assert.equal(mergeSessions([remote], [entry('focus-a')])[0].actualMinutes, 20)
})
