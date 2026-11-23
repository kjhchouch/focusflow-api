import React, { useCallback, useEffect, useRef, useState } from 'react'
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, AppState, BackHandler, useWindowDimensions } from 'react-native'
import { useLocalSearchParams, useRouter, Stack } from 'expo-router'
import { usePreventRemove } from 'expo-router/react-navigation'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import Svg, { Circle } from 'react-native-svg'
import { LinearGradient } from 'expo-linear-gradient'
import { useTheme } from '../../src/theme'
import { apiGetTasks, apiGetCachedTasks, apiGetSessions, apiGetPlan, apiGetCachedPlan, apiUpdateTask, saveContinuation, syncContinuations, queueSession, syncPendingSessions, pendingSessionCount, pendingContinuationCount, type Task, type FocusSession, type SessionEnd } from '../../src/lib/api'
import { DurationSuggestionCard } from '../../src/components/DurationSuggestionCard'
import { NextActionSheet } from '../../src/components/NextActionSheet'
import { AppDialog, type DialogAction } from '../../src/components/AppDialog'
import { useAuth } from '../../src/lib/auth'
import { mmss } from '../../src/lib/format'
import { actualMinutes, remaining, remainingMillis, sunlightFor, treeStage } from '../../src/lib/domain'
import { readFocusDraft, writeFocusDraft, clearFocusDraft, type FocusDraft } from '../../src/lib/focus-draft'
import { guardAvailable } from '../../modules/focus-guard'
import { FocusGuardNative, loadGuardConfig, startFocusGuard, endFocusGuard, type GuardConfig } from '../../src/lib/guard'

type Stage = 'ready' | 'focus' | 'rest' | 'complete' | 'interrupt'
const REST_SECONDS = 300

export default function FocusScreen() {
  const params = useLocalSearchParams<{ task?: string; id?: string }>()
  const id = params.id || params.task
  const router = useRouter()
  const { user } = useAuth()
  const c = useTheme().colors
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const ringSize = Math.min(270, width - 64)
  const radius = (ringSize - 20) / 2
  const circumference = 2 * Math.PI * radius
  const [stage, setStage] = useState<Stage>('ready')
  const [dialog, setDialog] = useState<'guard' | 'exit' | 'skip' | null>(null)
  const [sessions, setSessions] = useState<FocusSession[]>([])
  const [continuation, setContinuation] = useState('')
  const [noteStatus, setNoteStatus] = useState('')
  const [noteSaving, setNoteSaving] = useState(false)
  const [savedNote, setSavedNote] = useState('')
  const [editAction, setEditAction] = useState(false)
  const [task, setTask] = useState<Task | null>(null)
  const [duration, setDuration] = useState(25)
  const [config, setConfig] = useState<GuardConfig | null>(null)
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [draft, setDraft] = useState<FocusDraft | null>(null)
  const draftRef = useRef<FocusDraft | null>(null)
  const [seconds, setSeconds] = useState(0)
  const [restSeconds, setRestSeconds] = useState(REST_SECONDS)
  const restEnd = useRef(0)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [error, setError] = useState('')
  const [retryAction, setRetryAction] = useState<'load' | 'begin' | 'pause' | 'save' | 'task'>('load')
  const [guardNotice, setGuardNotice] = useState('')
  const [syncState, setSyncState] = useState('')
  const [resultMinutes, setResultMinutes] = useState(0)
  const [resultReason, setResultReason] = useState<SessionEnd>('completed')
  const category = config?.categories.find(x => x.id === categoryId) ?? config?.categories[0]
  const applyDraft = (value: FocusDraft | null) => { draftRef.current = value; setDraft(value) }

  const load = useCallback(async () => {
    if (!user) return
    setLoading(true); setError(''); setRetryAction('load')
    try {
      const cfg = await loadGuardConfig()
      setConfig(cfg); setCategoryId(cfg.categories[0]?.id ?? null)
      const saved = await readFocusDraft(user.id)
      if (saved) {
        if (saved.ending) {
          await queueSession(saved.ending)
          await clearFocusDraft(user.id)
          if (saved.taskId) { try { const t = ((await apiGetCachedTasks()) ?? (await apiGetTasks())).find(x => x.id === saved.taskId); if (t) { setTask(t); setContinuation(t.nextAction || ''); setSavedNote(t.nextAction || '') } } catch {} }
          setResultMinutes(saved.ending.actualMinutes || 0); setResultReason(saved.ending.endReason || 'completed')
          setStage(saved.ending.endReason === 'completed' ? 'complete' : 'interrupt')
          setSyncState('已保存在本机，点击重试同步')
          return
        }
        applyDraft(saved); setDuration(saved.plannedSeconds / 60)
        setCategoryId(saved.categoryId); setSeconds(remaining(saved)); setStage('focus')
        // 已开始的会话可以离线恢复。
        if (saved.taskId) {
          try { const t = ((await apiGetCachedTasks()) ?? (await apiGetTasks())).find(x => x.id === saved.taskId); if (t) { setTask(t); setContinuation(t.nextAction || ''); setSavedNote(t.nextAction || '') } } catch {}
        }
      } else {
        const plan = (await apiGetCachedPlan()) ?? (await apiGetPlan())
        setDuration(plan.plan.blockLength)
        if (id && id !== 'quick') {
          const cached = await apiGetCachedTasks()
          const loaded = cached?.find(x => x.id === id) ?? (await apiGetTasks()).find(x => x.id === id)
          if (!loaded) throw new Error('TASK_NOT_FOUND')
          setTask(loaded); setContinuation(loaded.nextAction || ''); setSavedNote(loaded.nextAction || '')
          setDuration(Math.min(loaded.estimatedMinutes, plan.plan.blockLength))
        }
      }
      void apiGetSessions().then(setSessions).catch(() => {})
    } catch { setError('加载失败，请检查网络后重试。') }
    finally { setLoading(false) }
  }, [id, user?.id])
  useEffect(() => { void load() }, [load])

  const setGuard = (value: FocusDraft) => {
    const cat = config?.categories.find(x => x.id === value.categoryId)
    if (cat && config && value.deadline !== null && remaining(value) > 0) {
      void startFocusGuard(cat, value.deadline, config.dndOnFocus, config.groups).then(ok => setGuardNotice(ok ? '' : '屏蔽启动失败，普通专注计时仍在继续。'))
    }
  }
  useEffect(() => {
    if (stage === 'focus' && draft && config) setGuard(draft)
    else void endFocusGuard()
    return () => { void endFocusGuard() }
  }, [stage, draft?.deadline, config])

  const finish = async (reason: SessionEnd) => {
    const current = draftRef.current
    if (!current || !user || busyRef.current) return
    busyRef.current = true; setBusy(true); setError(''); setRetryAction('save')
    const now = Date.now()
    const minutes = current.ending?.actualMinutes ?? actualMinutes(current, now)
    const frozen = { ...current, remainingSeconds: remaining(current, now), deadline: null }
    applyDraft(frozen)
    void endFocusGuard()
    try {
      // 先持久化终态；重复提交使用相同 ID，服务端只生成一条记录。
      const ending = current.ending ?? { id: current.id, taskId: current.taskId, taskName: current.taskName, projectName: current.projectName ?? null, startedAt: current.startedAt,
        endedAt: new Date(current.deadline !== null && remaining(current, now) === 0 ? Math.min(now, current.deadline) : now).toISOString(),
        plannedMinutes: current.plannedSeconds / 60, actualMinutes: minutes, endReason: reason }
      await writeFocusDraft(user.id, { ...frozen, ending })
      applyDraft({ ...frozen, ending })
      await queueSession(ending)
      reason = ending.endReason || reason
      await clearFocusDraft(user.id)
      applyDraft(null); setResultMinutes(minutes); setResultReason(reason)
      setSyncState('已保存在本机，正在同步…')
      if (reason === 'completed') { restEnd.current = Date.now() + REST_SECONDS * 1000; setRestSeconds(REST_SECONDS); setStage('rest') }
      else setStage('interrupt')
      void syncPendingSessions().then(count => setSyncState(count ? '已保存在本机，联网后重试同步' : '已同步'))
        .catch(() => setSyncState('已保存在本机，点击重试同步'))
    } catch { setError('本机保存失败，会话已暂停，请重试保存。') }
    finally { busyRef.current = false; setBusy(false) }
  }
  const finishRef = useRef(finish); finishRef.current = finish
  useEffect(() => {
    if (!syncState || !user) return
    let active = true
    const refreshStatus = async () => {
      try {
        const count = await pendingSessionCount() + await pendingContinuationCount()
        if (active) setSyncState(count ? `已存本机，${count} 条记录等待同步` : '已同步')
      } catch { if (active) setSyncState('本机同步状态读取失败，点击重试') }
    }
    const timer = setInterval(() => void refreshStatus(), 3000)
    return () => { active = false; clearInterval(timer) }
  }, [!!syncState, user?.id])
  useEffect(() => {
    const tick = () => {
      const current = draftRef.current
      if (stage === 'focus' && current) {
        const value = remaining(current); setSeconds(value)
        if (current.deadline !== null && value === 0) void finishRef.current('completed')
      }
      if (stage === 'rest') {
        const value = Math.max(0, Math.ceil((restEnd.current - Date.now()) / 1000))
        setRestSeconds(value); if (!value) setStage('complete')
      }
    }
    let timer: ReturnType<typeof setTimeout>
    const schedule = () => {
      tick()
      const deadline = stage === 'focus' ? draftRef.current?.deadline : stage === 'rest' ? restEnd.current : null
      const delay = deadline ? Math.max(1, ((deadline - Date.now()) % 1000 + 1000) % 1000 || 1000) : 1000
      timer = setTimeout(schedule, delay)
    }
    schedule()
    const sub = AppState.addEventListener('change', state => { if (state === 'active') { clearTimeout(timer); schedule() } })
    return () => { clearTimeout(timer); sub.remove() }
  }, [stage])

  const begin = async (ordinary = false) => {
    if (!ordinary && category?.mode !== 'none' && (!guardAvailable || !FocusGuardNative.isAccessibilityOn())) {
      setDialog('guard')
      return
    }
    if (!user || busyRef.current) return
    busyRef.current = true; setBusy(true); setError(''); setRetryAction('begin')
    try {
      const now = Date.now()
      const value: FocusDraft = { id: `focus-${now}-${Math.random().toString(36).slice(2)}`, taskId: task?.id ?? null,
        taskName: task?.name || '自由专注', projectName: task?.project ?? null, startedAt: new Date(now).toISOString(), categoryId: ordinary || !guardAvailable ? null : category?.id ?? null,
        plannedSeconds: duration * 60, remainingSeconds: duration * 60, deadline: now + duration * 60000 }
      await writeFocusDraft(user.id, value)
      applyDraft(value); setSeconds(duration * 60); setStage('focus')
    } catch { setError('无法保存会话，请检查设备存储后重试。') }
    finally { busyRef.current = false; setBusy(false) }
  }
  const pause = async () => {
    const value = draftRef.current
    if (!value || !user || busyRef.current) return
    busyRef.current = true; setBusy(true); setRetryAction('pause')
    const now = Date.now()
    const leftMs = remainingMillis(value, now)
    const left = Math.ceil(leftMs / 1000)
    if (left === 0) { busyRef.current = false; setBusy(false); void finish('completed'); return }
    const next = { ...value, remainingSeconds: left, remainingMs: leftMs, deadline: value.deadline === null ? now + leftMs : null }
    try { await writeFocusDraft(user.id, next); applyDraft(next); setSeconds(left); setError('') }
    catch { setError('暂停状态保存失败，请重试。') }
    finally { busyRef.current = false; setBusy(false) }
  }
  const requestExit = () => setDialog('exit')
  usePreventRemove(stage === 'focus', () => requestExit())
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stage === 'focus') { requestExit(); return true }
      if ((stage === 'complete' || stage === 'interrupt') && task && continuation.trim() !== savedNote.trim()) { void leaveResult(false); return true }
      return false
    })
    return () => sub.remove()
  }, [stage, task, continuation, savedNote, noteSaving])
  const exit = () => { if (stage === 'focus') requestExit(); else router.replace('/(tabs)') }
  const markDone = async () => {
    if (!task || busy) return
    setBusy(true); setRetryAction('task')
    try { const updated = await apiUpdateTask(task.id, { status: 'done' }); setTask(updated); setError('') }
    catch { setError('任务更新失败，请重试。') }
    finally { setBusy(false) }
  }
  const saveNote = async () => {
    if (!task || noteSaving) return false
    setNoteSaving(true); setNoteStatus('')
    try {
      await saveContinuation(task.id, continuation)
      setTask(t => t ? { ...t, nextAction: continuation.trim() || null } : t)
      setSavedNote(continuation.trim()); setNoteStatus('已保存在本机，正在同步')
      void syncContinuations().then(n => setNoteStatus(n ? '已保存在本机，联网后同步' : '已同步')).catch(() => setNoteStatus('已保存在本机，联网后同步'))
      return true
    } catch { setNoteStatus('保存失败，请重试；内容仍在输入框中'); return false }
    finally { setNoteSaving(false) }
  }
  const leaveResult = async (garden: boolean) => {
    if (noteSaving) return
    if (task && continuation.trim() !== savedNote.trim() && !(await saveNote())) return
    if (garden) router.replace('/garden'); else exit()
  }
  const button = (label: string, action: () => void, secondary = false) => (
    <TouchableOpacity accessibilityRole="button" disabled={busy || loading} onPress={action}
      style={[secondary ? styles.secondaryBtn : styles.primaryBtn, { opacity: busy || loading ? 0.5 : 1, width: '100%', maxWidth: 320 }]}>
      <Text style={[styles.primaryBtnText, { fontSize: 16 }]}>{label}</Text>
    </TouchableOpacity>
  )
  const closeDialog = () => setDialog(null)
  const dialogContent: Record<'guard' | 'exit' | 'skip', { title: string; message: string; actions: DialogAction[] }> = {
    guard: { title: '屏蔽暂不可用', message: '开启应用屏蔽后，可以减少专注时的干扰。你也可以先使用普通计时。', actions: [
      { label: '前往设置', variant: 'primary', onPress: () => { closeDialog(); router.push('/guard') } },
      { label: '使用普通计时', variant: 'secondary', onPress: () => { closeDialog(); void begin(true) } },
      { label: '取消', variant: 'cancel', onPress: closeDialog },
    ] },
    exit: { title: '专注还在进行', message: '你可以继续专注，或结束本次并保留已专注的时间。', actions: [
      { label: '继续专注', variant: 'primary', onPress: closeDialog },
      { label: '结束本次', variant: 'secondary', onPress: () => { closeDialog(); void finish('interrupted') } },
    ] },
    skip: { title: '跳过本次专注？', message: '会保留已专注的时间，本次不计为完成。', actions: [
      { label: '继续专注', variant: 'primary', onPress: closeDialog },
      { label: '确认跳过', variant: 'secondary', onPress: () => { closeDialog(); void finish('skipped') } },
    ] },
  }
  const result = stage === 'complete' || stage === 'interrupt'
  return (
    <LinearGradient colors={['#1A3725', '#234A32', '#2F5D3F']} style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="返回首页" style={[styles.backBtn, { top: insets.top + 8 }]} onPress={() => { if (stage === 'complete' || stage === 'interrupt') void leaveResult(false); else exit() }}>
        <MaterialCommunityIcons name="chevron-left" size={24} color="#FFFFFF" />
      </TouchableOpacity>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 24, paddingTop: 72, paddingBottom: 40 }}>
        <Text style={styles.stepTitle}>{draft?.taskName || task?.name || '自由专注'}</Text>
        {loading && <Text style={styles.stepDescBright}>正在加载…</Text>}
        {!!error && <View accessibilityLiveRegion="polite" style={{ marginTop: 16 }}><Text style={{ color: '#FFD8CC', fontSize: 15 }}>{error}</Text>
          {button('重试', () => { if (retryAction === 'load') void load(); else if (retryAction === 'begin') void begin(); else if (retryAction === 'pause') void pause(); else if (retryAction === 'task') void markDone(); else void finish(seconds === 0 ? 'completed' : 'interrupted') }, true)}</View>}
        {stage === 'ready' && !loading && !error && <>
          <Text style={[styles.stepDescBright, { fontSize: 15 }]}>本次专注 {duration} 分钟 · 完成后可单独确认任务完成</Text>
          {task?.nextAction ? <View style={{ width: '100%', maxWidth: 360, padding: 16, marginTop: 18, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.1)' }}><Text style={{ color: '#B3D7B7', fontSize: 14, fontWeight: '700' }}>从这一小步开始</Text><Text style={{ color: 'white', fontSize: 16, lineHeight: 24, marginTop: 6 }}>{task.nextAction}</Text>{!!task.completionCriterion && <Text style={{ color: '#D9EBDB', fontSize: 14, lineHeight: 21, marginTop: 6 }}>完成标准：{task.completionCriterion}</Text>}</View> : task && <Text style={styles.stepDescBright}>可以在首页编辑任务，为它写下容易开始的一小步。</Text>}
          {task && <TouchableOpacity accessibilityRole="button" onPress={() => setEditAction(true)} style={{ minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' }}><Text style={{ color: '#D9EBDB', textDecorationLine: 'underline' }}>{task.nextAction ? '修改下一步' : '设置下一步，让 AI 帮我开始'}</Text></TouchableOpacity>}
          {!!user && <DurationSuggestionCard userId={user.id} sessions={sessions} duration={duration} onUse={setDuration} />}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 20 }}>
            {[...new Set([5, 10, 15, 25, 45, duration])].sort((a,b) => a-b).map(value => <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: duration === value }} key={value} onPress={() => setDuration(value)} style={[styles.catChip, { backgroundColor: duration === value ? '#4A7C59' : 'transparent', borderColor: '#8DC393', minHeight: 44, justifyContent: 'center' }]}><Text style={{ color: 'white', fontSize: 15 }}>{value} 分钟</Text></TouchableOpacity>)}
          </View>
          <View style={styles.catPicker}>{config?.categories.map(cat => <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: cat.id === category?.id }} key={cat.id} onPress={() => setCategoryId(cat.id)} style={[styles.catChip, { backgroundColor: category?.id === cat.id ? '#4A7C59' : 'transparent', borderColor: '#8DC393', minHeight: 44, justifyContent: 'center' }]}><Text style={{ color: 'white', fontSize: 15 }}>{cat.name}</Text></TouchableOpacity>)}</View>
          <Text style={[styles.stepDescBright, { fontSize: 14 }]}>{!guardAvailable ? '当前平台使用普通计时' : config?.dndOnFocus && !FocusGuardNative.isDndGranted() ? '勿扰权限未开启，本次不会静音通知' : '暂停时解除屏蔽，继续时重新启用'}</Text>
          {button('开始专注', () => void begin())}
        </>}
        {stage === 'focus' && <>
          <View style={{ width: ringSize, minHeight: ringSize, marginTop: 28, alignItems: 'center', justifyContent: 'center' }}>
            <Svg accessible={false} width={ringSize} height={ringSize} style={{ position: 'absolute' }}>
              <Circle cx={ringSize / 2} cy={ringSize / 2} r={radius} stroke="rgba(255,255,255,0.15)" strokeWidth={6} fill="none" />
              <Circle cx={ringSize / 2} cy={ringSize / 2} r={radius} stroke="#8DC393" strokeWidth={6} fill="none" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (seconds / (draft?.plannedSeconds || 1))} transform={`rotate(-90 ${ringSize / 2} ${ringSize / 2})`} />
            </Svg>
            <Text accessibilityLabel={`剩余 ${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`} style={styles.timer}>{mmss(seconds)}</Text>
          </View>
          <Text style={[styles.stepDescBright, { fontSize: 15 }]}>{draft?.deadline === null ? '已暂停 · 暂停时间不计入专注' : '专注当下，慢慢生长'}</Text>
          {button(draft?.deadline === null ? '继续专注' : '暂停', () => void pause())}
          {button('结束本次', requestExit, true)}
          {button('跳过本次', () => setDialog('skip'), true)}
        </>}
        {stage === 'rest' && <>
          <Text style={[styles.timer, { marginTop: 32 }]}>{mmss(restSeconds)}</Text>
          <Text style={[styles.stepDescBright, { fontSize: 16 }]}>专注记录已保存，起来走动、喝水或远眺。</Text>
          {button('结束休息，查看成果', () => setStage('complete'))}
        </>}
        {result && <>
          <Text style={{ fontSize: 64, marginTop: 24 }}>{resultReason === 'completed' ? '🌲' : '🌱'}</Text>
          <Text style={[styles.stepTitle, { marginTop: 16 }]}>{resultReason === 'completed' ? `获得一棵${treeStage(resultMinutes)}` : '已保留本次专注时间'}</Text>
          <Text style={[styles.stepDescBright, { fontSize: 16 }]}>实际专注 {resultMinutes} 分钟{resultReason === 'completed' ? ` · +${sunlightFor(resultMinutes)} 阳光` : ' · 本次未完成'}</Text>
          {task && <View style={{ width: '100%', maxWidth: 360, marginTop: 22, borderRadius: 16, padding: 16, backgroundColor: 'rgba(255,255,255,0.1)' }}><Text style={{ color: 'white', fontWeight: '700', fontSize: 16 }}>下次从哪里继续？</Text><Text style={{ color: '#D9EBDB', fontSize: 14, marginTop: 5, marginBottom: 10 }}>记一句就好，下次打开任务时会看到。</Text><TextInput accessibilityLabel="下次从哪里继续" multiline maxLength={300} value={continuation} onChangeText={value => { setContinuation(value); setNoteStatus('') }} placeholder="例如：继续看第二篇论文的方法部分" placeholderTextColor="#AFC9B3" style={{ color: 'white', fontSize: 15, minHeight: 74, textAlignVertical: 'top', padding: 12, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.2)' }} /><TouchableOpacity accessibilityRole="button" disabled={noteSaving} onPress={() => void saveNote()} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: '#B3D7B7', fontSize: 15, fontWeight: '700' }}>{noteSaving ? '保存中…' : '保存续写'}</Text></TouchableOpacity>{!!noteStatus && <Text accessibilityLiveRegion="polite" style={{ color: '#D9EBDB', fontSize: 14 }}>{noteStatus}</Text>}</View>}
          {task && task.status !== 'done' && button('任务也已完成', () => void markDone(), true)}
          {task?.status === 'done' && <Text style={styles.stepDescBright}>任务已完成</Text>}
          {button('进入花园', () => void leaveResult(true))}
          {button('返回首页', () => void leaveResult(false), true)}
        </>}
        {!!guardNotice && <Text style={styles.stepDescBright}>{guardNotice}</Text>}
        {!!syncState && <TouchableOpacity accessibilityRole="button" onPress={() => { setSyncState('正在同步…'); void syncPendingSessions().then(n => setSyncState(n ? '已保存在本机，联网后重试同步' : '已同步')).catch(() => setSyncState('同步失败，点击重试')) }}><Text style={[styles.stepDescBright, { fontSize: 14, marginTop: 20 }]}>{syncState}</Text></TouchableOpacity>}
      </ScrollView>
      {dialog && <AppDialog visible title={dialogContent[dialog].title} message={dialogContent[dialog].message} actions={dialogContent[dialog].actions} onClose={closeDialog} />}
      <NextActionSheet visible={editAction} task={task} duration={duration} onClose={() => setEditAction(false)} onSaved={updated => { setTask(updated); setContinuation(updated.nextAction || ''); setSavedNote(updated.nextAction || '') }} />
    </LinearGradient>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  backBtn: { position: 'absolute', left: 16, zIndex: 10, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.15)' },
  stepTitle: { fontSize: 20, fontWeight: '600', color: '#FFFFFF', textAlign: 'center', lineHeight: 30, letterSpacing: -0.2 },
  stepDescBright: { fontSize: 15, color: '#D9EBDB', textAlign: 'center', marginTop: 16, lineHeight: 24 },
  primaryBtn: { alignItems: 'center', justifyContent: 'center', minHeight: 52, padding: 12, borderRadius: 16, backgroundColor: '#4A7C59', marginTop: 20 },
  secondaryBtn: { alignItems: 'center', justifyContent: 'center', minHeight: 48, padding: 12, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.12)', marginTop: 16 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600', textAlign: 'center' },
  timer: { fontSize: 48, fontWeight: '500', color: '#FFFFFF', fontVariant: ['tabular-nums'], letterSpacing: -1, lineHeight: 68 },
  catPicker: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginTop: 16 },
  catChip: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, alignItems: 'center' },
})
