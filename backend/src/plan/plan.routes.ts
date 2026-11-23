import type { FastifyInstance } from 'fastify'
import { prisma } from '../lib/prisma.js'
import { requireAuth } from '../middleware/auth.middleware.js'

// 引导计划：对应前端 derivePlan 产出的 { blockLength, blockCount, targetRate } + onboardingAnswers
// 存储字段在 users 表上（planBlockLength / planBlockCount / planTargetRate / onboardingAnswers）

const clamp = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback
}

export async function planRoutes(app: FastifyInstance) {
  // 读取当前计划 + 引导答案
  app.get('/plan', { preHandler: requireAuth }, async (req, reply) => {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: req.userId! },
      select: {
        onboarded: true,
        planBlockLength: true,
        planBlockCount: true,
        planTargetRate: true,
        onboardingAnswers: true,
      },
    })
    return reply.send({
      onboarded: user.onboarded,
      plan: {
        blockLength: user.planBlockLength,
        blockCount: user.planBlockCount,
        targetRate: user.planTargetRate,
      },
      onboardingAnswers: user.onboardingAnswers,
    })
  })

  // 保存计划（可同时落地 onboarded 标记与引导答案）
  // body: { plan: { blockLength, blockCount, targetRate }, onboardingAnswers?: string[], onboarded?: boolean }
  app.put('/plan', { preHandler: requireAuth }, async (req, reply) => {
    const body = (req.body ?? {}) as {
      plan?: { blockLength?: number; blockCount?: number; targetRate?: number }
      onboardingAnswers?: unknown
      onboarded?: boolean
    }
    const p = body.plan ?? {}
    const update = {
      planBlockLength: clamp(p.blockLength, 5, 90, 25),
      planBlockCount: clamp(p.blockCount, 1, 10, 3),
      planTargetRate: clamp(p.targetRate, 0, 100, 70),
    }
    const data = await prisma.user.update({
      where: { id: req.userId! },
      data: {
        ...update,
        ...(body.onboardingAnswers !== undefined && { onboardingAnswers: body.onboardingAnswers as never }),
        ...(body.onboarded === true && { onboarded: true }),
      },
    })
    return reply.send({
      onboarded: data.onboarded,
      plan: {
        blockLength: data.planBlockLength,
        blockCount: data.planBlockCount,
        targetRate: data.planTargetRate,
      },
    })
  })
}