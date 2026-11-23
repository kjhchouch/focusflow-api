import type { FastifyInstance } from 'fastify'
import { requireAuth } from '../middleware/auth.middleware.js'
import { aiService } from './ai.service.js'

export async function aiRoutes(app: FastifyInstance) {
  app.post('/ai/next-action', { preHandler: requireAuth }, async (req, reply) => {
    const { name, context, minutes } = (req.body ?? {}) as { name?: unknown; context?: unknown; minutes?: unknown }
    if (typeof name !== 'string' || !name.trim() || name.length > 200 || (context != null && (typeof context !== 'string' || context.length > 500))) return reply.code(400).send({ error: 'INVALID_INPUT' })
    const duration = Number(minutes)
    if (!Number.isInteger(duration) || duration < 1 || duration > 480) return reply.code(400).send({ error: 'INVALID_DURATION' })
    try { return reply.send(await aiService.nextAction(name.trim(), typeof context === 'string' ? context.trim() : '', duration)) }
    catch { return reply.code(502).send({ error: 'AI_UNAVAILABLE' }) }
  })
  // 文本 → 任务数组（导入页解析）
  app.post('/ai/parse-tasks', { preHandler: requireAuth }, async (req, reply) => {
    const { text } = (req.body ?? {}) as { text?: string }
    if (!text?.trim()) return reply.code(400).send({ error: 'TEXT_REQUIRED' })
    try {
      const tasks = await aiService.parseTasks(text)
      return reply.send({ tasks })
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : 'AI_ERROR',
      })
    }
  })

  // 大任务 → 专注块子任务
  app.post('/ai/breakdown-task', { preHandler: requireAuth }, async (req, reply) => {
    const { name, totalMinutes } = (req.body ?? {}) as { name?: string; totalMinutes?: number }
    if (!name?.trim()) return reply.code(400).send({ error: 'NAME_REQUIRED' })
    const minutes = Math.max(5, Math.round(Number(totalMinutes) || 25))
    try {
      const subtasks = await aiService.breakdownTask(name, minutes)
      return reply.send({ subtasks })
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : 'AI_ERROR',
      })
    }
  })
}
