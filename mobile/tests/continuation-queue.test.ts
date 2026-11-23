import test from 'node:test'
import assert from 'node:assert/strict'
import { ContinuationQueue, applyContinuations } from '../src/lib/continuation-queue'

const storage = () => {
  const data = new Map<string, string>()
  return { data, getItem: async (key: string) => data.get(key) ?? null, setItem: async (key: string, value: string) => { data.set(key, value) } }
}
const note = (taskId: string, nextAction: string, updatedAt: string) => ({ taskId, nextAction, updatedAt })
test('offline notes survive restart and a failed send; newest edit wins', async () => {
  const store = storage(); let online = false; const sent: string[] = []
  const queue = new ContinuationQueue(store, async () => 'a', async item => { if (!online) throw Error('offline'); sent.push(item.nextAction) })
  await Promise.all([queue.enqueue(note('t','one','2026-11-01')), queue.enqueue(note('t','two','2026-11-02'))])
  assert.equal(await queue.flush(), 1)
  assert.equal((await queue.read('a'))[0].nextAction, 'two')
  const restarted = new ContinuationQueue(store, async () => 'a', async item => { sent.push(item.nextAction) })
  assert.equal((await restarted.read('a')).length, 1)
  online = true; assert.equal(await restarted.flush(), 0); assert.deepEqual(sent, ['two'])
})
test('switching accounts does not send another account’s notes', async () => {
  const store = storage(); let owner = 'a'; const sent: string[] = []
  const queue = new ContinuationQueue(store, async () => owner, async item => { sent.push(item.taskId); owner = 'b' })
  await queue.enqueue(note('one','x','2026-11-01')); await queue.enqueue(note('two','y','2026-11-02'))
  assert.equal(await queue.flush(), 1); assert.deepEqual(sent, ['one']); assert.equal((await queue.read('b')).length, 0)
})
test('pending note never replaces a newer server edit', () => {
  const tasks = [{ id:'t', nextAction:'server', nextActionUpdatedAt:'2026-11-03' }]
  assert.equal(applyContinuations(tasks,[note('t','old','2026-11-02')])[0].nextAction, 'server')
  assert.equal(applyContinuations(tasks,[note('t','new','2026-11-04')])[0].nextAction, 'new')
})
test('a later resume note keeps an unsynced completion criterion', async () => {
  const store = storage()
  const queue = new ContinuationQueue(store, async () => 'a', async () => {})
  await queue.enqueue({ ...note('t', 'start', '2026-11-01'), completionCriterion: 'collect three papers' })
  await queue.enqueue(note('t', 'continue reading', '2026-11-02'))
  const pending = await queue.read('a')
  assert.equal(pending.length, 1)
  assert.equal(pending[0].nextAction, 'continue reading')
  assert.equal(pending[0].completionCriterion, 'collect three papers')
})
