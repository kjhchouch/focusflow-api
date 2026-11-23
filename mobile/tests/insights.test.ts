import test from 'node:test'
import assert from 'node:assert/strict'
import { suggestDuration, projectInsights, weeklyInsight } from '../src/lib/insights'
import type { FocusSession, Task } from '../src/lib/api'

const now = new Date('2026-11-12T12:00:00')
const session = (id: string, reason: FocusSession['endReason'], mins = 25): FocusSession => ({ id, taskId: 'task', taskName: '原任务', projectName: '论文', startedAt: new Date(+now - 1800000).toISOString(), endedAt: new Date(+now - Number(id) * 60000).toISOString(), plannedMinutes: 25, actualMinutes: mins, endReason: reason })
const task = { id: 'task', name: '改名后', project: '其他', status: 'todo', nextAction: '继续读方法', nextActionUpdatedAt: now.toISOString() } as Task
test('suggestions require three comparable recent sessions and clear evidence', () => {
  assert.equal(suggestDuration([session('1','completed'),session('2','completed')],25,+now), null)
  assert.equal(suggestDuration([session('1','completed'),session('2','completed'),session('3','completed')],25,+now)?.minutes,35)
  assert.equal(suggestDuration([session('1','interrupted',5),session('2','skipped',4),session('3','interrupted',2)],25,+now)?.minutes,20)
  assert.equal(suggestDuration([session('1','completed'),session('2','completed'),session('3','interrupted',3)],25,+now), null)
  assert.equal(suggestDuration([session('1','completed'),session('2','completed'),session('3','completed')],15,+now), null)
  assert.equal(suggestDuration([session('1','completed'),session('2','completed'),session('3','completed')],25,+now + 15*86400000), null)
})
test('project reports preserve historical snapshots and continuation', () => {
  const items = [session('1','completed'), session('2','interrupted',5)]
  const projects = projectInsights(items,[task])
  assert.equal(projects[0].name,'论文'); assert.deepEqual(projects[0].tasks,['原任务']); assert.equal(projects[0].minutes,30)
  const week = weeklyInsight(items,[task],now)
  assert.equal(week.sessions,2); assert.equal(week.interrupted,1); assert.equal(week.continuation?.nextAction,'继续读方法')
})
test('a task assigned to a project later does not rewrite the earlier ungrouped snapshot', () => {
  const previous = { ...session('1','completed'), projectName: null }
  assert.equal(projectInsights([previous], [task])[0].name, '未归类')
})
