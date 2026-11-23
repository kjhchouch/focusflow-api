// 后端入口：注册插件、健康检查、路由装载
// 快速引导阶段只做骨架 + /health，业务路由分模块挂载

import Fastify from 'fastify'
import cors from '@fastify/cors'
import 'dotenv/config'
import { config } from './config.js'
import { authRoutes } from './auth/auth.routes.js'
import { planRoutes } from './plan/plan.routes.js'
import { taskRoutes } from './tasks/task.routes.js'
import { sessionRoutes } from './sessions/session.routes.js'
import { goalRoutes } from './goals/goal.routes.js'
import { aiRoutes } from './ai/ai.routes.js'

const app = Fastify({
  logger: {
    transport: { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss' } },
  },
})

await app.register(cors, { origin: true })

// 健康检查
app.get('/health', async () => ({ status: 'ok', ts: Date.now() }))

// 业务路由（后续模块按此模式继续注册）
await app.register(authRoutes, { prefix: '/api' })
await app.register(planRoutes, { prefix: '/api' })
await app.register(taskRoutes, { prefix: '/api' })
await app.register(sessionRoutes, { prefix: '/api' })
await app.register(goalRoutes, { prefix: '/api' })
await app.register(aiRoutes, { prefix: '/api' })

try {
  await app.listen({ port: config.port, host: '0.0.0.0' })
  app.log.info(`focusflow backend listening on ${config.port}`)
} catch (err) {
  app.log.error(err)
  process.exit(1)
}