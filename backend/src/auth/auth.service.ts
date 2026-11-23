import { createHash, randomBytes } from 'crypto'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { prisma } from '../lib/prisma.js'
import { config } from '../config.js'

const hashToken = (raw: string) => createHash('sha256').update(raw).digest('hex')

// Ttl 字符串转毫秒："15m"/"30d"/"7d"
function msFromTtl(ttl: string): number {
  const m = ttl.trim().match(/^(\d+)([smhd])$/)
  if (!m) return 30 * 24 * 60 * 60 * 1000
  const n = Number(m[1])
  const base = m[2] === 's' ? 1000 : m[2] === 'm' ? 60000 : m[2] === 'h' ? 3600000 : 86400000
  return n * base
}

// access token: HS256，含 userId
function signAccess(userId: string) {
  return jwt.sign({ sub: userId }, config.jwtAccessSecret, {
    expiresIn: config.jwtAccessTtl as jwt.SignOptions['expiresIn'],
  })
}

// refresh token: 随机的不透明 token，只存哈希入库
function issueRefresh(userId: string) {
  const raw = randomBytes(48).toString('base64url')
  const tokenHash = hashToken(raw)
  const expiresAt = new Date(Date.now() + msFromTtl(config.jwtRefreshTtl))
  return { refresh: raw, tokenHash, expiresAt }
}

// 校验 access token，返回 userId（失败抛错由路由层转 401）
export function verifyAccessToken(token: string): string {
  const payload = jwt.verify(token, config.jwtAccessSecret) as { sub?: string }
  if (!payload.sub) throw new Error('INVALID_TOKEN')
  return payload.sub
}

// —— 对外：面向路由的服务函数 ——
export const authService = {
  // 用户脱敏
  safeUser(
    u: { id: string; email: string; passwordHash: string; displayName: string | null; onboarded: boolean },
  ) {
    return { id: u.id, email: u.email, displayName: u.displayName, onboarded: u.onboarded }
  },

  // 注册：邮箱唯一校验 + 密码哈希（bcrypt 10 轮）+ 返回双令牌
  async register(email: string, password: string, displayName?: string) {
    const emailNorm = email.trim().toLowerCase()
    const exists = await prisma.user.findUnique({ where: { email: emailNorm } })
    if (exists) throw new Error('EMAIL_TAKEN')
    const passwordHash = await bcrypt.hash(password, 10)
    const user = await prisma.user.create({
      data: { email: emailNorm, passwordHash, displayName: displayName?.trim() || undefined },
    })
    return await this.loginWithUserId(user.id)
  },

  // 登录：校验密码，签发双令牌
  async login(email: string, password: string) {
    const emailNorm = email.trim().toLowerCase()
    const user = await prisma.user.findUnique({ where: { email: emailNorm } })
    if (!user) throw new Error('INVALID_CREDENTIALS')
    const ok = await bcrypt.compare(password, user.passwordHash)
    if (!ok) throw new Error('INVALID_CREDENTIALS')
    return await this.loginWithUserId(user.id)
  },

  // 用已认证的 userId 签发令牌（登录后 / refresh 后通用）
  async loginWithUserId(userId: string) {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
    const access = signAccess(userId)
    const { refresh, tokenHash, expiresAt } = issueRefresh(userId)
    await prisma.refreshToken.create({ data: { userId, tokenHash, expiresAt } })
    return { access, refresh, expiresAt, user: this.safeUser(user) }
  },

  // 刷新：校验 refresh（哈希比对 + 未过期 + 未吊销），轮换出新 token，吊销旧 token
  async refresh(rawRefresh: string) {
    const tokenHash = hashToken(rawRefresh)
    const stored = await prisma.refreshToken.findUnique({ where: { tokenHash } })
    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
      throw new Error('INVALID_REFRESH')
    }
    await prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } })
    return await this.loginWithUserId(stored.userId)
  },

  // 登出：吊销指定 refresh token
  async logout(rawRefresh: string) {
    const tokenHash = hashToken(rawRefresh)
    await prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    })
  },
}