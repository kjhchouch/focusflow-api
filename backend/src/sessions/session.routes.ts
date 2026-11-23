import type { FastifyInstance } from 'fastify'
import { Prisma } from '@prisma/client'
import { prisma } from '../lib/prisma.js'
import { requireAuth } from '../middleware/auth.middleware.js'

type SessionBody = {
  id?: string
  taskId?: string | null
  taskName?: string | null
  projectName?: string | null
  startedAt: string
  endedAt: string
  plannedMinutes?: number
  actualMinutes?: number
  endReason?: 'completed' | 'interrupted' | 'skipped'
}

export async function sessionRoutes(app: FastifyInstance) {
  // 列表（可按日期范围过滤，用于统计页）
  app.get('/sessions', { preHandler: requireAuth }, async (req, reply) => {
    const { from, to } = (req.query ?? {}) as { from?: string; to?: string }
    const sessions = await prisma.focusSession.findMany({
      where: {
        userId: req.userId!,
        ...(from || to
          ? { startedAt: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) } }
          : {}),
      },
      orderBy: { startedAt: 'desc' },
    })
    return reply.send({ sessions })
  })

  // 创建专注会话
  app.post('/sessions', { preHandler: requireAuth }, async (req, reply) => {
    const body = (req.body ?? {}) as SessionBody
    if (!body.startedAt || !body.endedAt) return reply.code(400).send({ error: 'TIME_REQUIRED' })
    const startedAt = new Date(body.startedAt)
    const endedAt = new Date(body.endedAt)
    if (!Number.isFinite(+startedAt) || !Number.isFinite(+endedAt)) {
      return reply.code(400).send({ error: 'INVALID_TIME' })
    }

    if (endedAt < startedAt) return reply.code(400).send({ error: 'INVALID_TIME_RANGE' })
    if (body.id && !/^focus-[a-zA-Z0-9-]{8,100}$/.test(body.id)) return reply.code(400).send({ error: 'INVALID_SESSION_ID' })
    if (body.endReason && !['completed', 'interrupted', 'skipped'].includes(body.endReason)) return reply.code(400).send({ error: 'INVALID_END_REASON' })
    if ([body.taskName, body.projectName].some(v => v != null && (typeof v !== 'string' || v.length > 200))) return reply.code(400).send({ error: 'INVALID_SESSION_CONTEXT' })
    const planned = Number(body.plannedMinutes ?? 25)
    const actual = Number(body.actualMinutes ?? Math.min(planned, Math.floor((endedAt.getTime() - startedAt.getTime()) / 60000)))
    if (!Number.isInteger(planned) || planned < 1 || planned > 480 || !Number.isInteger(actual) || actual < 0 || actual > planned || actual > Math.ceil((+endedAt - +startedAt) / 60000)) {
      return reply.code(400).send({ error: 'INVALID_DURATION' })
    }
    if ((body.endReason ?? 'completed') === 'completed' && actual !== planned) return reply.code(400).send({ error: 'INCOMPLETE_SESSION' })
    if (body.id) {
      const existing = await prisma.focusSession.findUnique({ where: { id: body.id } })
      if (existing) {
        if (existing.userId !== req.userId) return reply.code(409).send({ error: 'SESSION_ID_CONFLICT' })
        return reply.send({ session: existing })
      }
    }
    if (body.taskId) {
      const task = await prisma.task.findFirst({ where: { id: body.taskId, userId: req.userId! } })
      if (!task) return reply.code(404).send({ error: 'TASK_NOT_FOUND' })
    }
    // 完成专注块不等同于完成整个任务；由用户单独确认任务完成。
    try {
    const session = await prisma.focusSession.create({
      data: {
        ...(body.id ? { id: body.id } : {}),
        userId: req.userId!,
        taskId: body.taskId ?? null,
        taskName: body.taskName?.trim() || null,
        projectName: body.projectName?.trim() || null,
        startedAt,
        endedAt,
        plannedMinutes: Math.round(planned),
        actualMinutes: Math.floor(actual),
        endReason: body.endReason ?? 'completed',
      },
    })
    return reply.code(201).send({ session })
    } catch (error) {
      if (body.id && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const existing = await prisma.focusSession.findUnique({ where: { id: body.id } })
        if (existing?.userId === req.userId) return reply.send({ session: existing })
        return reply.code(409).send({ error: 'SESSION_ID_CONFLICT' })
      }
      throw error
    }
  })

  // 删除会话
  app.delete('/sessions/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const existing = await prisma.focusSession.findFirst({ where: { id, userId: req.userId! } })
    if (!existing) return reply.code(404).send({ error: 'NOT_FOUND' })
    await prisma.focusSession.delete({ where: { id } })
    return reply.send({ ok: true })
  })
}
