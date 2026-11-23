import { SyncStatus } from '../../src/components/SyncStatus'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Animated,
  Pressable,
  Alert,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useRouter, useFocusEffect } from 'expo-router'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import Svg, { Circle } from 'react-native-svg'
import { useTheme } from '../../src/theme'
import { apiGetTasks, apiUpdateTask, apiDeleteTask, apiGetSessions, apiGetPlan, type FocusSession, type Task } from '../../src/lib/api'
import AddTaskSheet from '../../src/components/AddTaskSheet'
import { dayKey } from '../../src/lib/domain'
import { readFocusDraft, type FocusDraft } from '../../src/lib/focus-draft'
import BottomSheet from '../../src/components/BottomSheet'
import { useAuth } from '../../src/lib/auth'

const WEEK_LABELS = ['日', '一', '二', '三', '四', '五', '六']
const RING_R = 30
const RING_C = 2 * Math.PI * RING_R // ≈188.5

function getGreeting(h: number) {
  if (h < 5) return '夜深了'
  if (h < 11) return '早上好'
  if (h < 13) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
}
const PRIORITY_COLOR: Record<string, string> = { high: '#EB5757', medium: '#F2994A', low: '#5B8DB8' }
const PRIORITY_DEFAULT = '#5B8DB8'

export default function HomeScreen() {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const c = theme.colors
  const { user } = useAuth()

  const [sessions, setSessions] = useState<FocusSession[]>([])
  const [resume, setResume] = useState<FocusDraft | null>(null)
  const [error, setError] = useState('')
  const [blockLength, setBlockLength] = useState(25)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const mutation = useRef(false)
  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [sheetTask, setSheetTask] = useState<Task | null>(null)
  const [toast, setToast] = useState('')

  const pulse = useRef(new Animated.Value(1)).current
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.4, duration: 1000, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 1000, useNativeDriver: true }),
      ]),
    )
    loop.start()
    return () => loop.stop()
  }, [pulse])

  const load = useCallback(async () => {
    try {
      if (user) setResume(await readFocusDraft(user.id))
      const list = await apiGetTasks()
      setTasks(list); setError('')
      setLoading(false)
      await Promise.allSettled([
        apiGetSessions().then(setSessions).catch(() => setError('专注记录加载失败，下拉重试。')),
        apiGetPlan().then(data => setBlockLength(data.plan.blockLength)),
      ])
    } catch (e) {
      setError('任务加载失败，请检查网络后重试。')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [user?.id])

  useFocusEffect(
    useCallback(() => {
      load()
    }, [load]),
  )

  const today = dayKey()
  const visibleTasks = tasks.filter(t => t.status !== 'archived' && (
    t.scheduledStart ? dayKey(t.scheduledStart) === today : t.status !== 'done' || (!!t.completedAt && dayKey(t.completedAt) === today)
  ))
  const activeTasks = visibleTasks.filter(t => t.status !== 'done')
  const doneTasks = visibleTasks.filter(t => t.status === 'done')
  const todaySessions = sessions.filter(s => dayKey(s.endedAt) === today)
  const completedSessions = todaySessions.filter(s => s.endReason === 'completed')
  const totalMinutes = todaySessions.reduce((sum, session) => sum + session.actualMinutes, 0)
  const todayPlannedTasks = visibleTasks.filter(t => t.scheduledStart || (t.completedAt && dayKey(t.completedAt) === today))
  const doneBlocks = todayPlannedTasks.filter(t => t.status === 'done').length
  const totalBlocks = todayPlannedTasks.length
  const allDone = visibleTasks.length > 0 && doneTasks.length === visibleTasks.length
  const isEmpty = visibleTasks.length === 0
  const nextTask = activeTasks.find(t => t.status === 'doing') || activeTasks[0]

  const ringProgress = totalBlocks > 0 ? Math.min(1, doneBlocks / totalBlocks) : 0
  const dashOffset = RING_C * (1 - ringProgress)

  const now = new Date()
  const dateText = `${now.getMonth() + 1}月${now.getDate()}日 周${WEEK_LABELS[now.getDay()]}`
  const name = user?.displayName?.trim() || user?.email?.split('@')[0] || '专注者'
  const greeting = `${getGreeting(now.getHours())}，${name}`

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 2200)
  }

  const toggleTask = async (task: Task) => {
    if (mutation.current) return
    mutation.current = true
    try {
      const updated = await apiUpdateTask(task.id, { status: task.status === 'done' ? 'todo' : 'done' })
      setTasks(list => list.map(t => t.id === task.id ? updated : t))
    } catch { showToast('更新失败，原状态已保留，请重试') }
    finally { mutation.current = false }
  }
  const deleteTask = (task: Task) => {
    Alert.alert('删除任务', `确定删除「${task.name}」？专注记录仍会保留。`, [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: async () => {
        if (mutation.current) return
        mutation.current = true
        try { await apiDeleteTask(task.id); setSheetTask(null); setTasks(list => list.filter(t => t.id !== task.id)); showToast('任务已删除') }
        catch { showToast('删除失败，任务已保留，请重试') }
        finally { mutation.current = false }
      } },
    ])
  }

  const skipTask = async () => {
    if (!nextTask || mutation.current) return
    mutation.current = true
    try {
      const sortOrder = Math.min(100000, Math.max(0, ...tasks.map(t => t.sortOrder)) + 1)
      const updated = await apiUpdateTask(nextTask.id, { sortOrder })
      setTasks(list => [...list.filter(t => t.id !== nextTask.id), updated]); showToast('已移到任务列表末尾')
    } catch { showToast('调整失败，请重试') }
    finally { mutation.current = false }
  }

  const startFocus = (task?: Task) => {
    const t = task || nextTask
    setSheetTask(null)
    if (!t) return
    router.push({ pathname: '/focus/[task]', params: { task: t.id } })
  }

  const onPullRefresh = () => {
    setRefreshing(true)
    load()
  }

  const renderGreeting = () => (
    <View style={styles.greeting}>
      <View style={styles.greetingLeft}>
        <Text style={{ color: c.mutedForeground, fontSize: 14, fontWeight: '500', lineHeight: 20 }}>{dateText}</Text>
        <Text style={[styles.greetingText, { color: c.foreground }]}>{greeting}</Text>
      </View>
      <Pressable
        onPress={() => router.push('/garden')}
        style={({ pressed }) => [
          styles.weatherIcon,
          { backgroundColor: pressed ? c.primary100 : c.primary50 },
        ]}
      >
        <MaterialCommunityIcons name="white-balance-sunny" size={22} color={c.sun} />
      </Pressable>
    </View>
  )

  const renderOverview = () => (
    <Pressable
      onPress={() => router.push('/stats')}
      style={({ pressed }) => [
        styles.overview,
        { backgroundColor: c.card, borderColor: c.border, ...theme.shadow.s1 },
        pressed && { transform: [{ scale: 0.98 }] },
      ]}
    >
      {/* 进度圆环 */}
      <View style={styles.ringWrap}>
        <Svg width={72} height={72}>
          <Circle cx={36} cy={36} r={RING_R} stroke={c.primary100} strokeWidth={6} fill="none" />
          {ringProgress > 0 && (
            <Circle
              cx={36}
              cy={36}
              r={RING_R}
              stroke={allDone ? theme.colors.success : c.primary}
              strokeWidth={6}
              strokeLinecap="round"
              strokeDasharray={RING_C}
              strokeDashoffset={allDone ? 0 : dashOffset}
              fill="none"
              transform="rotate(-90 36 36)"
            />
          )}
        </Svg>
        <View style={styles.ringCenter}>
          <Text style={[styles.overviewNumber, { color: c.foreground }]}>{totalMinutes}</Text>
          <Text style={[styles.overviewUnit, { color: c.mutedForeground }]}>分钟</Text>
        </View>
      </View>
      <View style={styles.overviewInfo}>
        <Text style={{ color: c.mutedForeground, fontSize: 14, fontWeight: '500', marginBottom: 2 }}>今日专注</Text>
        <Text style={{ color: c.foreground, fontSize: 14, fontWeight: '500' }}>
          已完成 <Text style={[styles.overviewBlocks, { color: c.primary }]}>{doneBlocks}</Text>/{totalBlocks} 个今日任务
        </Text>
      </View>
      <View style={[styles.badge, { backgroundColor: allDone ? c.primary50 : c.border }]}>
        <Text style={[styles.badgeText, { color: allDone ? theme.colors.success : c.mutedForeground }]}>
          {allDone ? '达成' : '入门'}
        </Text>
      </View>
    </Pressable>
  )

  const renderNextCard = () => {
    if (!nextTask) return null
    const blocks = Math.max(1, Math.ceil((nextTask.estimatedMinutes || blockLength) / blockLength))
    return (
      <View style={[styles.next, { backgroundColor: c.primary50, borderColor: c.primary100 }]}>
        <View style={[styles.nextStatus, { backgroundColor: c.primary100 }]}>
          <Animated.View style={[styles.nextDot, { backgroundColor: c.primary, opacity: pulse }]} />
          <Text style={{ fontSize: 14, fontWeight: '600', color: c.primary700 }}>下一步任务</Text>
        </View>
        <Text style={[styles.nextTitle, { color: c.foreground }]} numberOfLines={1}>
          {nextTask.name}
        </Text>
        <Text style={[styles.nextSubtitle, { color: c.mutedForeground }]}>
          {nextTask.project || '自定义任务'} · 预计 {blocks} 个专注块
        </Text>
        {!!nextTask.nextAction && <View style={{ marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: c.card }}><Text style={{ color: c.primary700, fontSize: 13, fontWeight: '700' }}>接着这一小步</Text><Text style={{ color: c.foreground, fontSize: 15, lineHeight: 22, marginTop: 5 }}>{nextTask.nextAction}</Text></View>}
        <Pressable
          onPress={() => startFocus(nextTask)}
          style={({ pressed }) => [
            styles.nextBtn,
            { backgroundColor: c.primary },
            pressed && { transform: [{ scale: 0.97 }], backgroundColor: c.primary600 },
          ]}
        >
          <MaterialCommunityIcons name="play" size={20} color={c.primaryForeground} />
          <Text style={{ color: c.primaryForeground, fontSize: 15, fontWeight: '600' }}>开始专注</Text>
        </Pressable>
        <Text style={[styles.nextHint, { color: c.primary600 }]}>
          <MaterialCommunityIcons name="pine-tree" size={14} color={c.primary600} /> 每完成一次专注，将种下一棵树
        </Text>
        <Pressable onPress={skipTask} style={styles.skipBtn} hitSlop={{ top: 8, bottom: 8 }}>
          <Text style={{ color: c.mutedForeground, fontSize: 14 }}>跳过</Text>
        </Pressable>
      </View>
    )
  }

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 120 + insets.bottom, paddingTop: insets.top + 8 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onPullRefresh} tintColor={c.primary} />}
      >
        <SyncStatus />
        {loading && <Text style={{ color: c.mutedForeground, paddingVertical: 16 }}>正在加载…</Text>}
        {!!error && <TouchableOpacity accessibilityRole="button" onPress={() => void load()}><Text accessibilityLiveRegion="polite" style={{ color: c.error, padding: 12 }}>{error} 点击重试</Text></TouchableOpacity>}
        {!!resume && <TouchableOpacity accessibilityRole="button" onPress={() => router.push({ pathname: '/focus/[task]', params: { task: resume.taskId || 'quick' } })} style={{ padding: 16, marginVertical: 12, backgroundColor: c.primary100, borderRadius: 12 }}><Text style={{ color: c.foreground, fontSize: 16 }}>恢复专注：{resume.taskName}</Text></TouchableOpacity>}
        <TouchableOpacity accessibilityRole="button" onPress={() => router.push({ pathname: '/focus/[task]', params: { task: 'quick' } })} style={{ padding: 14, marginVertical: 8, backgroundColor: c.primary50, borderRadius: 12 }}><Text style={{ color: c.primary700, fontSize: 16 }}>开始一次自由专注</Text></TouchableOpacity>
        {/* ================= 空状态 ================= */}
        {isEmpty && !loading && !error && (
          <View>
            {renderGreeting()}
            <View style={styles.emptyWrap}>
              <View style={[styles.emptyIllustration, { backgroundColor: c.primary50 }]}>
                <MaterialCommunityIcons name="tree" size={56} color={c.primary300} />
              </View>
              <Text style={[styles.emptyTitle, { color: c.foreground }]}>今天还没有计划</Text>
              <Text style={[styles.emptyDesc, { color: c.mutedForeground }]}>
                点击添加任务或导入计划，开始今天的专注之旅
              </Text>
              <View style={styles.emptyActions}>
                <TouchableOpacity style={[styles.emptyBtn, { backgroundColor: c.primary }]} onPress={() => setAddOpen(true)}>
                  <Text style={{ color: c.primaryForeground, fontSize: 15, fontWeight: '600' }}>添加任务</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.emptyBtn, { borderWidth: 1.5, borderColor: c.primary }]}
                  onPress={() => router.push('/import')}
                >
                  <Text style={{ color: c.primary, fontSize: 15, fontWeight: '500' }}>导入计划</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        {/* ================= 正常内容 ================= */}
        {!isEmpty && !allDone && (
          <View>
            {renderGreeting()}
            {renderOverview()}
            {renderNextCard()}

            <View style={styles.taskSection}>
              <View style={[styles.taskHeader, { backgroundColor: c.background }]}>
                <Text style={[styles.taskHeaderText, { color: c.foreground }]}>
                  今日与待安排 <Text style={[styles.taskHeaderCount, { color: c.mutedForeground }]}>({doneTasks.length}/{visibleTasks.length})</Text>
                </Text>
              </View>
              <View style={[styles.taskList, { backgroundColor: c.card, borderColor: c.border, ...theme.shadow.s1 }]}>
                {visibleTasks.map((t, idx) => {
                  const done = t.status === 'done'
                  return (
                    <Pressable
                      key={t.id}
                      onPress={() => setSheetTask(t)}
                      style={({ pressed }) => [
                        styles.taskRow,
                        idx > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border } : null,
                        pressed && { backgroundColor: c.primary50 },
                      ]}
                    >
                      <Pressable accessibilityRole="checkbox" accessibilityLabel={`完成任务：${t.name}`} accessibilityState={{ checked: done }} onPress={(event) => { event.stopPropagation(); void toggleTask(t) }} style={styles.taskCheck} hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}>
                        {done ? (
                          <View style={[styles.checkDone, { backgroundColor: theme.colors.success }]}>
                            <MaterialCommunityIcons name="check" size={13} color="#fff" />
                          </View>
                        ) : (
                          <View style={[styles.checkTodo, { borderColor: c.border }]} />
                        )}
                      </Pressable>
                      <View style={styles.taskBody}>
                        <Text style={[styles.taskName, { color: done ? c.mutedForeground : c.foreground }, done && { textDecorationLine: 'line-through' }]} numberOfLines={1}>
                          {t.name}
                        </Text>
                        <Text style={{ color: c.mutedForeground, fontSize: 14, fontWeight: '500', marginTop: 2 }}>
                          {t.estimatedMinutes}分钟
                        </Text>
                      </View>
                      <View style={[styles.priorityDot, { backgroundColor: PRIORITY_COLOR[t.priority] || PRIORITY_DEFAULT }]} />
                    </Pressable>
                  )
                })}
              </View>
            </View>

            <View style={styles.bottomActions}>
              <TouchableOpacity style={[styles.bottomBtn, { borderWidth: 1.5, borderColor: c.primary }]} onPress={() => setAddOpen(true)}>
                <MaterialCommunityIcons name="plus" size={18} color={c.primary} />
                <Text style={{ color: c.primary, fontSize: 15, fontWeight: '500', marginLeft: 4 }}>添加任务</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.bottomBtn, { borderWidth: 1.5, borderColor: c.primary }]} onPress={() => router.push('/import')}>
                <MaterialCommunityIcons name="file-import-outline" size={18} color={c.primary} />
                <Text style={{ color: c.primary, fontSize: 15, fontWeight: '500', marginLeft: 4 }}>导入计划</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ================= 全部完成状态 ================= */}
        {allDone && (
          <View>
            {renderGreeting()}
            <View style={styles.achievement}>
              <View style={[styles.achievementIcon, { backgroundColor: c.primary50 }]}>
                <MaterialCommunityIcons name="trophy" size={36} color={theme.colors.success} />
              </View>
              <Text style={[styles.achievementTitle, { color: c.foreground }]}>今日完成！</Text>
              <Text style={{ color: c.mutedForeground, fontSize: 14, fontWeight: '500' }}>太棒了，所有任务都完成了</Text>
            </View>
            {renderOverview()}
            <Pressable
              onPress={() => router.push('/garden')}
              style={({ pressed }) => [
                styles.gardenEntry,
                { backgroundColor: c.card, borderColor: c.border, ...theme.shadow.s1 },
                pressed && { transform: [{ scale: 0.98 }] },
              ]}
            >
              <View style={[styles.gardenEntryIcon, { backgroundColor: c.primary50 }]}>
                <MaterialCommunityIcons name="flower" size={26} color={c.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.gardenEntryTitle, { color: c.foreground }]}>去看看你的花园</Text>
                <Text style={{ color: c.mutedForeground, fontSize: 14, marginTop: 2 }}>
                  今天种下了 {completedSessions.length} 棵树
                </Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={20} color={c.mutedForeground} />
            </Pressable>
          </View>
        )}
      </ScrollView>

      {/* 任务操作 Sheet */}
      <BottomSheet visible={!!sheetTask} onClose={() => setSheetTask(null)}>
        {sheetTask && (
          <View style={{ paddingHorizontal: 4, paddingVertical: 4 }}>
            <Pressable style={({ pressed }) => [styles.sheetItem, pressed && { backgroundColor: c.muted }]} onPress={() => startFocus(sheetTask)}>
              <MaterialCommunityIcons name="play-circle-outline" size={20} color={c.foreground} />
              <Text style={{ fontSize: 15, fontWeight: '500', color: c.foreground }}>开始专注</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={styles.sheetItem} onPress={() => { setEditingTask(sheetTask); setSheetTask(null); setAddOpen(true) }}><MaterialCommunityIcons name="pencil-outline" size={20} color={c.foreground} /><Text style={{ color: c.foreground, fontSize: 16 }}>编辑任务与排期</Text></Pressable>
            <View style={[styles.sheetDivider, { backgroundColor: c.border }]} />
            <Pressable style={({ pressed }) => [styles.sheetItem, pressed && { backgroundColor: c.muted }]} onPress={() => deleteTask(sheetTask)}>
              <MaterialCommunityIcons name="trash-can-outline" size={20} color={c.destructive} />
              <Text style={{ fontSize: 15, fontWeight: '500', color: c.destructive }}>删除任务</Text>
            </Pressable>
          </View>
        )}
      </BottomSheet>

      {/* 添加任务 Sheet */}
      <AddTaskSheet visible={addOpen} task={editingTask} onClose={() => { setAddOpen(false); setEditingTask(null) }} onAdded={load} />

      {/* Toast */}
      {toast ? (
        <View style={[styles.toast, { backgroundColor: c.foreground, bottom: insets.bottom + 32 }]}>
          <Text style={{ color: c.card, fontSize: 14, fontWeight: '500' }}>{toast}</Text>
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },

  // Greeting
  greeting: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', paddingTop: 12, paddingBottom: 16 },
  greetingLeft: { flexDirection: 'column' },
  greetingText: { fontSize: 24, fontWeight: '700', lineHeight: 34, letterSpacing: -0.3, marginTop: 2 },
  weatherIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 2 },

  // Overview
  overview: { flexDirection: 'row', alignItems: 'center', borderRadius: 20, padding: 20, borderWidth: 1, overflow: 'hidden' },
  ringWrap: { width: 72, height: 72, alignItems: 'center', justifyContent: 'center' },
  ringCenter: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  overviewNumber: { fontSize: 18, fontWeight: '700', letterSpacing: -0.4, lineHeight: 28 },
  overviewUnit: { fontSize: 14, fontWeight: '500' },
  overviewInfo: { flex: 1, minWidth: 0, marginLeft: 4 },
  overviewBlocks: { fontWeight: '700' },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start', marginTop: 2 },
  badgeText: { fontSize: 14, fontWeight: '500' },

  // Next task
  next: { borderRadius: 20, padding: 20, borderWidth: 1, marginTop: 18 },
  nextStatus: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', height: 24, paddingHorizontal: 10, borderRadius: 999, marginBottom: 12 },
  nextDot: { width: 6, height: 6, borderRadius: 3, marginRight: 6 },
  nextTitle: { fontSize: 18, fontWeight: '600', letterSpacing: -0.4, marginBottom: 2, lineHeight: 28 },
  nextSubtitle: { fontSize: 14, marginBottom: 16, lineHeight: 20 },
  nextBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, borderRadius: 12, marginTop: 4 },
  nextHint: { textAlign: 'center', fontSize: 14, fontWeight: '500', marginTop: 8 },
  skipBtn: { alignItems: 'center', paddingVertical: 8, marginTop: 2 },

  // Task list
  taskSection: { marginTop: 24 },
  taskHeader: { marginBottom: 12 },
  taskHeaderText: { fontSize: 18, fontWeight: '600', lineHeight: 27 },
  taskHeaderCount: { fontWeight: '400', fontSize: 14 },
  taskList: { borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  taskRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 16, minHeight: 56 },
  taskCheck: { marginRight: 12, padding: 2 },
  checkDone: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  checkTodo: { width: 22, height: 22, borderRadius: 11, borderWidth: 2 },
  taskBody: { flex: 1, minWidth: 0 },
  taskName: { fontSize: 16, fontWeight: '500', lineHeight: 24 },
  priorityDot: { width: 8, height: 8, borderRadius: 4, marginLeft: 8 },

  // Bottom actions
  bottomActions: { flexDirection: 'row', gap: 12, marginTop: 24 },
  bottomBtn: { flex: 1, minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row' },

  // Empty
  emptyWrap: { alignItems: 'center', paddingVertical: 56, paddingHorizontal: 20 },
  emptyIllustration: { width: 100, height: 100, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  emptyTitle: { fontSize: 17, fontWeight: '600', lineHeight: 25 },
  emptyDesc: { fontSize: 14, textAlign: 'center', marginTop: 8, lineHeight: 20 },
  emptyActions: { flexDirection: 'row', gap: 12, marginTop: 20 },
  emptyBtn: { flex: 1, minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },

  // Complete
  achievement: { alignItems: 'center', paddingVertical: 24, gap: 6 },
  achievementIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  achievementTitle: { fontSize: 19.5, fontWeight: '700', letterSpacing: -0.5 },
  gardenEntry: { flexDirection: 'row', alignItems: 'center', borderRadius: 16, padding: 16, borderWidth: 1, marginTop: 16 },
  gardenEntryIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginRight: 16 },
  gardenEntryTitle: { fontSize: 15, fontWeight: '600', letterSpacing: -0.2 },

  // Sheet
  sheetItem: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 12 },
  sheetDivider: { height: 1, marginVertical: 6 },

  // Toast
  toast: { position: 'absolute', alignSelf: 'center', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 999 },
})
