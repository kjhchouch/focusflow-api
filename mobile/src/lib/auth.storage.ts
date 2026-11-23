import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'

const ACCESS_KEY = 'ff.access'
const REFRESH_KEY = 'ff.refresh'
const USER_KEY = 'ff.user'

export interface TokenPair {
  access: string
  refresh: string
  expiresAt?: string
}

export type StoredUser = {
  id: string
  email: string
  displayName: string | null
  onboarded: boolean
}

// Web 平台（Expo Go web 预览）退回 localStorage，其余用 SecureStore
const store = {
  async get(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
      try {
        return window.localStorage.getItem(key)
      } catch {
        return null
      }
    }
    return SecureStore.getItemAsync(key)
  },
  async set(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') {
      try {
        window.localStorage.setItem(key, value)
      } catch {
        /* 忽略 */
      }
      return
    }
    await SecureStore.setItemAsync(key, value)
  },
  async remove(key: string): Promise<void> {
    if (Platform.OS === 'web') {
      try {
        window.localStorage.removeItem(key)
      } catch {
        /* 忽略 */
      }
      return
    }
    await SecureStore.deleteItemAsync(key)
  },
}

/** 读取指定 token */
export async function getToken(kind: 'access' | 'refresh'): Promise<string | null> {
  return store.get(kind === 'access' ? ACCESS_KEY : REFRESH_KEY)
}

/** 同步读取（api.ts 顶层逻辑使用；SecureStore 在 native 是异步，这里做兜底） */
// native 下 SecureStore 为异步，为避免 api.ts 每次同步读取，改由 AuthContext 把 token 注入内存缓存
let memToken: { access: string | null; refresh: string | null } = { access: null, refresh: null }

export function setMemTokens(t: { access: string | null; refresh: string | null }) {
  memToken = t
}
export function getMemToken(kind: 'access' | 'refresh'): string | null {
  return memToken[kind]
}

/** 同步读取 access token（api.ts 请求时使用） */
export function syncAccessToken(): string | null {
  return memToken.access
}

/** 持久化令牌对 + 用户 */
export async function setTokens(data: TokenPair & { user?: StoredUser }): Promise<void> {
  memToken = { access: data.access, refresh: data.refresh }
  await Promise.all([
    store.set(ACCESS_KEY, data.access),
    store.set(REFRESH_KEY, data.refresh),
    data.user ? store.set(USER_KEY, JSON.stringify(data.user)) : Promise.resolve(),
  ])
}

export async function setUser(user: StoredUser): Promise<void> {
  await store.set(USER_KEY, JSON.stringify(user))
}

export async function getUser(): Promise<StoredUser | null> {
  const raw = await store.get(USER_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as StoredUser
  } catch {
    return null
  }
}

/** 启动时从持久化恢复令牌到内存，供 api.ts 同步使用 */
export async function restoreSession() {
  const access = await store.get(ACCESS_KEY)
  const refresh = await store.get(REFRESH_KEY)
  memToken = { access, refresh }
  return { access, refresh }
}

export async function clearTokens(): Promise<void> {
  memToken = { access: null, refresh: null }
  await Promise.all([store.remove(ACCESS_KEY), store.remove(REFRESH_KEY), store.remove(USER_KEY)])
}
const invalidationListeners = new Set<() => void>()
export function onSessionInvalidated(listener: () => void) {
  invalidationListeners.add(listener)
  return () => { invalidationListeners.delete(listener) }
}
export async function invalidateSession() {
  await clearTokens()
  invalidationListeners.forEach(listener => listener())
}
