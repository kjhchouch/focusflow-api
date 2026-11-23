import React, { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import BottomSheet from './BottomSheet'
import { aiSuggestNextAction, saveContinuation, syncContinuations, type Task } from '../lib/api'
import { useTheme } from '../theme'

/** A compact action editor that never changes scheduling or marks work complete. */
export function NextActionSheet({ visible, task, duration, onClose, onSaved }: { visible: boolean; task: Task | null; duration: number; onClose: () => void; onSaved: (task: Task) => void }) {
  const c = useTheme().colors
  const [action, setAction] = useState('')
  const [criterion, setCriterion] = useState('')
  const [context, setContext] = useState('')
  const [suggestion, setSuggestion] = useState<{ action: string; criterion: string; minutes: number } | null>(null)
  const [busy, setBusy] = useState<'ai' | 'save' | null>(null)
  const [error, setError] = useState('')
  const version = useRef(0)
  useEffect(() => {
    version.current++
    if (visible) { setAction(task?.nextAction || ''); setCriterion(task?.completionCriterion || ''); setContext(''); setSuggestion(null); setError(''); setBusy(null) }
    return () => { version.current++ }
  }, [visible, task?.id])
  const suggest = async () => {
    if (!task || busy) return
    const current = ++version.current; setBusy('ai'); setError(''); setSuggestion(null)
    try { const result = await aiSuggestNextAction(task.name, context, duration); if (version.current === current) setSuggestion(result) }
    catch { if (version.current === current) setError('暂时无法生成建议，你可以自己填写。') }
    finally { if (version.current === current) setBusy(null) }
  }
  const save = async () => {
    if (!task || busy) return
    setBusy('save'); setError('')
    try {
      const saved = await saveContinuation(task.id, action, criterion)
      onSaved({ ...task, nextAction: saved.nextAction || null, completionCriterion: saved.completionCriterion ?? null, nextActionUpdatedAt: saved.updatedAt })
      onClose()
      void syncContinuations().catch(() => {})
    }
    catch { setError('本机保存失败，请重试。内容仍在这里。') }
    finally { setBusy(null) }
  }
  const inputStyle = { color: c.foreground, backgroundColor: c.muted, borderRadius: 12, fontSize: 15, minHeight: 52, padding: 12, textAlignVertical: 'top' as const }
  return <BottomSheet visible={visible} onClose={() => { if (busy !== 'save') onClose() }}>
    <View style={{ paddingHorizontal: 4, paddingBottom: 8 }}>
      <Text style={{ color: c.foreground, fontSize: 20, fontWeight: '700' }}>把下一步变小</Text>
      <Text style={{ color: c.mutedForeground, fontSize: 14, lineHeight: 21, marginTop: 6, marginBottom: 16 }}>{task?.name} · 只需要写下现在能做的一件事。</Text>
      <Text style={{ color: c.foreground, fontWeight: '600', marginBottom: 6 }}>下一小步</Text>
      <TextInput accessibilityLabel="下一小步" value={action} onChangeText={setAction} placeholder="例如：收藏 3 篇相关文献" placeholderTextColor={c.mutedForeground} editable={!busy} maxLength={300} multiline style={inputStyle} />
      <Text style={{ color: c.foreground, fontWeight: '600', marginTop: 14, marginBottom: 6 }}>完成标准（选填）</Text>
      <TextInput accessibilityLabel="完成标准" value={criterion} onChangeText={setCriterion} placeholder="例如：收藏即可，不必现在读完" placeholderTextColor={c.mutedForeground} editable={!busy} maxLength={300} multiline style={inputStyle} />
      <Text style={{ color: c.foreground, fontWeight: '600', marginTop: 14, marginBottom: 6 }}>目前进行到哪里？（选填）</Text>
      <TextInput accessibilityLabel="目前进度" value={context} onChangeText={value => { setContext(value); setSuggestion(null) }} placeholder="告诉 AI 你已经做了什么" placeholderTextColor={c.mutedForeground} editable={!busy} maxLength={500} multiline style={inputStyle} />
      <Pressable accessibilityRole="button" disabled={!!busy} onPress={() => void suggest()} style={{ minHeight: 48, borderRadius: 12, backgroundColor: c.primary50, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', marginTop: 10 }}>
        {busy === 'ai' ? <ActivityIndicator color={c.primary700} /> : <><MaterialCommunityIcons name="creation" size={18} color={c.primary700} /><Text style={{ color: c.primary700, fontWeight: '700' }}> 帮我想一个小步骤</Text></>}
      </Pressable>
      <Text style={{ color: c.mutedForeground, fontSize: 12, lineHeight: 18, marginTop: 5 }}>生成时会将任务名称和你填写的进度发送给配置的 AI 服务。</Text>
      {!!suggestion && <View style={{ backgroundColor: c.primary50, borderRadius: 12, padding: 14, marginTop: 12 }}><Text style={{ color: c.foreground, fontSize: 15, fontWeight: '700' }}>{suggestion.action}</Text><Text style={{ color: c.mutedForeground, marginTop: 6, lineHeight: 21 }}>{suggestion.criterion} · 建议 {suggestion.minutes} 分钟，可在准备页选择</Text><Pressable accessibilityRole="button" onPress={() => { setAction(suggestion.action); setCriterion(suggestion.criterion); setSuggestion(null) }} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: c.primary700, fontWeight: '700' }}>使用步骤与标准</Text></Pressable></View>}
      {!!error && <Text accessibilityLiveRegion="polite" style={{ color: c.error, marginTop: 10 }}>{error}</Text>}
      <Pressable accessibilityRole="button" disabled={!!busy} onPress={() => void save()} style={{ minHeight: 50, backgroundColor: c.primary, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginTop: 16 }}><Text style={{ color: c.primaryForeground, fontSize: 16, fontWeight: '700' }}>{busy === 'save' ? '保存中…' : '保存下一步'}</Text></Pressable>
    </View>
  </BottomSheet>
}
