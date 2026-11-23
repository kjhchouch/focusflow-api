import type { FastifyInstance } from 'fastify'
import { prisma } from '../lib/prisma.js'
import { authService } from './auth.service.js'
import { requireAuth } from '../middleware/auth.middleware.js'

// 统一错误 → HTTP 状态码
const statusOf = (err: unknown) => {
  const msg = err instanceof Error ? err.message : 'UNKNOWN'
  const table: Record<string, number> = {
    EMAIL_TAKEN: 409,
    INVALID_CREDENTIALS: 401,
    INVALID_REFRESH: 401,
    INVALID_TOKEN: 401,
  }
  return table[msg] ?? 400
}

export async function authRoutes(app: FastifyInstance) {
  // 注册
  app.post('/auth/register', async (req, reply) => {
    const { email, password, displayName } = (req.body ?? {}) as {
      email?: string
      password?: string
      displayName?: string
    }
    if (!email || !password) return reply.code(400).send({ error: 'EMAIL_PASSWORD_REQUIRED' })
    if (password.length < 6) return reply.code(400).send({ error: 'WEAK_PASSWORD' })
    try {
      const data = await authService.register(email, password, displayName)
      return reply.code(201).send(data)
    } catch (err) {
      return reply.code(statusOf(err)).send({ error: err instanceof Error ? err.message : 'UNKNOWN' })
    }
  })

  // 登录
  app.post('/auth/login', async (req, reply) => {
    const { email, password } = (req.body ?? {}) as { email?: string; password?: string }
    if (!email || !password) return reply.code(400).send({ error: 'EMAIL_PASSWORD_REQUIRED' })
    try {
      const data = await authService.login(email, password)
      return reply.send(data)
    } catch (err) {
      return reply.code(statusOf(err)).send({ error: err instanceof Error ? err.message : 'UNKNOWN' })
    }
  })

  // 刷新令牌
  app.post('/auth/refresh', async (req, reply) => {
    const { refresh } = (req.body ?? {}) as { refresh?: string }
    if (!refresh) return reply.code(400).send({ error: 'REFRESH_REQUIRED' })
    try {
      const data = await authService.refresh(refresh)
      return reply.send(data)
    } catch (err) {
      return reply.code(statusOf(err)).send({ error: err instanceof Error ? err.message : 'UNKNOWN' })
    }
  })

  // 登出（携带 refresh 作为 body）
  app.post('/auth/logout', async (req, reply) => {
    const { refresh } = (req.body ?? {}) as { refresh?: string }
    if (refresh) await authService.logout(refresh)
    return reply.send({ ok: true })
  })

  // 获取当前用户（需 access token，Header: Authorization Bearer <token>）
  app.get('/auth/me', { preHandler: requireAuth }, async (req, reply) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId! } })
    return reply.send({ user: authService.safeUser(user) })
  })
}