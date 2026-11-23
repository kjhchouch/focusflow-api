import React, { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import { apiGetPlan, apiUpdatePlan, type FocusSession } from '../lib/api'
import { suggestDuration } from '../lib/insights'
import { useTheme } from '../theme'

export function DurationSuggestionCard({ userId, sessions, duration, onUse }: { userId: string; sessions: FocusSession[]; duration: number; onUse: (value: number) => void }) {
  const c = useTheme().colors
  const [disabled, setDisabled] = useState(true)
  const [dismissed, setDismissed] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const suggestion = suggestDuration(sessions, duration)
  const signature = suggestion?.evidenceIds.join(':') || ''
  useEffect(() => {
    let active = true
    Promise.all([AsyncStorage.getItem(`gf-suggestions-off:${userId}`), AsyncStorage.getItem(`gf-suggestion-dismissed:${userId}`)]).then(([off, hide]) => { if (active) { setDisabled(off === '1'); setDismissed(hide || '') } }).catch(() => {})
    return () => { active = false }
  }, [userId])
  if (disabled || !suggestion || signature === dismissed) return null
  const dismiss = async () => { await AsyncStorage.setItem(`gf-suggestion-dismissed:${userId}`, signature); setDismissed(signature) }
  const disable = async () => { await AsyncStorage.setItem(`gf-suggestions-off:${userId}`, '1'); setDisabled(true) }
  const saveDefault = async () => {
    setBusy(true); setMessage('')
    try {
      const data = await apiGetPlan()
      if (data.offline) throw new Error('OFFLINE')
      await apiUpdatePlan({ plan: { ...data.plan, blockLength: suggestion.minutes } })
      onUse(suggestion.minutes); await dismiss()
    } catch { setMessage('暂时无法更新默认时长，请检查网络，或仅用于本次。') }
    finally { setBusy(false) }
  }
  return <View style={{ width: '100%', maxWidth: 360, marginTop: 20, padding: 16, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' }}>
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><MaterialCommunityIcons name="sprout" color="#B3D7B7" size={21} /><Text style={{ color: 'white', fontSize: 16, fontWeight: '700' }}>试试 {suggestion.minutes} 分钟？</Text></View>
    <Text style={{ color: '#E0EEE2', fontSize: 14, lineHeight: 21, marginTop: 8 }}>{suggestion.reason} 你可以按自己的感受选择。</Text>
    {!!message && <Text accessibilityLiveRegion="polite" style={{ color: '#FFD8CC', marginTop: 8 }}>{message}</Text>}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => { onUse(suggestion.minutes); void dismiss() }} style={{ backgroundColor: '#E2F1E4', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, minHeight: 44, justifyContent: 'center' }}><Text style={{ color: '#234A32', fontWeight: '700' }}>本次试试</Text></Pressable>
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => void saveDefault()} style={{ paddingHorizontal: 12, paddingVertical: 10, minHeight: 44, justifyContent: 'center' }}>{busy ? <ActivityIndicator color="white" /> : <Text style={{ color: 'white' }}>设为默认</Text>}</Pressable>
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => void dismiss()} style={{ paddingHorizontal: 12, paddingVertical: 10, minHeight: 44, justifyContent: 'center' }}><Text style={{ color: 'white' }}>暂不</Text></Pressable>
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => void disable()} style={{ paddingHorizontal: 12, paddingVertical: 10, minHeight: 44, justifyContent: 'center' }}><Text style={{ color: '#D9EBDB' }}>不再提示</Text></Pressable>
    </View>
    <Text style={{ color: '#D9EBDB', fontSize: 12, marginTop: 4 }}>可在“我的”重新开启建议；不会自动修改你的计划。</Text>
  </View>
}
