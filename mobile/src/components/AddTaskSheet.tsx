import React, { useEffect, useRef, useState } from 'react'
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, ActivityIndicator, Pressable } from 'react-native'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import { dayKey, scheduleInput } from '../lib/domain'
import BottomSheet from './BottomSheet'
import { useTheme } from '../theme'
import { aiBreakdownTask, aiSuggestNextAction, apiCreateTasks, apiUpdateTask, apiGetPlan, type Task, type TaskInput } from '../lib/api'

export type AddItem = { name: string; minutes: number; project?: string }

/**
 * 添加任务弹窗
 * 名称 + 时长 / AI 拆解成专注块 / 勾选采纳 / 提交（直接落库 tasks）
 * @param visible 显隐
 * @param onClose 关闭
 * @param onAdded 添加成功后回调（可选）
 */
export default function AddTaskSheet({
  visible,
  onClose,
  onAdded,
  task,
  initialDate,
}: {
  visible: boolean
  onClose: () => void
  onAdded?: () => void
  task?: Task | null
  initialDate?: string
}) {
  const theme = useTheme()
  const c = theme.colors
  const requestVersion = useRef(0)
  const minutesEdited = useRef(false)
  const [error, setError] = useState('')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('09:00')
  const [priority, setPriority] = useState<'high' | 'medium' | 'low'>('medium')
  const [name, setName] = useState('')
  const [project, setProject] = useState('')
  const [nextAction, setNextAction] = useState('')
  const [criterion, setCriterion] = useState('')
  const [aiContext, setAiContext] = useState('')
  const [aiSuggestion, setAiSuggestion] = useState<{ action: string; criterion: string; minutes: number } | null>(null)
  const [minutes, setMinutes] = useState('25')
  const [subtasks, setSubtasks] = useState<{ name: string; minutes: number; checked: boolean }[]>([])
  const [bdState, setBdState] = useState<'idle' | 'loading' | 'saving'>('idle')

  useEffect(() => {
    let active = true
    requestVersion.current++; minutesEdited.current = false
    if (visible) {
      setName(task?.name || '')
      setProject(task?.project || ''); setNextAction(task?.nextAction || ''); setCriterion(task?.completionCriterion || ''); setAiContext(''); setAiSuggestion(null)
      setMinutes(String(task?.estimatedMinutes || 25))
      setPriority(task?.priority || 'medium')
      setDate(task?.scheduledStart ? dayKey(task.scheduledStart) : initialDate || '')
      setTime(task?.scheduledStart ? new Date(task.scheduledStart).toTimeString().slice(0,5) : '09:00')
      setSubtasks([]); setError(''); setBdState('idle')
      if (!task) void apiGetPlan().then(data => { if (active && !minutesEdited.current) setMinutes(String(data.plan.blockLength)) }).catch(() => {})
    }
    return () => { active = false; requestVersion.current++ }
  }, [visible, task?.id, initialDate])

  const nameChanged = (t: string) => {
    requestVersion.current++
    if (bdState === 'loading') setBdState('idle')
    setName(t)
    setAiSuggestion(null)
    if (subtasks.length) setSubtasks([])
  }

  const runBreakdown = async () => {
    const taskName = name.trim()
    const total = Math.max(5, Number(minutes) || 25)
    if (!taskName || bdState !== 'idle') return
    if (!Number.isInteger(Number(minutes)) || Number(minutes) < 1 || Number(minutes) > 480) { setError('时长请输入 1–480 之间的整数'); return }
    setError('')
    setBdState('loading')
    const version = ++requestVersion.current
    try {
      const subs = await aiBreakdownTask(taskName, total)
      if (version !== requestVersion.current) return
      if (!Array.isArray(subs) || !subs.length || subs.some(s => !s.name?.trim() || !Number.isInteger(s.minutes) || s.minutes < 1 || s.minutes > 480)) throw new Error('INVALID_AI_RESULT')
      setSubtasks(subs.map((s) => ({ ...s, checked: true })))
    } catch (e) {
      if (version === requestVersion.current) setError('AI 拆解暂不可用，可以直接添加任务。')
    } finally {
      if (version === requestVersion.current) setBdState('idle')
    }
  }

  const toggle = (i: number) =>
    setSubtasks((list) => list.map((s, idx) => (idx === i ? { ...s, checked: !s.checked } : s)))

  const suggestAction = async () => {
    if (!name.trim() || bdState !== 'idle') return
    const value = Number(minutes)
    if (!Number.isInteger(value) || value < 1 || value > 480) { setError('时长请输入 1–480 之间的整数'); return }
    const version = ++requestVersion.current
    setBdState('loading'); setError(''); setAiSuggestion(null)
    try {
      const suggestion = await aiSuggestNextAction(name.trim(), aiContext.trim(), value)
      if (version === requestVersion.current) setAiSuggestion(suggestion)
    } catch { if (version === requestVersion.current) setError('建议暂不可用，你仍可自己填写下一步。') }
    finally { if (version === requestVersion.current) setBdState('idle') }
  }

  const handleAdd = async () => {
    const trimmed = name.trim()
    if (!trimmed || bdState === 'saving') return
    const numericMinutes = Number(minutes)
    if (!Number.isInteger(numericMinutes) || numericMinutes < 1 || numericMinutes > 480) { setError('时长请输入 1–480 之间的整数'); return }
    let scheduledStart: string | null
    try { scheduledStart = scheduleInput(date, time) } catch (e) { setError((e as Error).message); return }
    if (subtasks.length && !subtasks.some(s => s.checked)) { setError('请至少选择一个子任务'); return }
    const picked = subtasks.filter((s) => s.checked)
    const tasks =
      picked.length > 0
        ? picked.map((s) => ({ name: `${s.name}`, estimatedMinutes: s.minutes, project: trimmed }))
        : [{ name: trimmed, estimatedMinutes: numericMinutes, project: project.trim() || null, nextAction: nextAction.trim() || null, completionCriterion: criterion.trim() || null }]
    let cursor = scheduledStart ? +new Date(scheduledStart) : 0
    const scheduledTasks: TaskInput[] = tasks.map(item => {
      const start = cursor ? new Date(cursor).toISOString() : null
      if (cursor) cursor += item.estimatedMinutes * 60000
      return { ...item, priority, scheduledStart: start, scheduledEnd: cursor ? new Date(cursor).toISOString() : null }
    })
    setError('')
    setBdState('saving')
    try {
      if (task) await apiUpdateTask(task.id, scheduledTasks[0])
      else await apiCreateTasks(scheduledTasks)
      onClose()
      onAdded?.()
    } catch (e) {
      setError('保存失败，请检查网络后重试。输入内容已保留。')
    } finally {
      setBdState('idle')
    }
  }

  const hasChecked = subtasks.some((s) => s.checked)

  return (
    <BottomSheet visible={visible} onClose={() => { if (bdState !== 'saving') onClose() }}>
      <View style={{ paddingHorizontal: 4, paddingBottom: 8 }}>
        <Text style={[styles.title, { color: c.foreground }]}>{task ? '编辑任务' : '添加任务'}</Text>

        <Text style={[styles.fieldLabel, { color: c.foreground }]}>任务名称</Text>
        <View style={[styles.inputWrap, { borderColor: c.border, backgroundColor: c.card }]}>
          <TextInput
            style={[styles.input, { color: c.foreground }]}
            placeholder="例：准备毕业答辩"
            placeholderTextColor={c.mutedForeground}
            editable={bdState !== 'saving'}
            value={name}
            maxLength={50}
            onChangeText={nameChanged}
          />
        </View>

        <Text style={[styles.fieldLabel, { color: c.foreground }]}>所属项目（选填）</Text>
        <TextInput accessibilityLabel="所属项目" value={project} onChangeText={setProject} placeholder="例如：毕业论文" placeholderTextColor={c.mutedForeground} maxLength={100} editable={bdState !== 'saving'} style={[styles.input, { color: c.foreground, backgroundColor: c.muted, borderRadius: 10, marginBottom: 12 }]} />
        <Text style={[styles.fieldLabel, { color: c.foreground }]}>下一小步（选填）</Text>
        <TextInput accessibilityLabel="下一小步" value={nextAction} onChangeText={setNextAction} placeholder="例如：先搜索并收藏 3 篇文献" placeholderTextColor={c.mutedForeground} maxLength={300} multiline editable={bdState !== 'saving'} style={[styles.input, { color: c.foreground, backgroundColor: c.muted, borderRadius: 10, marginBottom: 12 }]} />
        <Text style={[styles.fieldLabel, { color: c.foreground }]}>本次完成标准（选填）</Text>
        <TextInput accessibilityLabel="本次完成标准" value={criterion} onChangeText={setCriterion} placeholder="例如：收藏 3 篇，不必今天读完" placeholderTextColor={c.mutedForeground} maxLength={300} multiline editable={bdState !== 'saving'} style={[styles.input, { color: c.foreground, backgroundColor: c.muted, borderRadius: 10, marginBottom: 12 }]} />
        <Text style={[styles.fieldLabel, { color: c.foreground }]}>AI 帮我开始：目前进行到哪一步？（选填）</Text>
        <TextInput accessibilityLabel="目前进度" value={aiContext} onChangeText={value => { setAiContext(value); setAiSuggestion(null) }} placeholder="例如：已经确定研究主题" placeholderTextColor={c.mutedForeground} maxLength={500} multiline editable={bdState === 'idle'} style={[styles.input, { color: c.foreground, backgroundColor: c.muted, borderRadius: 10, marginBottom: 8 }]} />
        <TouchableOpacity accessibilityRole="button" disabled={!name.trim() || bdState !== 'idle'} onPress={() => void suggestAction()} style={[styles.aiBtn, { backgroundColor: c.primary50, opacity: bdState === 'idle' ? 1 : 0.6 }]}><MaterialCommunityIcons name="creation" size={18} color={c.primary700} /><Text style={{ color: c.primary700, fontWeight: '600' }}> {bdState === 'loading' ? '正在生成…' : '帮我想一个小步骤'}</Text></TouchableOpacity>
        <Text style={{ color: c.mutedForeground, fontSize: 12, lineHeight: 18, marginBottom: 12 }}>生成时会将任务名称和填写的进度发送给配置的 AI 服务。</Text>
        {aiSuggestion && <View style={{ backgroundColor: c.primary50, borderRadius: 12, padding: 14, marginBottom: 12 }}><Text style={{ color: c.foreground, fontSize: 15, fontWeight: '600' }}>建议：{aiSuggestion.action}</Text><Text style={{ color: c.mutedForeground, marginTop: 6 }}>完成标准：{aiSuggestion.criterion} · 约 {aiSuggestion.minutes} 分钟</Text><TouchableOpacity accessibilityRole="button" onPress={() => { setNextAction(aiSuggestion.action); setCriterion(aiSuggestion.criterion); setMinutes(String(aiSuggestion.minutes)); minutesEdited.current = true; setAiSuggestion(null); setSubtasks([]) }} style={{ paddingVertical: 12 }}><Text style={{ color: c.primary700, fontWeight: '700' }}>使用建议并继续编辑</Text></TouchableOpacity></View>}

        <Text style={[styles.fieldLabel, { color: c.foreground }]}>预计时长</Text>
        <View style={[styles.inputWrap, { borderColor: c.border, backgroundColor: c.card, flexDirection: 'row', alignItems: 'center' }]}>
          <TextInput
            style={[styles.input, { color: c.foreground, flex: 1 }]}
            placeholder="25"
            placeholderTextColor={c.mutedForeground}
            keyboardType="number-pad"
            editable={bdState !== 'saving'}
            value={minutes}
            onChangeText={(value) => { minutesEdited.current = true; requestVersion.current++; if (bdState === 'loading') setBdState('idle'); setMinutes(value); setSubtasks([]) }}
          />
          <Text style={{ color: c.mutedForeground, marginRight: 12 }}>分钟</Text>
        </View>

        <Text style={[styles.fieldLabel, { color: c.foreground }]}>安排时间（留空表示待安排）</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
          {[{ label: '今天', date: dayKey() }, { label: '明天', date: dayKey(new Date(Date.now() + 86400000)) }, { label: '待安排', date: '' }].map(item => <TouchableOpacity accessibilityRole="button" key={item.label} onPress={() => setDate(item.date)} style={{ padding: 10, minHeight: 44, backgroundColor: date === item.date ? c.primary100 : c.muted, borderRadius: 8 }}><Text style={{ color: c.foreground }}>{item.label}</Text></TouchableOpacity>)}
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput accessibilityLabel="排期日期，格式年-月-日" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" placeholderTextColor={c.mutedForeground} style={[styles.input, { flex: 2, color: c.foreground, backgroundColor: c.muted, borderRadius: 8 }]} />
          <TextInput accessibilityLabel="排期时间，24小时制" value={time} onChangeText={setTime} placeholder="09:00" placeholderTextColor={c.mutedForeground} style={[styles.input, { flex: 1, color: c.foreground, backgroundColor: c.muted, borderRadius: 8 }]} />
        </View>
        <Text style={[styles.fieldLabel, { color: c.foreground }]}>优先级</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>{(['high','medium','low'] as const).map(value => <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: priority === value }} key={value} onPress={() => setPriority(value)} style={{ flex: 1, padding: 12, borderRadius: 8, backgroundColor: priority === value ? c.primary100 : c.muted }}><Text style={{ color: c.foreground, textAlign: 'center' }}>{value === 'high' ? '高' : value === 'medium' ? '中' : '低'}</Text></TouchableOpacity>)}</View>
        {!!error && <Text accessibilityLiveRegion="polite" style={{ color: c.error, marginBottom: 12, fontSize: 14 }}>{error}</Text>}
        {!task && <TouchableOpacity
          style={[styles.aiBtn, { backgroundColor: c.primary50 }]}
          onPress={runBreakdown}
          disabled={!name.trim() || bdState !== 'idle'}
        >
          {bdState === 'loading' ? (
            <ActivityIndicator color={c.primary} size="small" />
          ) : (
            <MaterialCommunityIcons name="creation" size={15} color={c.primary} />
          )}
          <Text style={[styles.aiBtnText, { color: c.primary }]}>
            {bdState === 'loading' ? ' AI 拆解中…' : ' AI 拆解成专注块'}
          </Text>
        </TouchableOpacity>}

        {subtasks.length > 0 && (
          <ScrollView
            style={[styles.subtasks, { borderColor: c.border, backgroundColor: c.muted }]}
            scrollEnabled
          >
            <Text style={{ color: c.mutedForeground, fontSize: 14, marginBottom: 6 }}>
              ✨ AI 拆解为 {subtasks.length} 个专注块（点击取消不需要的）
            </Text>
            {subtasks.map((s, i) => (
              <Pressable
                key={i}
                style={[styles.subtask, { backgroundColor: c.card }]}
                onPress={() => toggle(i)}
              >
                <View style={[styles.check, s.checked ? { backgroundColor: c.primary } : { borderColor: c.border }]}>
                  {s.checked ? <MaterialCommunityIcons name="check" size={12} color="#fff" /> : null}
                </View>
                <Text style={[styles.subtaskName, { color: c.foreground }]} numberOfLines={1}>
                  {s.name}
                </Text>
                <Text style={{ color: c.mutedForeground, fontSize: 14 }}>{s.minutes}分钟</Text>
              </Pressable>
            ))}
          </ScrollView>
        )}

        <View style={styles.actions}>
          <TouchableOpacity style={[styles.cancelBtn, { borderColor: c.primary }]} disabled={bdState === 'saving'} onPress={onClose}>
            <Text style={{ color: c.primary, fontWeight: '500' }}>取消</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.submitBtn, { backgroundColor: c.primary, opacity: name.trim() ? 1 : 0.5 }]}
            onPress={handleAdd}
            disabled={!name.trim() || bdState !== 'idle'}
          >
            {bdState === 'saving' ? (
              <ActivityIndicator color={c.primaryForeground} size="small" />
            ) : (
              <Text style={{ color: c.primaryForeground, fontWeight: '600' }}>
                {task ? '保存修改' : hasChecked ? `添加 ${subtasks.filter((s) => s.checked).length} 个子任务` : '添加'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  title: { fontSize: 14.5, fontWeight: '700', marginBottom: 16, letterSpacing: -0.3 },
  fieldLabel: { fontSize: 14, fontWeight: '500', marginBottom: 6, marginTop: 6 },
  inputWrap: { borderWidth: 1.5, borderRadius: 12, marginBottom: 12 },
  input: { paddingHorizontal: 14, minHeight: 48, fontSize: 15 },
  aiBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderRadius: 12, paddingVertical: 12, marginBottom: 12 },
  aiBtnText: { fontWeight: '500', marginLeft: 4 },
  subtasks: { maxHeight: 220, borderRadius: 12, padding: 10, marginBottom: 16, borderWidth: 1 },
  subtask: { flexDirection: 'row', alignItems: 'center', borderRadius: 10, padding: 10, marginBottom: 6 },
  check: { width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  subtaskName: { flex: 1, fontSize: 14, fontWeight: '500', marginRight: 8 },
  actions: { flexDirection: 'row', gap: 12, marginTop: 4 },
  cancelBtn: { flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  submitBtn: { flex: 1, minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
})
