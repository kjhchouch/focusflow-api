import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import { prisma } from '../lib/prisma.js'
import { requireAuth } from '../middleware/auth.middleware.js'

const clamp = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback
}

type TaskBody = {
  name?: string
  nextAction?: string | null
  completionCriterion?: string | null
  estimatedMinutes?: number
  project?: string | null
  parentTaskId?: string | null
  status?: 'todo' | 'doing' | 'done' | 'archived'
  priority?: 'high' | 'medium' | 'low'
  scheduledStart?: string | null
  scheduledEnd?: string | null
  dueDate?: string | null
  category?: string | null
  sortOrder?: number
}

export async function taskRoutes(app: FastifyInstance) {
  // 列表（可按状态过滤）
  app.get('/tasks', { preHandler: requireAuth }, async (req, reply) => {
    const { status } = (req.query ?? {}) as { status?: string }
    const where: Prisma.TaskWhereInput = { userId: req.userId! }
    if (status && ['todo', 'doing', 'done', 'archived'].includes(status)) where.status = status as never
    const tasks = await prisma.task.findMany({ where, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }] })
    return reply.send({ tasks })
  })

  // 单任务
  app.get('/tasks/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const task = await prisma.task.findFirst({ where: { id, userId: req.userId! } })
    if (!task) return reply.code(404).send({ error: 'NOT_FOUND' })
    return reply.send({ task })
  })

  // 创建（支持批量：一次传多个专注块 / AI 拆解子任务）
  app.post('/tasks', { preHandler: requireAuth }, async (req, reply) => {
    const body = (req.body ?? {}) as { tasks?: TaskBody[]; task?: TaskBody }
    const list = body.tasks ?? (body.task ? [body.task] : [])
    if (list.length === 0) return reply.code(400).send({ error: 'TASKS_REQUIRED' })
    if (list.some(t => [t.nextAction, t.completionCriterion].some(v => v != null && (typeof v !== 'string' || v.length > 300)))) return reply.code(400).send({ error: 'INVALID_ACTION' })

    const created = []
    for (const t of list) {
      if (!t.name) throw new Error('NAME_REQUIRED')
      const data = await prisma.task.create({
        data: {
          userId: req.userId!,
          name: t.name,
          nextAction: t.nextAction?.trim() || null,
          nextActionUpdatedAt: t.nextAction?.trim() ? new Date() : null,
          completionCriterion: t.completionCriterion?.trim() || null,
          estimatedMinutes: clamp(t.estimatedMinutes, 1, 480, 25),
          project: t.project ?? undefined,
          parentTaskId: t.parentTaskId ?? undefined,
          status: t.status ?? 'todo',
          priority: t.priority ?? 'medium',
          scheduledStart: t.scheduledStart ? new Date(t.scheduledStart) : undefined,
          scheduledEnd: t.scheduledEnd ? new Date(t.scheduledEnd) : undefined,
          dueDate: t.dueDate ? new Date(t.dueDate) : undefined,
          category: t.category ?? undefined,
          sortOrder: clamp(t.sortOrder, -100000, 100000, 0),
        },
      })
      created.push(data)
    }
    return reply.code(201).send({ tasks: created })
  })

  // 更新
  app.put('/tasks/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = (req.body ?? {}) as TaskBody

    const existing = await prisma.task.findFirst({ where: { id, userId: req.userId! } })
    if (!existing) return reply.code(404).send({ error: 'NOT_FOUND' })
    if ([body.nextAction, body.completionCriterion].some(v => v != null && (typeof v !== 'string' || v.length > 300))) return reply.code(400).send({ error: 'INVALID_ACTION' })

    const data: Prisma.TaskUpdateInput = {}
    if (body.name !== undefined) data.name = body.name
    if (body.nextAction !== undefined) { data.nextAction = body.nextAction?.trim() || null; data.nextActionUpdatedAt = new Date() }
    if (body.completionCriterion !== undefined) data.completionCriterion = body.completionCriterion?.trim() || null
    if (body.estimatedMinutes !== undefined) data.estimatedMinutes = clamp(body.estimatedMinutes, 1, 480, 25)
    if (body.project !== undefined) data.project = body.project
    if (body.parentTaskId !== undefined) data.parentTask = body.parentTaskId ? { connect: { id: body.parentTaskId } } : { disconnect: true }
    if (body.status !== undefined) {
      data.status = body.status as never
      if (body.status === 'done') data.completedAt = new Date()
      if (body.status === 'todo' || body.status === 'doing') data.completedAt = null
    }
    if (body.priority !== undefined) data.priority = body.priority as never
    if (body.scheduledStart !== undefined) data.scheduledStart = body.scheduledStart ? new Date(body.scheduledStart) : null
    if (body.scheduledEnd !== undefined) data.scheduledEnd = body.scheduledEnd ? new Date(body.scheduledEnd) : null
    if (body.dueDate !== undefined) data.dueDate = body.dueDate ? new Date(body.dueDate) : null
    if (body.category !== undefined) data.category = body.category
    if (body.sortOrder !== undefined) data.sortOrder = clamp(body.sortOrder, -100000, 100000, 0)

    const task = await prisma.task.update({ where: { id }, data })
    return reply.send({ task })
  })

  // Idempotent, last-write-wins continuation note; protects newer edits on other devices.
  app.put('/tasks/:id/continuation', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = (req.body ?? {}) as { nextAction?: unknown; completionCriterion?: unknown; updatedAt?: unknown }
    if (typeof body.nextAction !== 'string' || body.nextAction.length > 300 || typeof body.updatedAt !== 'string' || (body.completionCriterion != null && (typeof body.completionCriterion !== 'string' || body.completionCriterion.length > 300))) return reply.code(400).send({ error: 'INVALID_ACTION' })
    const updatedAt = new Date(body.updatedAt)
    if (!Number.isFinite(+updatedAt) || +updatedAt > Date.now() + 300000) return reply.code(400).send({ error: 'INVALID_TIME' })
    const existing = await prisma.task.findFirst({ where: { id, userId: req.userId! } })
    if (!existing) return reply.code(404).send({ error: 'NOT_FOUND' })
    await prisma.task.updateMany({ where: { id, userId: req.userId!, OR: [{ nextActionUpdatedAt: null }, { nextActionUpdatedAt: { lte: updatedAt } }] }, data: { nextAction: body.nextAction.trim() || null, nextActionUpdatedAt: updatedAt, ...(body.completionCriterion !== undefined ? { completionCriterion: typeof body.completionCriterion === 'string' ? body.completionCriterion.trim() || null : null } : {}) } })
    const task = await prisma.task.findFirst({ where: { id, userId: req.userId! } })
    return reply.send({ task })
  })

  // 删除
  app.delete('/tasks/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const existing = await prisma.task.findFirst({ where: { id, userId: req.userId! } })
    if (!existing) return reply.code(404).send({ error: 'NOT_FOUND' })
    await prisma.task.delete({ where: { id } })
    return reply.send({ ok: true })
  })
}
