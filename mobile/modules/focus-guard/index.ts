import { requireOptionalNativeModule } from 'expo'

export type InstalledApp = { pkg: string; label: string; isSystem: boolean }
export type GuardMode = 'none' | 'whitelist' | 'full'

declare const FocusGuardNativeModule: {
  getInstalledApps(): Promise<InstalledApp[]>
  isAccessibilityOn(): boolean
  openAccessibilitySettings(): void
  isDndGranted(): boolean
  openDndSettings(): void
  setDnd(on: boolean): boolean
  isOverlayGranted(): boolean
  openOverlaySettings(): void
  startGuard(mode: GuardMode, whitelist: string[], displayEndMs: number, guardUntilMs: number, dndOnFocus: boolean): void
  stopGuard(): void
}

const native = requireOptionalNativeModule<typeof FocusGuardNativeModule>('FocusGuard')
export const guardAvailable = !!native
const unsupported = () => { throw new Error('应用屏蔽需要 Android 自定义开发构建') }
export default native ?? {
  getInstalledApps: async () => [], isAccessibilityOn: () => false,
  isDndGranted: () => false, isOverlayGranted: () => false,
  openAccessibilitySettings: unsupported, openDndSettings: unsupported, openOverlaySettings: unsupported,
  setDnd: () => false, startGuard: unsupported, stopGuard: () => {},
} as typeof FocusGuardNativeModule
