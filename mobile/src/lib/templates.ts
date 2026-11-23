import AsyncStorage from '@react-native-async-storage/async-storage'
import type { TaskInput } from './api'

export type FocusTemplate = {
  id: string
  emoji: string
  title: string
  desc: string
  builtin?: boolean
  tasks: TaskInput[]
}

const KEY = 'gf-custom-templates'

export async function loadCustomTemplates(): Promise<FocusTemplate[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as FocusTemplate[]) : []
  } catch {
    return []
  }
}

export async function saveCustomTemplates(list: FocusTemplate[]) {
  await AsyncStorage.setItem(KEY, JSON.stringify(list))
}

export function tplUid() {
  return `tpl-${Date.now()}-${Math.floor(Math.random() * 1000)}`
}
