import AsyncStorage from '@react-native-async-storage/async-storage'
import type { SessionInput } from './api'
import type { FocusClock } from './domain'

export type FocusDraft = FocusClock & {
  id: string
  taskId: string | null
  taskName: string
  projectName?: string | null
  startedAt: string
  categoryId: string | null
  ending?: SessionInput & { id: string }
}

const key = (userId: string) => `gf-focus-draft:${userId}`
export async function readFocusDraft(userId: string): Promise<FocusDraft | null> {
  const raw = await AsyncStorage.getItem(key(userId))
  if (!raw) return null
  try { return JSON.parse(raw) as FocusDraft } catch { return null }
}
export const writeFocusDraft = (userId: string, draft: FocusDraft) => AsyncStorage.setItem(key(userId), JSON.stringify(draft))
export const clearFocusDraft = (userId: string) => AsyncStorage.removeItem(key(userId))
