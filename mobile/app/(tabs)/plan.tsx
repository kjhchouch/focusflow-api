import { SyncStatus } from '../../src/components/SyncStatus'
import React, { useCallback, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Pressable,
  RefreshControl,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useRouter, useFocusEffect } from 'expo-router'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import { useTheme } from '../../src/theme'
import { apiGetTasks, apiGetPlan, apiUpdateTask, type Task } from '../../src/lib/api'
import { EmptyState } from '../../src/components/EmptyState'
import AddTaskSheet from '../../src/components/AddTaskSheet'
import { tasksOnDay, dayKey } from '../../src/lib/domain'
import { todayStr, addDays, weekdayCN, formatTime } from '../../src/lib/format'

type ViewMode = 'day' | 'week'
type TaskVisual = 'done' | 'progress' | 'pending'

const PRIORITY_COLOR: Record<string, string> = { high: '#EB5757', medium: '#F2994A', low: '#5B8DB8' }
const PRIORITY_DEFAULT = '#5B8DB8'
const BLOCK_MIN = 25

function visualOf(t: Task): TaskVisual {
  if (t.status === 'done') return 'done'
  if (t.status === 'doing') return 'progress'
  return 'pending'
}
function blocksOf(t: Task, blockLength: number): number {
  return Math.max(1, Math.ceil((t.estimatedMinutes || blockLength) / blockLength))
}
function tagOf(t: Task): string {
  return t.category || t.project || '任务'
}
function startOfDay(x: Date): number {
  return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
}

/** 按小时把当日任务填入时间轴（连续小时段，无任务的时段显示虚线空槽） */
function buildTimeline(tasksOfDay: Task[]): { time: string; tasks: Task[] }[] {
  const sorted = [...tasksOfDay].sort((a, b) =>
    (a.scheduledStart || '').localeCompare(b.scheduledStart || ''),
  )
  let minH = 8
  let maxH = 20
  for (const t of sorted) {
    if (!t.scheduledStart) continue
    const h = new Date(t.scheduledStart).getHours()
    minH = Math.min(minH, h)
    maxH = Math.max(maxH, h)
  }
  minH = Math.max(0, Math.min(minH, 20))
  maxH = Math.max(minH + 1, Math.max(8, Math.min(maxH, 23)))
  const slots: { time: string; tasks: Task[] }[] = []
  for (let h = minH; h <= maxH; h++) {
    const tasks = sorted.filter((t) => t.scheduledStart && new Date(t.scheduledStart).getHours() === h)
    slots.push({ time: `${String(h).padStart(2, '0')}:00`, tasks })
  }
  return slots
}

export default function PlanScreen() {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const c = theme.colors

  const [blockLength, setBlockLength] = useState(25)
  const [mode, setMode] = useState<ViewMode>('day')
  const [offset, setOffset] = useState(0)
  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [updating, setUpdating] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [toast, setToast] = useState('')

  const load = useCallback(async () => {
    try {
      const list = await apiGetTasks()
      setTasks(list); setError('')
      try { const data = await apiGetPlan(); setBlockLength(data.plan.blockLength) } catch {}
    } catch (e) {
      setError('加载失败，请检查网络后重试。')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useFocusEffect(
    useCallback(() => {
      load()
    }, [load]),
  )

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 2200)
  }

  const deadline = addDays(new Date(), offset)

  const activeTasks = tasks.filter((t) => t.status !== 'done' && t.status !== 'archived')
  // 时间轴与周视图对齐 Web 端：已完成任务也参与排期展示，仅排除归档
  const schedulableTasks = tasks.filter((t) => t.status !== 'archived')

  const dayTasks = (base: Date) => tasksOnDay(schedulableTasks, base)
  const unscheduled = activeTasks.filter(t => !t.scheduledStart)

  const groups: { dateText: string; base: Date; items: Task[] }[] = (() => {
    if (mode === 'day') {
      return [{ dateText: '', base: deadline, items: dayTasks(deadline) }]
    }
    // 周一为一周起点
    const weekStart = addDays(deadline, -((deadline.getDay() + 6) % 7))
    return Array.from({ length: 7 }, (_, i) => {
      const day = addDays(weekStart, i)
      return { dateText: weekdayCN(day), base: day, items: dayTasks(day) }
    })
  })()

  const weekTotals = (() => {
    let done = 0
    let total = 0
    if (mode === 'week') {
      for (const g of groups) {
        total += g.items.length
        done += g.items.filter((t) => visualOf(t) === 'done').length
      }
    }
    return { done, total }
  })()
  const weekRate = weekTotals.total ? Math.round((weekTotals.done / weekTotals.total) * 100) : 0

  const daySummary = groups[0].items
  const dayDoneCount = daySummary.filter((t) => visualOf(t) === 'done').length
  const dayRate = daySummary.length ? Math.round((dayDoneCount / daySummary.length) * 100) : 0

  const dateLabel = `${deadline.getMonth() + 1}月${deadline.getDate()}日`
  const weekLabel = weekdayCN(deadline)

  const changeOffset = (dir: 1 | -1) => {
    if (mode === 'day') setOffset((o) => o + dir)
    else setOffset((o) => o + dir * 7)
  }

  const jumpToWeekDate = (d: Date) => {
    const target = Math.round((startOfDay(d) - startOfDay(new Date())) / 86400000)
    setMode('day')
    setOffset(target)
  }

  const toggleTask = async (t: Task) => {
    if (updating) return
    setUpdating(true)
    try {
      const updated = await apiUpdateTask(t.id, { status: t.status === 'done' ? 'todo' : 'done' })
      setTasks(list => list.map(x => x.id === t.id ? updated : x))
    } catch { showToast('更新失败，原状态已保留，请重试') }
    finally { setUpdating(false) }
  }

  const onPullRefresh = () => {
    setRefreshing(true)
    load()
  }

  const isEmpty = !loading && !error && schedulableTasks.length === 0

  const renderDayTimeline = () => {
    const slots = buildTimeline(daySummary)
    return (
      <View>
        {/* 当日标签 */}
        <View style={styles.summaryRow}>
          <View style={[styles.summaryTag, { backgroundColor: c.primary50 }]}>
            <MaterialCommunityIcons name="clock-outline" size={13} color={c.primary700} />
            <Text style={[styles.summaryTagText, { color: c.primary700 }]}>专注块 {blockLength}分钟/块</Text>
          </View>
          <View style={[styles.summaryTag, styles.summaryTagSuccess, { backgroundColor: c.primary100 }]}>
            <MaterialCommunityIcons name="target" size={13} color={c.primary} />
            <Text style={[styles.summaryTagText, { color: c.primary }]}>完成率 {dayRate}%</Text>
          </View>
        </View>

        {/* 时间轴 */}
        <View>
          {slots.map((slot, si) =>
            slot.tasks.length ? (
              <View key={si} style={styles.slot}>
                <Text style={[styles.timeLabel, { color: c.primary }]}>{slot.time}</Text>
                <View style={styles.slotContent}>
                  {slot.tasks.map((t) => (
                    <TimelineCard key={t.id} blockLength={blockLength} task={t} onToggle={() => toggleTask(t)} />
                  ))}
                </View>
              </View>
            ) : (
              <View key={si} style={styles.slot}>
                <Text style={[styles.timeLabel, { color: c.mutedForeground }]}>{slot.time}</Text>
                <View style={styles.slotEmpty}>
                  <View style={[styles.slotEmptyLine, { backgroundColor: c.border }]} />
                  {slot.time === '12:00' && (
                    <Text style={[styles.slotEmptyLabel, { color: c.mutedForeground }]}>午休</Text>
                  )}
                </View>
              </View>
            ),
          )}
        </View>

        {daySummary.length === 0 && (
          <Text style={{ color: c.mutedForeground, fontSize: 14, marginTop: 8, lineHeight: 20 }}>
            当天暂无排期任务
          </Text>
        )}
      </View>
    )
  }

  const renderWeekGrid = () => (
    <View>
      {groups.map((g) => {
        const total = g.items.length
        const done = g.items.filter((t) => visualOf(t) === 'done').length
        const rate = total ? Math.round((done / total) * 100) : 0
        const isToday = todayStr(g.base) === todayStr()
        return (
          <Pressable
            key={g.base.toISOString()}
            onPress={() => jumpToWeekDate(g.base)}
            style={({ pressed }) => [
              styles.weekCard,
              { backgroundColor: c.card, borderColor: isToday ? c.primary : c.border, ...theme.shadow.s1 },
              pressed && { transform: [{ scale: 0.985 }] },
            ]}
          >
            <View style={styles.weekLeft}>
              <Text style={[styles.weekName, { color: isToday ? c.primary : c.mutedForeground }]}>
                {g.dateText}
              </Text>
              <Text style={[styles.weekNum, { color: isToday ? c.primary : c.foreground }]}>
                {g.base.getDate()}
              </Text>
            </View>
            <View style={styles.weekBody}>
              <Text style={[styles.weekTasks, { color: c.foreground }]}>
                {total ? (
                  <>
                    共 <Text style={{ color: c.primary, fontWeight: '700' }}>{total}</Text> 个任务
                  </>
                ) : (
                  '暂无任务'
                )}
              </Text>
              <View style={styles.weekProgressRow}>
                <View style={[styles.progressTrack, { backgroundColor: c.muted }]}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${rate}%`, backgroundColor: isToday ? c.primary : c.primary300 },
                    ]}
                  />
                </View>
                <Text style={[styles.weekProgressText, { color: c.mutedForeground }]}>
                  {done}/{total}
                </Text>
              </View>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={20} color={c.mutedForeground} />
          </Pressable>
        )
      })}
    </View>
  )

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      {/* 顶部状态栏留白（替代原 AppHeader） */}
      <View style={{ height: insets.top + 8 }} />

      {/* 视图切换 */}
      <View style={[styles.segment, { backgroundColor: c.muted }]}>
        {(['day', 'week'] as ViewMode[]).map((m) => {
          const active = mode === m
          return (
            <TouchableOpacity
              key={m}
              style={[
                styles.segmentItem,
                active && {
                  backgroundColor: c.card,
                  shadowColor: c.foreground,
                  shadowOpacity: 0.1,
                  shadowRadius: 6,
                  shadowOffset: { width: 0, height: 1 },
                  elevation: 1,
                },
              ]}
              onPress={() => {
                setMode(m)
                setOffset(0)
              }}
            >
              <Text
                style={[
                  styles.segmentText,
                  { color: active ? c.primary : c.mutedForeground, fontWeight: active ? '700' : '500' },
                ]}
              >
                {m === 'day' ? '日视图' : '周视图'}
              </Text>
            </TouchableOpacity>
          )
        })}
      </View>

      {/* 日期导航 */}
      <View style={[styles.dateNav, { backgroundColor: c.card, borderColor: c.border, ...theme.shadow.s1 }]}>
        <TouchableOpacity style={[styles.dateBtn, { backgroundColor: c.primary50 }]} onPress={() => changeOffset(-1)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <MaterialCommunityIcons name="chevron-left" size={20} color={c.primary} />
        </TouchableOpacity>
        <View style={styles.dateCurrent}>
          <Text style={[styles.dateCurrentText, { color: c.foreground }]}>
            {mode === 'day' ? `${dateLabel} ${weekLabel}` : `${groups[0].base.getMonth() + 1}/${groups[0].base.getDate()}–${groups[6].base.getMonth() + 1}/${groups[6].base.getDate()} 周计划`}
          </Text>
          <Text style={[styles.dateSub, { color: c.mutedForeground }]}>
            {mode === 'day'
              ? `已完成 ${dayDoneCount}/${daySummary.length} 个任务`
              : `完成率 ${weekRate}% · ${weekTotals.done}/${weekTotals.total}`}
          </Text>
        </View>
        <TouchableOpacity style={[styles.dateBtn, { backgroundColor: c.primary50 }]} onPress={() => changeOffset(1)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <MaterialCommunityIcons name="chevron-right" size={20} color={c.primary} />
        </TouchableOpacity>
      </View>

      {/* 导入计划入口 */}
      <Pressable
        onPress={() => router.push('/import')}
        style={({ pressed }) => [
          styles.importEntry,
          { backgroundColor: c.card, borderColor: c.border, ...theme.shadow.s1 },
          pressed && { backgroundColor: c.muted },
        ]}
      >
        <MaterialCommunityIcons name="tray-arrow-down" size={20} color={c.primary} />
        <Text style={[styles.importText, { color: c.foreground }]}>导入计划</Text>
        <MaterialCommunityIcons name="chevron-right" size={16} color={c.mutedForeground} />
      </Pressable>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 140 + insets.bottom }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onPullRefresh} tintColor={c.primary} />
        }
      >
        <SyncStatus />
        {loading && <Text style={{ color: c.mutedForeground, padding: 12 }}>正在加载…</Text>}
        {!!error && <TouchableOpacity accessibilityRole="button" onPress={() => void load()}><Text style={{ color: c.error, padding: 12 }}>{error} 点击重试</Text></TouchableOpacity>}
        {isEmpty ? (
          <EmptyState icon="🗓️" title="还没有任务" description="点击右下角「+」安排一次专注" />
        ) : (
          <>
            {mode === 'day' ? renderDayTimeline() : renderWeekGrid()}

            <TouchableOpacity accessibilityRole="button" onPress={() => { setEditingTask(null); setAddOpen(true) }} style={[styles.suggestion, { backgroundColor: c.primary50, borderColor: c.border }]}>
              <Text style={{ color: c.primary700, fontSize: 15 }}>按自己的节奏安排任务。点击添加，或从待安排列表选择时间。</Text>
            </TouchableOpacity>
          </>
        )}
        {unscheduled.length > 0 && <View style={{ marginTop: 20 }}><Text style={{ color: c.foreground, fontSize: 18, fontWeight: '600', marginBottom: 12 }}>待安排（{unscheduled.length}）</Text>{unscheduled.map(t => <TouchableOpacity accessibilityRole="button" key={t.id} onPress={() => { setEditingTask(t); setAddOpen(true) }} style={{ backgroundColor: c.card, borderRadius: 12, padding: 16, marginBottom: 8 }}><Text style={{ color: c.foreground, fontSize: 16 }}>{t.name}</Text><Text style={{ color: c.mutedForeground, fontSize: 14, marginTop: 4 }}>{t.estimatedMinutes} 分钟 · 点击安排时间</Text></TouchableOpacity>)}</View>}
        {mode === 'day' && daySummary.length > 0 && <View style={{ marginTop: 20 }}><Text style={{ color: c.foreground, fontSize: 16 }}>调整当日排期</Text>{daySummary.map(t => <TouchableOpacity key={t.id} accessibilityRole="button" onPress={() => { setEditingTask(t); setAddOpen(true) }} style={{ paddingVertical: 12 }}><Text style={{ color: c.primary }}>{t.name} · 编辑时间</Text></TouchableOpacity>)}</View>}
      </ScrollView>

      {/* FAB */}
      <TouchableOpacity
        style={[styles.fab, { backgroundColor: c.primary, bottom: insets.bottom + 24 }]}
        onPress={() => setAddOpen(true)}
        activeOpacity={0.9}
      >
        <MaterialCommunityIcons name="plus" size={26} color={c.primaryForeground} />
      </TouchableOpacity>

      <AddTaskSheet visible={addOpen} task={editingTask} initialDate={dayKey(deadline)} onClose={() => { setAddOpen(false); setEditingTask(null) }} onAdded={load} />

      {toast ? (
        <View style={[styles.toast, { backgroundColor: c.foreground, bottom: insets.bottom + 96 }]}>
          <Text style={{ color: c.card, fontSize: 14, fontWeight: '500' }}>{toast}</Text>
        </View>
      ) : null}
    </View>
  )
}

function TimelineCard({ task, onToggle, blockLength }: { task: Task; onToggle: () => void; blockLength: number }) {
  const theme = useTheme()
  const c = theme.colors
  const vis = visualOf(task)
  const hasTime = !!task.scheduledStart && !!task.scheduledEnd

  return (
    <Pressable
      onPress={onToggle}
      style={({ pressed }) => [
        styles.taskCard,
        {
          backgroundColor: vis === 'done' ? c.muted : c.card,
          borderColor: vis === 'progress' ? c.primary100 : c.border,
          ...theme.shadow.s1,
        },
        pressed && { transform: [{ scale: 0.985 }] },
      ]}
    >
      {/* 完成勾选圆 */}
      <View
        style={[
          styles.taskCheck,
          vis === 'done'
            ? { backgroundColor: theme.colors.success, borderColor: theme.colors.success }
            : { borderColor: vis === 'progress' ? c.primary : c.border },
          vis === 'progress' && { backgroundColor: c.primary50 },
        ]}
      >
        {vis === 'done' ? (
          <MaterialCommunityIcons name="check" size={13} color="#fff" />
        ) : vis === 'progress' ? (
          <View style={[styles.taskCheckDot, { backgroundColor: c.primary }]} />
        ) : null}
      </View>

      <View style={styles.taskBody}>
        <View style={styles.taskTop}>
          {hasTime && (
            <Text style={[styles.taskTime, { color: c.primary }]}>{formatTime(task.scheduledStart!)}</Text>
          )}
          <Text
            style={[
              styles.taskName,
              { color: vis === 'done' ? c.mutedForeground : c.foreground },
              vis === 'done' && { textDecorationLine: 'line-through' },
              vis === 'progress' && { fontWeight: '600' },
            ]}
            numberOfLines={1}
          >
            {task.name}
          </Text>
        </View>
        <View style={styles.taskMeta}>
          <View style={[styles.taskTag, { backgroundColor: c.primary100 }]}>
            <MaterialCommunityIcons name="target" size={11} color={c.primary700} />
            <Text style={[styles.taskTagText, { color: c.primary700 }]}>{tagOf(task)}</Text>
          </View>
          <View style={styles.taskMetaRight}>
            {hasTime && (
              <MaterialCommunityIcons name="clock-outline" size={11} color={c.mutedForeground} />
            )}
            <Text style={[styles.taskBlocks, { color: c.mutedForeground }]}>
              {blocksOf(task, blockLength)} 块 · {task.estimatedMinutes}分钟
            </Text>
          </View>
        </View>
      </View>

      <View
        style={[
          styles.priorityDot,
          { backgroundColor: PRIORITY_COLOR[task.priority] || PRIORITY_DEFAULT },
        ]}
      />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },

  // 视图切换
  segment: { flexDirection: 'row', marginHorizontal: 20, marginTop: 12, borderRadius: 12, padding: 4 },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10 },
  segmentText: { fontSize: 14 },

  // 日期导航
  dateNav: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 20,
    marginTop: 14,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 12,
    borderWidth: 1,
  },
  dateBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateCurrent: { flex: 1, alignItems: 'center' },
  dateCurrentText: { fontSize: 15, fontWeight: '600', letterSpacing: -0.2 },
  dateSub: { fontSize: 14, fontWeight: '500', marginTop: 2 },

  // 导入计划入口
  importEntry: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 20,
    marginTop: 14,
    paddingHorizontal: 16,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
  },
  importText: { flex: 1, fontSize: 14, fontWeight: '500', textAlign: 'left', marginLeft: 10 },

  // 日视图标签
  summaryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 18, marginBottom: 14 },
  summaryTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  summaryTagSuccess: { marginLeft: 0 },
  summaryTagText: { fontSize: 14, fontWeight: '500' },

  // 时间轴
  slot: { flexDirection: 'row', marginBottom: 6 },
  timeLabel: {
    width: 46,
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    paddingTop: 14,
  },
  slotContent: { flex: 1 },
  slotEmpty: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingVertical: 8,
    overflow: 'hidden',
  },
  slotEmptyLine: { flex: 1, height: 1, opacity: 0.5 },
  slotEmptyLabel: { fontSize: 14, marginLeft: 8 },

  // 任务卡
  taskCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginBottom: 8,
    borderWidth: 1,
  },
  taskCheck: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  taskCheckDot: { width: 9, height: 9, borderRadius: 4.5 },
  taskBody: { flex: 1, minWidth: 0 },
  taskTop: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 4 },
  taskTime: { fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  taskName: { flex: 1, fontSize: 16, fontWeight: '500', lineHeight: 24 },
  taskMeta: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  taskTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  taskTagText: { fontSize: 14, fontWeight: '500' },
  taskMetaRight: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  taskBlocks: { fontSize: 14, fontWeight: '500', fontVariant: ['tabular-nums'] },
  priorityDot: { width: 8, height: 8, borderRadius: 4, marginLeft: 12 },

  // 周视图卡片
  weekCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
  },
  weekLeft: { width: 48, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  weekName: { fontSize: 14, fontWeight: '600', lineHeight: 16 },
  weekNum: { fontSize: 18, fontWeight: '700', lineHeight: 26 },
  weekBody: { flex: 1, minWidth: 0, marginHorizontal: 16 },
  weekTasks: { fontSize: 14, fontWeight: '500', marginBottom: 8, lineHeight: 20 },
  weekProgressRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  progressTrack: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3 },
  weekProgressText: { fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },

  // 建议卡
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    padding: 16,
    marginTop: 20,
    borderWidth: 1,
  },
  suggestionIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  suggestionBody: { flex: 1, minWidth: 0, marginRight: 8 },
  suggestionText: { fontSize: 14, fontWeight: '500', lineHeight: 20 },
  suggestionSub: { fontSize: 14, marginTop: 2 },
  suggestionBtn: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999, minHeight: 36, justifyContent: 'center' },

  // FAB
  fab: {
    position: 'absolute',
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },

  // Toast
  toast: { position: 'absolute', alignSelf: 'center', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 999 },
})