import type { FastifyInstance } from 'fastify'
import { prisma } from '../lib/prisma.js'
import { requireAuth } from '../middleware/auth.middleware.js'

type GoalBody = {
  title?: string
  targetBlocks?: number | null
  targetRate?: number | null
  status?: 'active' | 'achieved' | 'archived'
}

export async function goalRoutes(app: FastifyInstance) {
  app.get('/goals', { preHandler: requireAuth }, async (req, reply) => {
    const goals = await prisma.goal.findMany({
      where: { userId: req.userId! },
      orderBy: { createdAt: 'asc' },
    })
    return reply.send({ goals })
  })

  app.post('/goals', { preHandler: requireAuth }, async (req, reply) => {
    const body = (req.body ?? {}) as GoalBody
    if (!body.title) return reply.code(400).send({ error: 'TITLE_REQUIRED' })
    const goal = await prisma.goal.create({
      data: {
        userId: req.userId!,
        title: body.title,
        targetBlocks: body.targetBlocks ?? null,
        targetRate: body.targetRate ?? null,
        status: body.status ?? 'active',
      },
    })
    return reply.code(201).send({ goal })
  })

  app.put('/goals/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = (req.body ?? {}) as GoalBody
    const existing = await prisma.goal.findFirst({ where: { id, userId: req.userId! } })
    if (!existing) return reply.code(404).send({ error: 'NOT_FOUND' })
    const goal = await prisma.goal.update({
      where: { id },
      data: {
        ...(body.title !== undefined && { title: body.title }),
        ...(body.targetBlocks !== undefined && { targetBlocks: body.targetBlocks }),
        ...(body.targetRate !== undefined && { targetRate: body.targetRate }),
        ...(body.status !== undefined && { status: body.status }),
      },
    })
    return reply.send({ goal })
  })

  app.delete('/goals/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const existing = await prisma.goal.findFirst({ where: { id, userId: req.userId! } })
    if (!existing) return reply.code(404).send({ error: 'NOT_FOUND' })
    await prisma.goal.delete({ where: { id } })
    return reply.send({ ok: true })
  })
}