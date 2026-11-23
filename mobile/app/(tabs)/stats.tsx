import { SyncStatus } from '../../src/components/SyncStatus'
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Pressable, Share } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useFocusEffect, useRouter } from 'expo-router'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import Svg, { Path, Circle, G, Defs, LinearGradient, Stop, Text as SvgText } from 'react-native-svg'
import { useTheme } from '../../src/theme'
import { apiGetSessions, apiGetTasks, type FocusSession, type Task } from '../../src/lib/api'
import { weeklyInsight } from '../../src/lib/insights'
import { EmptyState } from '../../src/components/EmptyState'
import { SPECIES_THRESHOLDS } from '../../src/lib/domain'
import { todayStr, addDays } from '../../src/lib/format'

type Period = 'day' | 'week' | 'month'

const DAY_LABELS = ['一', '二', '三', '四', '五', '六', '日']
const HOUR_LABELS = ['0-3', '3-6', '6-9', '9-12', '12-15', '15-18', '18-21', '21-24']
const PERIODS: { key: Period; label: string }[] = [
  { key: 'day', label: '日' },
  { key: 'week', label: '周' },
  { key: 'month', label: '月' },
]

// 折线图坐标（viewBox 参考 Web 的 335 x 150）
const CHART_W = 335
const CHART_H = 150
const PAD_L = 6
const PAD_R = 6
const PAD_T = 22
const PAD_B = 16

export default function StatsScreen() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const c = theme.colors

  const [period, setPeriod] = useState<Period>('week')
  const [sessions, setSessions] = useState<FocusSession[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [toast, setToast] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(''), 2200)
    return () => clearTimeout(t)
  }, [toast])

  const load = useCallback(async () => {
    try {
      const list = await apiGetSessions()
      setSessions(list); setError('')
      try { setTasks(await apiGetTasks()) } catch { /* historical snapshots remain usable */ }
    } catch (e) {
      setError('统计加载失败，请检查网络后重试。')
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

  const completed = useMemo(() => sessions.filter((s) => s.endReason === 'completed'), [sessions])
  const interrupted = useMemo(
    () => sessions.filter((s) => s.endReason === 'interrupted' || s.endReason === 'skipped'),
    [sessions],
  )
  const totalCount = completed.length

  const now = new Date()
  // 周一为一周起点（与 Web 端 一~日 标签对齐）
  const weekStartKey = todayStr(addDays(now, -((now.getDay() + 6) % 7)))
  const weekEndKey = todayStr(addDays(now, -((now.getDay() + 6) % 7) + 7))
  const withinWeek = useCallback(
    (iso: string) => {
      const k = todayStr(new Date(iso))
      return k >= weekStartKey && k < weekEndKey
    },
    [weekStartKey, weekEndKey],
  )
  const weeklyCount = (reason: string) => sessions.filter(s => withinWeek(s.endedAt) && s.endReason === reason).length
  const weekCount = completed.filter((s) => withinWeek(s.endedAt)).length
  const weekTotal = sessions.filter((s) => withinWeek(s.endedAt)).length
  const weekInterrupted = interrupted.filter((s) => withinWeek(s.endedAt)).length

  // 今日概览
  const todayKey = todayStr()
  const todayCompleted = completed.filter((s) => todayStr(new Date(s.endedAt)) === todayKey)
  const todayInterrupted = interrupted.filter((s) => todayStr(new Date(s.endedAt)) === todayKey)
  const todayMinutes = sessions.filter(s => todayStr(new Date(s.endedAt)) === todayKey).reduce((sum, s) => sum + s.actualMinutes, 0)
  const todaySessions = todayCompleted.length + todayInterrupted.length
  const interruptRate = todaySessions > 0 ? Math.round((todayInterrupted.length / todaySessions) * 100) : 0

  const todayHours = Math.floor(todayMinutes / 60)
  const todayMins = todayMinutes % 60
  const todayText = todayHours > 0 ? `${todayHours}h ${todayMins}m` : `${todayMins}m`

  // 图表数据（随周期切换）
  const bars = useMemo(() => {
    if (period === 'day') {
      const buckets = Array(8).fill(0)
      sessions.filter(s => todayStr(new Date(s.endedAt)) === todayKey).forEach(s => {
        buckets[Math.floor(new Date(s.endedAt).getHours() / 3)] += s.actualMinutes
      })
      return buckets.map((v, i) => ({ label: HOUR_LABELS[i], value: Math.round((v / 60) * 10) / 10, today: false }))
    }
    if (period === 'month') {
      return Array.from({ length: 30 }, (_, i) => {
        const d = addDays(new Date(), -(29 - i))
        const v = sessions.filter((s) => todayStr(new Date(s.endedAt)) === todayStr(d)).reduce((sum, s) => sum + s.actualMinutes, 0)
        return { label: String(d.getDate()), value: v, today: i === 29 }
      })
    }
    // 周：按分钟统计（与 Web 端折线图一致），周一为一周起点
    const monday = addDays(now, -((now.getDay() + 6) % 7))
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(monday, i)
      const v = sessions
        .filter((s) => todayStr(new Date(s.endedAt)) === todayStr(d))
        .reduce((sum, s) => sum + s.actualMinutes, 0)
      return { label: DAY_LABELS[i], value: v, today: todayStr(d) === todayKey }
    })
  }, [period, sessions, todayKey])

  const todayBarIsActive = period === 'week'
  const maxVal = Math.max(1, ...bars.map((b) => b.value))
  const unit = period === 'day' ? 'h' : '分钟'

  // 周/月折线图坐标（参考 Web 的 335 x 150）
  const trendChart = useMemo(() => {
    if (period === 'day') return null
    const data = bars
    const innerW = CHART_W - PAD_L - PAD_R
    const plotH = CHART_H - PAD_T - PAD_B
    const bottom = PAD_T + plotH
    const maxV = Math.max(1, ...data.map((d) => d.value))
    const stepX = innerW / (data.length - 1)
    const pts = data.map((d, i) => {
      const x = PAD_L + i * stepX
      const y = d.value > 0 ? PAD_T + (1 - d.value / maxV) * plotH : bottom
      return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, value: d.value }
    })
    const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ')
    const areaPath = `${linePath} L${pts[pts.length - 1].x},${bottom} L${pts[0].x},${bottom} Z`
    return { pts, linePath, areaPath, bottom }
  }, [period, bars])

  const trendLabels = useMemo(() => {
    if (period === 'month') {
      return [0, 5, 10, 15, 20, 25, 29].map((i) => ({
        key: i,
        text: i === 29 ? '今日' : `${bars[i].label}日`,
      }))
    }
    if (period === 'week') {
      return bars.map((b, i) => ({ key: i, text: b.label, today: b.today }))
    }
    return []
  }, [period, bars])

  // 专注记录时段分布（8 x 7，按完成会话的「星期 x 时段」分布近似填充）
  const heatmapCounts = useMemo(() => {
    const grid = Array.from({ length: 8 }, () => Array(7).fill(0))
    completed.filter(s => period === 'week' ? withinWeek(s.endedAt) : todayStr(new Date(s.endedAt)) >= todayStr(addDays(new Date(), -29))).forEach((s) => {
      const d = new Date(s.endedAt)
      const col = (d.getDay() + 6) % 7
      const h = d.getHours()
      const row = Math.floor(h / 3)
      grid[row][col] += 1
    })
    return grid
  }, [completed, period, weekStartKey, weekEndKey])

  const heatMax = Math.max(1, ...heatmapCounts.flat())
  const heatmap = heatmapCounts.map(row => row.map(value => value === 0 ? 0 : Math.max(1, Math.round(value / heatMax * 4))))
  const heatLevelColors = [c.muted, c.primary100, c.primary200, c.primary300, c.primary]

  const bestTime = useMemo(() => {
    const sums = heatmapCounts.map((row) => row.reduce((a, b) => a + b, 0))
    const best = sums.indexOf(Math.max(...sums))
    const total = sums.reduce((a, b) => a + b, 0)
    if (total === 0) return '暂无数据'
    return `${HOUR_LABELS[best]} 点（按会话结束时间）`
  }, [heatmapCounts])

  // 森林成长（数据由已完成会话合理映射）
  const forestStats = [
    { value: totalCount, unit: '棵', label: '总树木' },
    { value: weekCount, unit: '棵', label: '本周新增' },
    { value: weekInterrupted, unit: '次', label: '本周未完成' },
    { value: SPECIES_THRESHOLDS.filter(n => totalCount >= n).length, unit: '种', label: '已解锁树种' },
  ]

  const onPullRefresh = () => {
    setRefreshing(true)
    load()
  }

  const insight = weeklyInsight(sessions, tasks, now)
  const exportReport = async () => {
    const weekly = sessions.filter(s => withinWeek(s.endedAt))
    const minutes = weekly.reduce((sum, s) => sum + s.actualMinutes, 0)
    const message = [`渐专注周报 ${weekStartKey} 至 ${todayStr(addDays(new Date(weekStartKey + 'T00:00:00'), 6))}`,
      `实际专注：${minutes} 分钟`, `共开始 ${insight.sessions} 次 · 完成 ${insight.completed} · 中断 ${insight.interrupted} · 跳过 ${insight.skipped}`,
      ...insight.projects.map(p => `${p.name}：${p.sessions} 次、${p.minutes} 分钟${p.tasks.length ? `（${p.tasks.join('、')}）` : ''}`),
      ...(insight.continuation ? [`下一步 · ${insight.continuation.taskName}：${insight.continuation.nextAction}`] : []),
      ...weekly.map(s => `${new Date(s.startedAt).toLocaleString()} | ${s.taskName || tasks.find(t => t.id === s.taskId)?.name || '自由专注'} | ${s.actualMinutes} 分钟 | ${s.endReason === 'completed' ? '完成' : s.endReason === 'skipped' ? '跳过' : '中断'}`)].join('\n')
    try { await Share.share({ title: '渐专注周报', message }) }
    catch { setToast('分享失败，请重试') }
  }

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      {/* 顶部状态栏留白（替代原 AppHeader） */}
      <View style={{ height: insets.top + 8 }} />

      {/* 周期切换 */}
      <View style={[styles.segment, { backgroundColor: c.muted }]}>
        {PERIODS.map((p) => {
          const active = period === p.key
          return (
            <TouchableOpacity
              key={p.key}
              style={[styles.segmentItem, active && { backgroundColor: c.card, ...theme.shadow.s1 }]}
              onPress={() => setPeriod(p.key)}
            >
              <Text
                style={[
                  styles.segmentText,
                  { color: active ? c.primary : c.mutedForeground, fontWeight: active ? '700' : '500' },
                ]}
              >
                {p.label}
              </Text>
            </TouchableOpacity>
          )
        })}
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: 120 + insets.bottom }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onPullRefresh} tintColor={c.primary} />}
      >
        <SyncStatus />
        {loading && <Text style={{ color: c.mutedForeground, padding: 16 }}>正在加载…</Text>}
        {!!error && <TouchableOpacity accessibilityRole="button" onPress={() => void load()}><Text style={{ color: c.error, padding: 16 }}>{error} 点击重试</Text></TouchableOpacity>}
        {sessions.length === 0 && !loading && !error ? (
          <EmptyState icon="📊" title="暂无数据" description="完成一次专注后，这里会展示你的数据。" />
        ) : (
          <>
            {period === 'week' && <View style={[styles.sectionCard, { backgroundColor: c.primary50, borderColor: c.primary100 }]}>
              <View style={styles.sectionTitleRow}><MaterialCommunityIcons name="leaf" size={20} color={c.primary700} /><Text style={[styles.sectionTitle, { color: c.foreground }]}>这一周，你留下的足迹</Text></View>
              <Text style={{ color: c.foreground, fontSize: 16, lineHeight: 25 }}>开始了 {insight.sessions} 次专注，累计 {insight.minutes} 分钟。</Text>
              <Text style={{ color: c.mutedForeground, fontSize: 14, lineHeight: 22, marginTop: 5 }}>完成 {insight.completed} 次 · 中断 {insight.interrupted} 次 · 跳过 {insight.skipped} 次</Text>
              {insight.projects.slice(0, 3).map(project => <View key={project.name} style={{ marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: c.card }}><Text style={{ color: c.foreground, fontWeight: '700', fontSize: 15 }}>{project.name} · {project.minutes} 分钟</Text><Text style={{ color: c.mutedForeground, marginTop: 4, lineHeight: 20 }}>{project.sessions} 次专注{project.tasks.length ? ` · ${project.tasks.slice(0, 2).join('、')}` : ''}</Text></View>)}
              {insight.continuation && <View style={{ marginTop: 14 }}><Text style={{ color: c.primary700, fontWeight: '700' }}>下次可以从这里继续</Text><Text style={{ color: c.foreground, marginTop: 5, lineHeight: 22 }}>{insight.continuation.taskName}：{insight.continuation.nextAction}</Text></View>}
              {!insight.sessions && <Text style={{ color: c.mutedForeground, marginTop: 10 }}>这一周还没有记录，开始一小步就好。</Text>}
            </View>}
            {/* 今日概览卡 */}
            <View style={[styles.overviewCard, { backgroundColor: c.card, borderColor: c.border, ...theme.shadow.s1 }]}>
              <Text style={[styles.overviewTime, { color: c.primary }]}>{todayText}</Text>
              <Text style={[styles.overviewLabel, { color: c.mutedForeground }]}>今日专注时长</Text>
              <View style={[styles.overviewDivider, { backgroundColor: c.border }]} />
              <View style={styles.overviewStats}>
                <View style={styles.overviewStat}>
                  <Text style={[styles.overviewStatValue, { color: c.foreground }]}>
                    {todayCompleted.length}/{todaySessions}
                  </Text>
                  <Text style={[styles.overviewStatLabel, { color: c.mutedForeground }]}>完成 / 已记录会话</Text>
                </View>
                <View style={styles.overviewStat}>
                  <Text style={[styles.overviewStatValue, { color: c.foreground }]}>{interruptRate}%</Text>
                  <Text style={[styles.overviewStatLabel, { color: c.mutedForeground }]}>中断率</Text>
                </View>
                <View style={styles.overviewStat}>
                  <Text style={[styles.overviewStatValue, { color: c.foreground }]}>{completed.length}</Text>
                  <Text style={[styles.overviewStatLabel, { color: c.mutedForeground }]}>累计完成次数</Text>
                </View>
              </View>
            </View>

            {/* 每日专注时长：周/日为柱状图，月为折线图 */}
            <View style={[styles.sectionCard, { backgroundColor: c.card, borderColor: c.border, ...theme.shadow.s1 }]}>
              <View style={styles.sectionTitleRow}>
                <MaterialCommunityIcons name="chart-bar" size={20} color={c.primary} />
                <Text style={[styles.sectionTitle, { color: c.foreground }]}>每日专注时长</Text>
              </View>

              {trendChart ? (
                <>
                  <Svg width="100%" height={CHART_H} viewBox={`0 0 ${CHART_W} ${CHART_H}`} preserveAspectRatio="xMidYMid meet">
                    <Defs>
                      <LinearGradient id="trendGradient" x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0%" stopColor={c.primary} stopOpacity={0.4} />
                        <Stop offset="100%" stopColor={c.primary100} stopOpacity={0.05} />
                      </LinearGradient>
                    </Defs>
                    <Path d={trendChart.areaPath} fill="url(#trendGradient)" />
                    <Path
                      d={trendChart.linePath}
                      fill="none"
                      stroke={c.primary}
                      strokeWidth={2.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {trendChart.pts.map((p, i) => (
                      <Circle
                        key={i}
                        cx={p.x}
                        cy={p.y}
                        r={bars[i]?.today ? 4.5 : 3}
                        fill={bars[i]?.today ? c.primary700 : c.primary}
                      />
                    ))}
                    {/* 周：点上方标注分钟数（与 Web 一致） */}
                    {period === 'week' &&
                      trendChart.pts.map((p, i) => (
                        <SvgText
                          key={`v${i}`}
                          x={p.x}
                          y={Math.max(11, p.y - 9)}
                          fontSize={10}
                          fontWeight="600"
                          fill={c.primary700}
                          textAnchor="middle"
                        >
                          {p.value}
                        </SvgText>
                      ))}
                  </Svg>
                  <View style={styles.monthLabels}>
                    {trendLabels.map((l) => (
                      <Text
                        key={l.key}
                        style={[
                          styles.monthLabel,
                          { color: 'today' in l && l.today ? c.primary : c.mutedForeground, fontWeight: 'today' in l && l.today ? '700' : '400' },
                        ]}
                      >
                        {l.text}
                      </Text>
                    ))}
                  </View>
                </>
              ) : (
                <>
                  <View style={styles.chart}>
                    {bars.map((b, i) => {
                      const showLabel = period === 'month' ? i % 5 === 0 || b.today : true
                      return (
                        <View key={i} style={styles.barCol}>
                          <Text style={[styles.barValue, { color: c.primary700 }]} numberOfLines={1}>
                            {b.value}
                          </Text>
                          <View style={[styles.barTrack, { backgroundColor: c.muted }]}>
                            <View
                              style={[
                                styles.bar,
                                b.today && todayBarIsActive
                                  ? { backgroundColor: c.primary, ...theme.shadow.s1 }
                                  : { backgroundColor: c.primary300 },
                                { height: `${Math.max(4, (b.value / maxVal) * 100)}%` },
                              ]}
                            />
                          </View>
                          {showLabel ? (
                            <Text
                              style={[styles.barLabel, { color: b.today && todayBarIsActive ? c.primary : c.mutedForeground }]}
                              numberOfLines={1}
                            >
                              {b.label}
                            </Text>
                          ) : (
                            <View style={styles.barLabelSpacer} />
                          )}
                        </View>
                      )
                    })}
                  </View>
                  <View style={styles.chartFoot}>
                    <Text style={{ color: c.mutedForeground, fontSize: 14 }}>单位：{unit}</Text>
                    <Text style={{ color: c.primary, fontSize: 14, fontWeight: '700' }}>今日</Text>
                  </View>
                </>
              )}
            </View>

            {period === 'week' && <View style={[styles.sectionCard, { backgroundColor: c.card, borderColor: c.border }]}>
              <Text style={[styles.sectionTitle, { color: c.foreground }]}>本周结束情况</Text>
              <Text style={{ color: c.mutedForeground, fontSize: 15, marginTop: 12 }}>完成 {weekCount} 次 · 中断 {weeklyCount('interrupted')} 次 · 跳过 {weeklyCount('skipped')} 次</Text>
              <Text style={{ color: c.mutedForeground, fontSize: 14, marginTop: 8 }}>当前未收集中断原因，不对原因作推测。</Text>
            </View>}

            {/* 专注记录时段分布（周 / 月） */}
            {period === 'week' || period === 'month' ? (
              <View style={[styles.sectionCard, { backgroundColor: c.card, borderColor: c.border, ...theme.shadow.s1 }]}>
                <View style={styles.sectionTitleRow}>
                  <MaterialCommunityIcons name="calendar-check" size={20} color={c.primary} />
                  <Text style={[styles.sectionTitle, { color: c.foreground }]}>专注记录时段分布</Text>
                </View>
                <View accessibilityLabel="按会话结束时间统计的完成次数分布">
                  <View style={{ flexDirection: 'row', marginLeft: 48, marginBottom: 6 }}>{DAY_LABELS.map(label => <Text key={label} style={{ flex: 1, textAlign: 'center', color: c.mutedForeground, fontSize: 14 }}>{label}</Text>)}</View>
                  {heatmap.map((row, rowIndex) => <View key={rowIndex} style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginBottom: 4 }}><Text style={{ width: 45, fontSize: 14, color: c.mutedForeground }}>{HOUR_LABELS[rowIndex]}</Text>{row.map((level, columnIndex) => <View key={columnIndex} accessible accessibilityLabel={`${DAY_LABELS[columnIndex]} ${HOUR_LABELS[rowIndex]}点，完成 ${heatmapCounts[rowIndex][columnIndex]} 次`} style={{ flex: 1, height: 28, borderRadius: 4, backgroundColor: heatLevelColors[level] }} />)}</View>)}
                </View>
                <View style={styles.heatmapLegendRow}>
                  <Text style={{ color: c.mutedForeground, fontSize: 14 }}>低</Text>
                  {heatLevelColors.map((color, i) => (
                    <View key={i} style={[styles.heatmapLegendCell, { backgroundColor: color }]} />
                  ))}
                  <Text style={{ color: c.mutedForeground, fontSize: 14 }}>高</Text>
                </View>
                <View style={[styles.heatmapBestTime, { backgroundColor: c.primary50 }]}>
                  <MaterialCommunityIcons name="lightning-bolt" size={14} color={c.primary600} />
                  <Text style={{ color: c.primary600, fontSize: 14, fontWeight: '600' }}>完成记录最多: {bestTime}</Text>
                </View>
              </View>
            ) : null}

            <View style={[styles.sectionCard, { backgroundColor: c.primary50, borderColor: c.border }]}>
              <Text style={{ color: c.primary700, fontSize: 16 }}>专注小提示</Text>
              <Text style={{ color: c.primary700, fontSize: 15, marginTop: 8 }}>{completed.length < 7 ? '继续积累记录，观察适合自己的节奏。可以从短时间专注开始。' : '时段分布反映你何时记录较多，不代表该时段效率更高。根据自己的精力安排任务。'}</Text>
              <TouchableOpacity accessibilityRole="button" onPress={() => router.push('/profile')} style={{ paddingVertical: 14 }}><Text style={{ color: c.primary700, fontSize: 15 }}>前往我的，调整专注计划 →</Text></TouchableOpacity>
            </View>

            {/* 森林成长卡 */}
            <Pressable
              style={({ pressed }) => [
                styles.sectionCard,
                { backgroundColor: c.card, borderColor: c.border, ...theme.shadow.s1, opacity: pressed ? 0.85 : 1 },
              ]}
              onPress={() => router.push('/garden')}
            >
              <View style={styles.sectionTitleRow}>
                <MaterialCommunityIcons name="tree" size={20} color={c.primary} />
                <Text style={[styles.sectionTitle, { color: c.foreground }]}>森林成长</Text>
              </View>
              <View style={styles.forestStats}>
                {forestStats.map((f) => (
                  <View key={f.label} style={[styles.forestStat, { backgroundColor: c.background }]}>
                    <Text style={[styles.forestStatValue, { color: c.primary }]}>{f.value}</Text>
                    <Text style={{ fontSize: 14, color: c.mutedForeground, marginTop: 3, fontWeight: '500' }}>{f.unit}</Text>
                    <Text style={{ fontSize: 14, color: c.mutedForeground, marginTop: 4, fontWeight: '500' }}>{f.label}</Text>
                  </View>
                ))}
              </View>
              <View style={styles.forestLink}>
                <Text style={{ color: c.primary, fontSize: 15, fontWeight: '600' }}>进入花园</Text>
                <MaterialCommunityIcons name="arrow-right" size={18} color={c.primary} />
              </View>
            </Pressable>

            {/* 导出周报 */}
            <View style={styles.exportSection}>
              <TouchableOpacity
                style={[styles.exportBtn, { borderWidth: 1.5, borderColor: c.primary }]}
                activeOpacity={0.8}
                onPress={() => void exportReport()}
              >
                <MaterialCommunityIcons name="download" size={16} color={c.primary} />
                <Text style={{ color: c.primary, fontSize: 14, fontWeight: '600' }}>分享周报</Text>
              </TouchableOpacity>
            </View>
          </>
        )}
      </ScrollView>

      {/* Toast */}
      {toast ? (
        <View style={[styles.toast, { backgroundColor: c.foreground, bottom: insets.bottom + 96 }]}>
          <Text style={{ color: c.card, fontSize: 14, fontWeight: '500' }}>{toast}</Text>
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  segment: { flexDirection: 'row', marginHorizontal: 20, marginTop: 12, borderRadius: 12, padding: 4 },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10 },
  segmentText: { fontSize: 14 },

  overviewCard: {
    marginHorizontal: 20,
    marginTop: 16,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
  },
  overviewTime: { fontSize: 32, fontWeight: '600', letterSpacing: -0.8, fontVariant: ['tabular-nums'], lineHeight: 42 },
  overviewLabel: { fontSize: 14, marginTop: 6, fontWeight: '500' },
  overviewDivider: { height: 1, marginVertical: 16 },
  overviewStats: { flexDirection: 'row' },
  overviewStat: { flex: 1, alignItems: 'center', gap: 2 },
  overviewStatValue: { fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.5 },
  overviewStatChange: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  overviewStatLabel: { fontSize: 14, marginTop: 2, fontWeight: '500', textAlign: 'center' },

  sectionCard: {
    marginHorizontal: 20,
    marginTop: 20,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
  },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 },
  sectionTitle: { fontSize: 17, fontWeight: '600', lineHeight: 25 },

  chart: { flexDirection: 'row', alignItems: 'flex-end', height: 170 },
  barCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%', paddingHorizontal: 2 },
  barValue: { fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'], marginBottom: 4 },
  barTrack: { width: 16, height: 130, borderRadius: 6, justifyContent: 'flex-end', overflow: 'hidden' },
  bar: { width: '100%', borderTopLeftRadius: 6, borderTopRightRadius: 6 },
  barLabel: { fontSize: 14, marginTop: 8, fontWeight: '500' },
  barLabelSpacer: { marginTop: 8, height: 11 },
  chartFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },

  monthLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  monthLabel: { fontSize: 14, fontWeight: '500' },

  donutWrap: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  donutChartBox: { width: 140, height: 140, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  donutCenter: { position: 'absolute', alignItems: 'center' },
  donutCenterValue: { fontSize: 14.5, fontWeight: '700', lineHeight: 20 },
  donutCenterLabel: { fontSize: 14, marginTop: 2 },
  donutLegend: { flex: 1, gap: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },

  heatmapContainer: { flexDirection: 'row', gap: 8 },
  heatmapRowLabels: { flexDirection: 'column', gap: 4 },
  heatmapRowLabel: { fontSize: 14, fontWeight: '500', height: 30, lineHeight: 30, textAlign: 'left' },
  heatmapGridWrap: { flex: 1 },
  heatmapGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 3 },
  heatmapCell: { width: '13.2%', aspectRatio: 1, borderRadius: 4 },
  heatmapColLabels: { flexDirection: 'row', gap: 3, marginTop: 6 },
  heatmapColLabel: { flex: 1, textAlign: 'center', fontSize: 14, fontWeight: '500' },
  heatmapLegendRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6, marginTop: 10 },
  heatmapLegendCell: { width: 14, height: 14, borderRadius: 3 },
  heatmapBestTime: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },

  suggestionCard: {
    marginHorizontal: 20,
    marginTop: 20,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  suggestionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  suggestionText: { fontSize: 14, lineHeight: 22, fontWeight: '500' },
  suggestionBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 20,
    minHeight: 44,
  },

  forestStats: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  forestStat: { flexGrow: 1, flexBasis: '45%', borderRadius: 12, paddingVertical: 16, alignItems: 'center' },
  forestStatValue: { fontSize: 19.5, fontWeight: '700', fontVariant: ['tabular-nums'] },

  forestLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginTop: 16,
    paddingVertical: 12,
  },

  exportSection: { alignItems: 'center', marginTop: 24 },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 24,
    minWidth: 160,
  },

  toast: {
    position: 'absolute',
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 999,
  },
})
