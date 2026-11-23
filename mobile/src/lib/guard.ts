import AsyncStorage from '@react-native-async-storage/async-storage'
import FocusGuard, { type GuardMode, type InstalledApp } from '../../modules/focus-guard'

export type { GuardMode, InstalledApp }

export type WhitelistApp = { pkg: string; label: string }
export type WhitelistGroup = { id: string; name: string; enabled: boolean; apps: WhitelistApp[] }
export type FocusCategory = { id: string; name: string; mode: GuardMode }
export type GuardConfig = {
  categories: FocusCategory[]
  groups: WhitelistGroup[]
  dndOnFocus: boolean
}

const STORAGE_KEY = 'gf-guard-config'

export const MODE_LABEL: Record<GuardMode, string> = {
  none: '不屏蔽',
  whitelist: '白名单',
  full: '深度屏蔽',
}

export const DEFAULT_CONFIG: GuardConfig = {
  categories: [
    { id: 'cat-normal', name: '普通专注', mode: 'none' },
    { id: 'cat-whitelist', name: '白名单专注', mode: 'whitelist' },
    { id: 'cat-deep', name: '深度专注', mode: 'full' },
  ],
  groups: [],
  dndOnFocus: true,
}

export async function loadGuardConfig(): Promise<GuardConfig> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_CONFIG
    const parsed = JSON.parse(raw) as Partial<GuardConfig>
    return {
      categories: parsed.categories?.length ? parsed.categories : DEFAULT_CONFIG.categories,
      groups: parsed.groups ?? [],
      dndOnFocus: parsed.dndOnFocus ?? true,
    }
  } catch {
    return DEFAULT_CONFIG
  }
}

export async function saveGuardConfig(config: GuardConfig) {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(config))
}

/** 生效白名单 = 所有启用分组的并集 */
export function effectiveWhitelist(groups: WhitelistGroup[]): string[] {
  const set = new Set<string>()
  for (const g of groups) {
    if (!g.enabled) continue
    for (const a of g.apps) set.add(a.pkg)
  }
  return [...set]
}

export function uid(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`
}

export const FocusGuardNative = FocusGuard

/** 页面和悬浮窗共用同一个绝对结束时间。 */
export async function startFocusGuard(category: FocusCategory, displayEnd: number, dndOnFocus: boolean, groups: WhitelistGroup[]) {
  try {
    // 普通专注也通过原生服务管理勿扰期限，退出或到期恢复原先模式。
    if (category.mode === 'none' && !dndOnFocus) { FocusGuardNative.stopGuard(); return true }
    FocusGuardNative.startGuard(category.mode, effectiveWhitelist(groups), displayEnd, displayEnd, dndOnFocus)
    return true
  } catch (e) {
    console.warn('[guard] start failed', (e as Error)?.message)
    return false
  }
}

/** 专注结束（进休息/中断/退出）：停屏蔽、恢复通知 */
export async function endFocusGuard() {
  try {
    FocusGuardNative.stopGuard()
  } catch (e) {
    console.warn('[guard] stop failed', (e as Error)?.message)
  }
}
