import type { FocusSession, Task } from './api'
import { dayKey } from './domain'

const STEPS = [5, 8, 10, 15, 20, 25, 35, 45, 60, 75, 90]
export type DurationSuggestion = { minutes: number; direction: 'up' | 'down'; reason: string; evidenceIds: string[] }

/** Only consecutive recent, comparable sessions qualify; never infer ability or health. */
export function suggestDuration(sessions: FocusSession[], current: number, now = Date.now()): DurationSuggestion | null {
  if (current < 5 || current > 90) return null
  const recent = sessions.filter(s => {
    const t = Date.parse(s.endedAt)
    return Number.isFinite(t) && t <= now && t >= now - 14 * 86400000
  }).sort((a, b) => b.endedAt.localeCompare(a.endedAt)).slice(0, 3)
  if (recent.length < 3 || recent.some(s => s.plannedMinutes !== current)) return null
  const allComplete = recent.every(s => s.endReason === 'completed')
  const allEarly = recent.every(s => s.endReason !== 'completed' && s.actualMinutes < current / 2)
  const target = allComplete ? STEPS.find(x => x > current) : allEarly ? [...STEPS].reverse().find(x => x < current) : undefined
  if (!target) return null
  return { minutes: target, direction: allComplete ? 'up' : 'down', reason: allComplete ? `最近 3 次 ${current} 分钟专注都已完成。` : `最近 3 次 ${current} 分钟专注都在中途结束。`, evidenceIds: recent.map(s => s.id) }
}

export type ProjectInsight = { name: string; minutes: number; sessions: number; completed: number; latest: string; tasks: string[] }
/** A captured task name marks modern snapshots, including an intentionally empty project. */
export function sessionProject(session: FocusSession, task?: Task): string {
  return session.projectName || (session.taskName ? null : task?.project) || '未归类'
}
export function projectInsights(sessions: FocusSession[], tasks: Task[]): ProjectInsight[] {
  const byId = new Map(tasks.map(t => [t.id, t]))
  const groups = new Map<string, ProjectInsight>()
  for (const s of sessions) {
    const task = s.taskId ? byId.get(s.taskId) : undefined
    const project = sessionProject(s, task)
    const name = s.taskName || task?.name
    const g = groups.get(project) ?? { name: project, minutes: 0, sessions: 0, completed: 0, latest: s.endedAt, tasks: [] }
    g.minutes += s.actualMinutes; g.sessions++; if (s.endReason === 'completed') g.completed++
    if (s.endedAt > g.latest) g.latest = s.endedAt
    if (name && !g.tasks.includes(name)) g.tasks.push(name)
    groups.set(project, g)
  }
  return [...groups.values()].sort((a, b) => b.latest.localeCompare(a.latest))
}

export function weeklyInsight(sessions: FocusSession[], tasks: Task[], now = new Date()) {
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
  const end = new Date(monday); end.setDate(end.getDate() + 7)
  const from = dayKey(monday), to = dayKey(end)
  const week = sessions.filter(s => { const day = dayKey(s.endedAt); return day >= from && day < to })
  const projects = projectInsights(week, tasks)
  const activeTask = [...tasks].filter(t => t.nextAction && t.status !== 'done' && t.status !== 'archived')
    .sort((a, b) => (b.nextActionUpdatedAt || '').localeCompare(a.nextActionUpdatedAt || ''))[0]
  return { from, to, sessions: week.length, minutes: week.reduce((sum, s) => sum + s.actualMinutes, 0),
    completed: week.filter(s => s.endReason === 'completed').length,
    interrupted: week.filter(s => s.endReason === 'interrupted').length,
    skipped: week.filter(s => s.endReason === 'skipped').length,
    projects, continuation: activeTask ? { taskName: activeTask.name, nextAction: activeTask.nextAction! } : null }
}
