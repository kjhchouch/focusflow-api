import { AppState } from 'react-native'
import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react'
import { restoreSession, onSessionInvalidated, setMemTokens, setTokens, clearTokens, getUser, setUser, type StoredUser } from './auth.storage'
import { apiMe, apiLogin, apiRegister, apiLogout, ApiError, syncPendingSessions, syncContinuations } from './api'

type AuthState = {
  /** null = 启动恢复中；null token = 未登录 */
  token: string | null
  user: StoredUser | null
  booting: boolean
  signIn: (email: string, password: string) => Promise<StoredUser>
  signUp: (email: string, password: string, displayName?: string) => Promise<StoredUser>
  signOut: () => Promise<void>
  refreshUser: () => Promise<void>
  setOnboarded: (v: boolean) => void
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null)
  const [user, setUserState] = useState<StoredUser | null>(null)
  const [booting, setBooting] = useState(true)

  useEffect(() => onSessionInvalidated(() => { setToken(null); setUserState(null) }), [])
  useEffect(() => {
    const retry = () => { void syncPendingSessions().catch(() => {}); void syncContinuations().catch(() => {}) }
    const sub = AppState.addEventListener('change', state => { if (state === 'active') retry() })
    // A connection can return while the user stays in the app; empty queues make no request.
    const timer = setInterval(() => { if (AppState.currentState === 'active') retry() }, 30000)
    return () => { sub.remove(); clearInterval(timer) }
  }, [])

  // 启动：从持久化恢复会话
  useEffect(() => {
    ;(async () => {
      try {
      const sess = await restoreSession()
      const u = await getUser()
      if (sess.access) {
        setToken(sess.access)
        setUserState(u)
        // 后台刷新用户信息，校验 token 有效性；失败则登出
        try {
          const { user: fresh } = await apiMe()
          setUserState(fresh)
          await setUser(fresh)
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) {
          // 凭证确认失效才退出；断网保留会话
          setToken(null)
          setUserState(null)
          await clearTokens()
          }
        }
      }
      setBooting(false)
      void syncPendingSessions().catch(() => {})
      void syncContinuations().catch(() => {})
      } catch { /* 存储异常时仍结束启动，允许重新登录。 */ } finally { setBooting(false) }
    })()
  }, [])

  const applyAuth = useCallback(
    async (data: { access: string; refresh: string; user?: StoredUser }) => {
      await setTokens(data)
      setToken(data.access)
      if (data.user) {
        setUserState(data.user)
        await setUser(data.user)
      }
    },
    [],
  )

  const signIn = useCallback(
    async (email: string, password: string) => {
      const data = await apiLogin(email, password)
      await applyAuth(data)
      void syncPendingSessions().catch(() => {})
      void syncContinuations().catch(() => {})
      return data.user as StoredUser
    },
    [applyAuth],
  )

  const signUp = useCallback(
    async (email: string, password: string, displayName?: string) => {
      const data = await apiRegister(email, password, displayName)
      await applyAuth(data)
      void syncPendingSessions().catch(() => {})
      return data.user as StoredUser
    },
    [applyAuth],
  )

  const signOut = useCallback(async () => {
    await apiLogout()
    setMemTokens({ access: null, refresh: null })
    setToken(null)
    setUserState(null)
  }, [])

  const refreshUser = useCallback(async () => {
    const { user: fresh } = await apiMe()
    setUserState(fresh)
    await setUser(fresh)
  }, [])

  const setOnboarded = useCallback((v: boolean) => {
    setUserState((prev) => {
      if (!prev) return prev
      const next = { ...prev, onboarded: v }
      void setUser(next)
      return next
    })
  }, [])

  const value = useMemo(
    () => ({ token, user, booting, signIn, signUp, signOut, refreshUser, setOnboarded }),
    [token, user, booting, signIn, signUp, signOut, refreshUser, setOnboarded],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
