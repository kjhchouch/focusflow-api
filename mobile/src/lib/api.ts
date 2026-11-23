import { SessionQueue, mergeSessions } from './session-queue'
import { ContinuationQueue, applyContinuations } from './continuation-queue'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { getUser } from './auth.storage'
import {
  syncAccessToken,
  invalidateSession,
  getMemToken,
  setTokens,
  clearTokens,
  type TokenPair,
} from './auth.storage'

/* ============================================================
   API 层 — 后端接口统一封装
   后端地址：EXPO_PUBLIC_API_URL
     - iOS 模拟器: http://localhost:4000
     - Android 模拟器: http://10.0.2.2:4000
     - 真机: http://<局域网 IP>:4000
   鉴权：JWT Bearer；401 时用 refresh 续期并重试一次
   ============================================================ */

const BASE = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000/api'

async function fetchTimed(url: string, init: RequestInit, timeoutMs = 15000): Promise<Response> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  try { return await fetch(url, { ...init, signal: controller.signal }) }
  finally { clearTimeout(timeout) }
}

export class ApiError extends Error {
  status: number
  payload: any
  constructor(status: number, message: string, payload?: any) {
    super(message)
    this.status = status
    this.payload = payload
  }
}

/** 读取 access token（内存缓存，由 AuthContext 在启动时填充） */
export const getAccessToken = () => syncAccessToken()

/** 当前是否已登录（有 access token） */
export const isAuthed = () => Boolean(getAccessToken())

// 续期锁：避免并发 401 时多次刷新
let refreshPromise: Promise<TokenPair | null> | null = null

async function doRefresh(): Promise<TokenPair | null> {
  const refresh = getMemToken('refresh')
  if (!refresh) return null
  const res = await fetchTimed(`${BASE}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh }),
  })
  if (res.status === 401 || res.status === 403) return null
  if (!res.ok) throw new ApiError(res.status, '登录续期暂不可用，请稍后重试')
  const data = await res.json()
  if (getMemToken('refresh') !== refresh) throw new Error('账户已切换，请重试')
  await setTokens(data)
  return data
}

export async function refreshOnce(): Promise<TokenPair | null> {
  if (!refreshPromise) {
    refreshPromise = doRefresh().finally(() => {
      refreshPromise = null
    })
  }
  return refreshPromise
}

async function request(
  method: string,
  path: string,
  body?: unknown,
  retried = false,
  expectedUserId?: string,
): Promise<any> {
  if (expectedUserId && (await getUser())?.id !== expectedUserId) throw new Error('账户已切换')
  const token = getAccessToken()
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`

  const res = await fetchTimed(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  }, path.startsWith('/ai/') ? 45000 : 15000)

  if (res.status === 401 && token && token !== getAccessToken()) throw new Error('登录状态已更新，请重试')
  if (res.status === 401 && !retried && !['/auth/login', '/auth/register'].includes(path)) {
    const renewed = await refreshOnce()
    if (renewed) return request(method, path, body, true, expectedUserId)
  }

  if (res.status === 401 && token && !['/auth/login', '/auth/register'].includes(path)) await invalidateSession()
  const text = await res.text()
  const data = text ? safeParse(text) : null
  if (!res.ok) {
    const msg = data?.error || (typeof data === 'string' ? data : `HTTP ${res.status}`)
    throw new ApiError(res.status, typeof msg === 'string' ? msg : JSON.stringify(msg), data)
  }
  return data
}

function safeParse(text: string): any {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

export const api = {
  get: (path: string) => request('GET', path),
  post: (path: string, body?: unknown) => request('POST', path, body),
  put: (path: string, body?: unknown) => request('PUT', path, body),
  del: (path: string) => request('DELETE', path),
}

/* ============================================================
   领域接口 — 与后端契约一一对应
   ============================================================ */

export interface AuthUser {
  id: string
  email: string
  displayName: string | null
  onboarded: boolean
}

// ---------- 鉴权 ----------
export async function apiRegister(email: string, password: string, displayName?: string) {
  return api.post('/auth/register', { email, password, displayName })
}
export async function apiLogin(email: string, password: string) {
  return api.post('/auth/login', { email, password })
}
export async function apiMe() {
  const data = await api.get('/auth/me')
  return data as { user: AuthUser }
}
export async function apiLogout() {
  const refresh = getMemToken('refresh')
  try {
    if (refresh) await api.post('/auth/logout', { refresh })
  } catch {
    /* 忽略登出错误 */
  }
  await clearTokens()
}

// ---------- 计划 / Onboarding ----------
export async function apiGetCachedPlan(): Promise<{ plan: { blockLength: number; blockCount: number; targetRate: number } } | null> {
  const user = await getUser()
  if (!user) return null
  const raw = await AsyncStorage.getItem(`gf-plan:${user.id}`)
  if (!raw) return null
  try { return JSON.parse(raw) } catch { return null }
}
export async function apiGetPlan() {
  const user = await getUser()
  try {
    const data = await api.get('/plan')
    if (user) await AsyncStorage.setItem(`gf-plan:${user.id}`, JSON.stringify(data)).catch(() => {})
    return data
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) throw error
    const cached = user ? await AsyncStorage.getItem(`gf-plan:${user.id}`) : null
    return cached ? JSON.parse(cached) : { plan: { blockLength: 25, blockCount: 3, targetRate: 70 }, offline: true }
  }
}
export interface PlanInput {
  plan?: {
    blockLength?: number
    blockCount?: number
    targetRate?: number
  }
  onboardingAnswers?: string[]
  onboarded?: boolean
}
export async function apiUpdatePlan(body: PlanInput) {
  const data = await api.put('/plan', body)
  const user = await getUser()
  if (user) await AsyncStorage.setItem(`gf-plan:${user.id}`, JSON.stringify(data)).catch(() => {})
  return data
}

// ---------- 任务 ----------
export type TaskStatus = 'todo' | 'doing' | 'done' | 'archived'
export type Priority = 'high' | 'medium' | 'low'
export interface Task {
  id: string
  name: string
  nextAction?: string | null
  completionCriterion?: string | null
  nextActionUpdatedAt?: string | null
  estimatedMinutes: number
  project: string | null
  parentTaskId: string | null
  status: TaskStatus
  priority: Priority
  scheduledStart: string | null
  scheduledEnd: string | null
  dueDate: string | null
  category: string | null
  completedAt: string | null
  sortOrder: number
}
export interface TaskInput {
  name: string
  nextAction?: string | null
  completionCriterion?: string | null
  estimatedMinutes?: number
  project?: string | null
  parentTaskId?: string | null
  status?: TaskStatus
  priority?: Priority
  scheduledStart?: string | null
  scheduledEnd?: string | null
  dueDate?: string | null
  category?: string | null
  sortOrder?: number
}
export let tasksFromCache = false
const continuationQueue = new ContinuationQueue(AsyncStorage, async () => (await getUser())?.id ?? null, async (item, userId) => {
  try { const result = await request('PUT', `/tasks/${encodeURIComponent(item.taskId)}/continuation`, { nextAction: item.nextAction, updatedAt: item.updatedAt, ...(item.completionCriterion !== undefined ? { completionCriterion: item.completionCriterion } : {}) }, false, userId); if (result.task) await updateTaskCache(userId, cached => [...cached.filter(t => t.id !== item.taskId), result.task].sort((a,b) => a.sortOrder - b.sortOrder)) }
  catch (error) { if (!(error instanceof ApiError && error.status === 404 && error.payload?.error === 'NOT_FOUND')) throw error }
})
export const syncContinuations = () => continuationQueue.flush()
export async function saveContinuation(taskId: string, nextAction: string, completionCriterion?: string | null) {
  const item = { taskId, nextAction: nextAction.trim(), updatedAt: new Date().toISOString(), ...(completionCriterion !== undefined ? { completionCriterion: completionCriterion?.trim() || null } : {}) }
  await continuationQueue.enqueue(item)
  return item
}
export async function pendingContinuationCount(): Promise<number> {
  const user = await getUser()
  return user ? (await continuationQueue.read(user.id)).length : 0
}
export async function apiGetCachedTasks(): Promise<Task[] | null> {
  const user = await getUser()
  if (!user) return null
  const raw = await AsyncStorage.getItem(`gf-tasks:${user.id}`)
  if (!raw) return null
  try { return applyContinuations(JSON.parse(raw) as Task[], await continuationQueue.read(user.id)) }
  catch { return null }
}
export async function apiGetTasks(status?: TaskStatus): Promise<Task[]> {
  const user = await getUser()
  const pendingBefore = user ? await continuationQueue.read(user.id) : []
  let tasks: Task[]
  tasksFromCache = false
  try {
    tasks = (await api.get('/tasks')).tasks
    if (user) await AsyncStorage.setItem(`gf-tasks:${user.id}`, JSON.stringify(tasks)).catch(() => {})
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) throw error
    const cached = user ? await AsyncStorage.getItem(`gf-tasks:${user.id}`) : null
    if (!cached) throw error
    tasks = JSON.parse(cached); tasksFromCache = true
  }
  const pendingAfter = user ? await continuationQueue.read(user.id) : []
  const pending = [...pendingBefore, ...pendingAfter].sort((a,b) => b.updatedAt.localeCompare(a.updatedAt))
  tasks = applyContinuations(tasks, pending)
  return status ? tasks.filter(t => t.status === status) : tasks
}
async function updateTaskCache(userId: string | undefined, change: (tasks: Task[]) => Task[]) {
  if (!userId) return
  try {
    const key = `gf-tasks:${userId}`
    const raw = await AsyncStorage.getItem(key)
    await AsyncStorage.setItem(key, JSON.stringify(change(raw ? JSON.parse(raw) : [])))
  } catch { /* 网络已成功，缓存失败不应诱导重复提交。 */ }
}
export async function apiCreateTasks(tasks: TaskInput[]): Promise<Task[]> {
  const userId = (await getUser())?.id
  const data = await api.post('/tasks', { tasks })
  await updateTaskCache(userId, cached => [...data.tasks, ...cached.filter(t => !data.tasks.some((created: Task) => created.id === t.id))])
  return data.tasks as Task[]
}
export async function apiUpdateTask(id: string, body: Partial<TaskInput>): Promise<Task> {
  const userId = (await getUser())?.id
  const data = await api.put(`/tasks/${id}`, body)
  await updateTaskCache(userId, cached => [...cached.filter(t => t.id !== id), data.task].sort((a,b) => a.sortOrder - b.sortOrder))
  return data.task as Task
}
export async function apiDeleteTask(id: string) {
  const userId = (await getUser())?.id
  const data = await api.del(`/tasks/${id}`)
  await updateTaskCache(userId, cached => cached.filter(t => t.id !== id))
  return data
}

// ---------- 专注会话 ----------
export type SessionEnd = 'completed' | 'interrupted' | 'skipped'
export interface FocusSession {
  id: string
  taskId: string | null
  taskName?: string | null
  projectName?: string | null
  startedAt: string
  endedAt: string
  plannedMinutes: number
  actualMinutes: number
  endReason: SessionEnd
}
export interface SessionInput {
  id?: string
  taskId?: string | null
  taskName?: string | null
  projectName?: string | null
  startedAt: string
  endedAt: string
  plannedMinutes?: number
  actualMinutes?: number
  endReason?: SessionEnd
}
const sessionQueue = new SessionQueue(AsyncStorage, async () => (await getUser())?.id ?? null, async (item, userId) => {
  try { await request('POST', '/sessions', item, false, userId) }
  catch (error) {
    // 任务删除后，仍保留投入的专注时间，不让一条失联任务阻塞队列。
    if (error instanceof ApiError && error.status === 404 && error.payload?.error === 'TASK_NOT_FOUND') {
      await request('POST', '/sessions', { ...item, taskId: null }, false, userId)
    } else throw error
  }
})
export const syncPendingSessions = () => sessionQueue.flush()
export const queueSession = (input: SessionInput & { id: string }) => sessionQueue.enqueue(input)
export const pendingSessionCount = async () => {
  const user = await getUser()
  return user ? (await sessionQueue.read(user.id)).length : 0
}
export let sessionsFromCache = false
export async function apiGetSessions(from?: string, to?: string): Promise<FocusSession[]> {
  // The pending snapshot is merged by ID, so network retries need not block loading.
  void syncPendingSessions().catch(() => {})
  const user = await getUser()
  const pending = user ? await sessionQueue.read(user.id) : []
  const params = new URLSearchParams()
  if (from) params.set('from', from)
  if (to) params.set('to', to)
  let remote: FocusSession[] = []
  sessionsFromCache = false
  try { remote = (await api.get(`/sessions?${params}`)).sessions }
  catch (e) {
    if (e instanceof ApiError && e.status === 401) throw e
    if (!user) throw e
    const cached = await AsyncStorage.getItem(`gf-sessions:${user.id}`)
    if (!cached && !pending.length) throw e
    remote = cached ? JSON.parse(cached) : []
    sessionsFromCache = true
  }
  if (user && !from && !to) await AsyncStorage.setItem(`gf-sessions:${user.id}`, JSON.stringify(remote)).catch(() => {})
  return mergeSessions(remote, pending).filter(s => (!from || s.startedAt >= from) && (!to || s.startedAt <= to))
}
export async function apiCreateSession(input: SessionInput): Promise<FocusSession> {
  return (await api.post('/sessions', input)).session
}
export async function apiDeleteSession(id: string) {
  return api.del(`/sessions/${id}`)
}

// ---------- 目标 ----------
export interface Goal {
  id: string
  title: string
  targetBlocks: number | null
  targetRate: number | null
  currentBlocks: number
  currentStreak: number
  bestStreak: number
  status: string
}
export interface GoalInput {
  title: string
  targetBlocks?: number | null
  targetRate?: number | null
  status?: 'active' | 'achieved' | 'archived'
}
export async function apiGetGoals(): Promise<Goal[]> {
  const data = await api.get('/goals')
  return data.goals as Goal[]
}
export async function apiCreateGoal(input: GoalInput): Promise<Goal> {
  const data = await api.post('/goals', input)
  return data.goal as Goal
}
export async function apiUpdateGoal(id: string, body: Partial<GoalInput>): Promise<Goal> {
  const data = await api.put(`/goals/${id}`, body)
  return data.goal as Goal
}
export async function apiDeleteGoal(id: string) {
  return api.del(`/goals/${id}`)
}

// ---------- AI ----------
export async function aiSuggestNextAction(name: string, context: string, minutes: number): Promise<{ action: string; criterion: string; minutes: number }> {
  return api.post('/ai/next-action', { name, context, minutes })
}
export interface AIParsedTask {
  task_name: string
  due_date: string | null
  estimated_minutes: number | null
  priority: 'high' | 'medium' | 'low' | null
  category: string | null
}
export async function aiParseTasks(text: string): Promise<AIParsedTask[]> {
  const data = await api.post('/ai/parse-tasks', { text })
  const tasks = Array.isArray(data) ? data : data.tasks
  return tasks as AIParsedTask[]
}
export interface AISubtask {
  name: string
  minutes: number
}
export async function aiBreakdownTask(name: string, totalMinutes: number): Promise<AISubtask[]> {
  const data = await api.post('/ai/breakdown-task', { name, totalMinutes })
  const subs = Array.isArray(data) ? data : data.subtasks
  return subs as AISubtask[]
}
