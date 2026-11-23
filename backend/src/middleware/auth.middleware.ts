import type { FastifyReply, FastifyRequest } from 'fastify'
import { verifyAccessToken } from '../auth/auth.service.js'

// 解析 Authorization: Bearer <token>
export function extractBearer(req: FastifyRequest): string | null {
  const authz = req.headers.authorization
  if (authz?.startsWith('Bearer ')) return authz.slice(7)
  return null
}

// 鉴权 hook：校验 access token，注入 req.userId
// 用法：app.addHook('preHandler', requireAuth) 对单路由：
//   app.get('/plan', { preHandler: requireAuth }, handler)
export async function requireAuth(req: FastifyRequest, reply: FastifyReply) {
  const token = extractBearer(req)
  if (!token) return reply.code(401).send({ error: 'UNAUTHORIZED' })
  try {
    req.userId = verifyAccessToken(token)
  } catch {
    return reply.code(401).send({ error: 'UNAUTHORIZED' })
  }
}

// 为 FastifyRequest 扩展 userId 字段（供 requireAuth 注入后使用）
declare module 'fastify' {
  interface FastifyRequest {
    userId?: string
  }
}