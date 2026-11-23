import { SyncStatus } from '../../src/components/SyncStatus'
import React, { useCallback, useState } from 'react'
import { View, Text, StyleSheet, ScrollView, Pressable, RefreshControl, TouchableOpacity } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useRouter, useFocusEffect } from 'expo-router'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import Svg, { Line, Circle } from 'react-native-svg'
import { LinearGradient } from 'expo-linear-gradient'
import { useTheme } from '../../src/theme'
import { apiGetSessions, apiGetTasks, type FocusSession, type Task } from '../../src/lib/api'
import { projectInsights, sessionProject } from '../../src/lib/insights'
import BottomSheet from '../../src/components/BottomSheet'
import { sunlightFor } from '../../src/lib/domain'
import { addDays } from '../../src/lib/format'

const MAX_TREES = 12

const SEASONS = [
  { key: 'spring', label: '春' },
  { key: 'summer', label: '夏' },
  { key: 'autumn', label: '秋' },
  { key: 'winter', label: '冬' },
]

/* 画布上树的落点（百分比坐标），按完成树木数依次排布 */
const SLOTS = [
  { top: 16, left: 50 },
  { top: 14, left: 12 },
  { top: 16, left: 84 },
  { top: 32, left: 28 },
  { top: 36, left: 70 },
  { top: 44, left: 16 },
  { top: 46, left: 42 },
  { top: 42, left: 82 },
  { top: 60, left: 30 },
  { top: 58, left: 74 },
  { top: 72, left: 50 },
  { top: 78, left: 22 },
] as const

/* 季节画布底色（前景/背景的近似映射，深浅一致） */
function seasonCanvas(seasonKey: string): { bgTop: string; bgBottom: string; decor: string } {
  switch (seasonKey) {
    case 'summer':
      return { bgTop: '#F9EBC4', bgBottom: '#D9EBD9', decor: '#F2C94C' }
    case 'autumn':
      return { bgTop: '#F7E4C4', bgBottom: '#E3D8C4', decor: '#F2994A' }
    case 'winter':
      return { bgTop: '#E7EEF5', bgBottom: '#D9E8DE', decor: '#5B8DB8' }
    default:
      return { bgTop: '#E9F3EA', bgBottom: '#D9EBD9', decor: '#E8A0BF' }
  }
}

type TreeSize = 'seedling' | 'small' | 'medium' | 'large'

function sizeOf(t: FocusSession): TreeSize {
  const m = t.actualMinutes
  if (m >= 60) return 'large'
  if (m >= 40) return 'medium'
  if (m >= 20) return 'small'
  return 'seedling'
}
const SIZE_CONFIG: Record<TreeSize, { size: number; color: keyof typeof import('../../src/theme').palette | string }> = {
  large: { size: 72, color: '#3D6A4A' },
  medium: { size: 56, color: '#4A7C59' },
  small: { size: 44, color: '#6DAF75' },
  seedling: { size: 40, color: '#8DC393' },
}
const TREE_ICON: Record<TreeSize, keyof typeof MaterialCommunityIcons.glyphMap> = {
  large: 'tree',
  medium: 'pine-tree',
  small: 'tree-outline',
  seedling: 'sprout',
}

/* 深色画布上的树图标用更亮的绿色，保证对比度 */
const DARK_TREE_ICON_COLOR: Record<TreeSize, string> = {
  large: '#A5D0AE',
  medium: '#8DC393',
  small: '#7FB889',
  seedling: '#9BCBA4',
}

/* 树种收藏（静态展示数据，稀有度 1~5 星，按完成树数解锁） */
const SPECIES: {
  id: string
  name: string
  icon: keyof typeof MaterialCommunityIcons.glyphMap
  rarity: number
  reqCount: number
}[] = [
  { id: 's1', name: '晨光树', icon: 'tree', rarity: 5, reqCount: 1 },
  { id: 's2', name: '专注松', icon: 'pine-tree', rarity: 4, reqCount: 3 },
  { id: 's3', name: '坚持竹', icon: 'grass', rarity: 3, reqCount: 5 },
  { id: 's4', name: '星光树', icon: 'tree-outline', rarity: 5, reqCount: 8 },
  { id: 's5', name: '樱花树', icon: 'flower', rarity: 4, reqCount: 10 },
  { id: 's6', name: '古橡树', icon: 'tree', rarity: 5, reqCount: 12 },
]

function daysBetween(a: Date, b: Date): number {
  return Math.round((startOfDay(a) - startOfDay(b)) / 86400000)
}
function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

export default function GardenScreen() {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const c = theme.colors

  const [page, setPage] = useState(0)
  const [error, setError] = useState('')
  const [sessions, setSessions] = useState<FocusSession[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [project, setProject] = useState<string | null>(null)
  const [selectedTree, setSelectedTree] = useState<FocusSession | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [season, setSeason] = useState('spring')
  const [toast, setToast] = useState('')

  const load = useCallback(async () => {
    try {
      const list = await apiGetSessions()
      setSessions(list); setError('')
      try { setTasks(await apiGetTasks()) } catch { /* snapshots still show if tasks are unavailable */ }
    } catch (e) {
      setError('花园加载失败，请检查网络后重试。')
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

  const completed = sessions.filter((s) => s.endReason === 'completed')
  const projects = projectInsights(completed, tasks)
  const projectOf = (s: FocusSession) => sessionProject(s, tasks.find(t => t.id === s.taskId))
  const displayed = project ? completed.filter(s => projectOf(s) === project) : completed
  const pages = Math.max(1, Math.ceil(displayed.length / MAX_TREES))
  const safePage = Math.min(page, pages - 1)
  const treeSessions = displayed.slice(safePage * MAX_TREES, (safePage + 1) * MAX_TREES)
  const treeCount = completed.length

  const totalMinutes = completed.reduce((sum, s) => sum + s.actualMinutes, 0)
  const sunlight = sunlightFor(totalMinutes)

  // 周一为一周起点
  const weekStart = addDays(new Date(), -((new Date().getDay() + 6) % 7))
  const thisWeekCount = completed.filter(
    (s) => daysBetween(new Date(s.endedAt), weekStart) >= 0,
  ).length

  const level = 1 + Math.floor(totalMinutes / 200)

  const canvas = seasonCanvas(season)

  const onPullRefresh = () => {
    setRefreshing(true)
    load()
  }

  const handleTreeClick = (t: FocusSession, idx: number) => {
    setSelectedTree(t)
  }

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      {/* 顶部状态栏留白（替代原 AppHeader） */}
      <View style={{ height: insets.top + 8 }} />

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 120 + insets.bottom }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onPullRefresh} tintColor={c.primary} />
        }
      >
        <SyncStatus />
        {loading && <Text style={{ color: c.mutedForeground, padding: 12 }}>正在加载…</Text>}
        {!!error && <TouchableOpacity onPress={() => void load()}><Text style={{ color: c.error, padding: 12 }}>{error} 点击重试</Text></TouchableOpacity>}
        {projects.length > 0 && <View style={{ marginTop: 10 }}><Text style={{ color: c.foreground, fontSize: 19, fontWeight: '700', marginBottom: 8 }}>我的花园</Text><Text style={{ color: c.mutedForeground, fontSize: 14, marginBottom: 10 }}>每棵树都记录了一次投入</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 8 }}><Pressable accessibilityRole="button" accessibilityState={{ selected: project === null }} onPress={() => { setProject(null); setPage(0) }} style={{ paddingVertical: 10, paddingHorizontal: 14, borderRadius: 20, backgroundColor: project === null ? c.primary : c.muted }}><Text style={{ color: project === null ? c.primaryForeground : c.foreground }}>全部 {completed.length}</Text></Pressable>{projects.map(item => <Pressable key={item.name} accessibilityRole="button" accessibilityState={{ selected: project === item.name }} onPress={() => { setProject(item.name); setPage(0) }} style={{ paddingVertical: 10, paddingHorizontal: 14, borderRadius: 20, backgroundColor: project === item.name ? c.primary : c.muted }}><Text style={{ color: project === item.name ? c.primaryForeground : c.foreground }}>{item.name} {item.sessions}</Text></Pressable>)}</ScrollView>{project && (() => { const item = projects.find(p => p.name === project); return item ? <View style={{ padding: 14, borderRadius: 14, backgroundColor: c.primary50, marginBottom: 8 }}><Text style={{ color: c.primary700, fontSize: 16, fontWeight: '700' }}>{item.name}</Text><Text style={{ color: c.foreground, marginTop: 6 }}>种下 {item.completed} 棵树 · 累计 {item.minutes} 分钟</Text><Text style={{ color: c.mutedForeground, marginTop: 6 }} numberOfLines={2}>{item.tasks.length ? `曾专注：${item.tasks.slice(0, 3).join('、')}` : '完成的专注会在这里留下记录'}</Text></View> : null })()}</View>}
        {/* 顶部：季节切换 + 阳光值 */}
        <View style={styles.topbar}>
          <View style={[styles.seasonSegment, { backgroundColor: c.muted }]}>
            {SEASONS.map((s) => {
              const active = season === s.key
              return (
                <TouchableOpacity
                  key={s.key}
                  style={[
                    styles.seasonItem,
                    active && {
                      backgroundColor: c.card,
                      shadowColor: c.foreground,
                      shadowOpacity: 0.1,
                      shadowRadius: 6,
                      shadowOffset: { width: 0, height: 1 },
                      elevation: 1,
                    },
                  ]}
                  onPress={() => setSeason(s.key)}
                >
                  <Text
                    style={[
                      styles.seasonText,
                      { color: active ? c.primary : c.mutedForeground, fontWeight: active ? '700' : '500' },
                    ]}
                  >
                    {s.label}
                  </Text>
                </TouchableOpacity>
              )
            })}
          </View>
          <View style={styles.sunlight}>
            <MaterialCommunityIcons name="white-balance-sunny" size={16} color={c.sun} />
            <Text style={{ color: c.sun, fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] }}>
              {sunlight}
            </Text>
          </View>
        </View>

        {/* 花园画布（深色模式使用深绿画布，树圈改为半透明亮绿） */}
        <View style={[styles.canvas, { borderColor: c.border }]}>
          <LinearGradient
            colors={
              theme.dark
                ? ['#232923', '#1E241F', '#2C352C']
                : ['#EDF5EF', '#F5F5F2', '#D9EBDB']
            }
            locations={[0, 0.4, 1]}
            style={StyleSheet.absoluteFill}
          />
          <Svg style={StyleSheet.absoluteFill}>
            {/* 网格线 */}
            {Array.from({ length: 6 }).map((_, i) => (
              <Line key={`v${i}`} x1={i * 20} y1={0} x2={i * 20} y2={400} stroke={c.primary}
                strokeWidth={1} opacity={0.08} />
            ))}
            {Array.from({ length: 6 }).map((_, i) => (
              <Line key={`h${i}`} x1={0} y1={i * 20} x2={400} y2={i * 20} stroke={c.primary}
                strokeWidth={1} opacity={0.08} />
            ))}
            {/* 季节飘落装饰点 */}
            {Array.from({ length: 8 }).map((_, i) => (
              <Circle
                key={i}
                cx={10 + i * 12 + (i % 2) * 5}
                cy={6 + ((i * 23) % 70)}
                r={3}
                fill={canvas.decor}
                opacity={0.7}
              />
            ))}
          </Svg>

          {/* 空状态 */}
          {treeCount === 0 && !loading && !error && (
            <View style={styles.empty}>
              <View style={[styles.emptyIllustration, { backgroundColor: c.primary50 }]}>
                <MaterialCommunityIcons name="sprout" size={52} color={c.primary300} />
              </View>
              <Text style={[styles.emptyTitle, { color: c.foreground }]}>还没有树苗</Text>
              <Text style={[styles.emptyDesc, { color: c.mutedForeground }]}>
                完成一次专注，种下第一棵树吧
              </Text>
              <TouchableOpacity
                style={[styles.goFocusBtn, { backgroundColor: c.primary }]}
                onPress={() => router.push('/')}
              >
                <MaterialCommunityIcons name="target" size={18} color={c.primaryForeground} />
                <Text style={{ color: c.primaryForeground, fontSize: 15, fontWeight: '600', marginLeft: 6 }}>
                  去专注
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* 树 */}
          {treeSessions.map((t, idx) => {
            const size = sizeOf(t)
            const cfg = SIZE_CONFIG[size]
            const iconColor = theme.dark ? DARK_TREE_ICON_COLOR[size] : cfg.color
            const isNewest = safePage === 0 && idx === 0
            const slot = { top: 3 + Math.floor(idx / 3) * 24, left: 16.7 + (idx % 3) * 33.3 }
            const iconName = TREE_ICON[size]
            const day = new Date(t.endedAt)
            return (
              <Pressable
                key={`${t.id}-${idx}`}
                onPress={() => handleTreeClick(t, idx)}
                style={({ pressed }) => [
                  styles.treeItem,
                  {
                    top: `${slot.top}%`,
                    left: `${slot.left}%`,
                    transform: [{ translateX: -cfg.size / 2 }],
                    opacity: 1,
                    zIndex: isNewest ? 5 : 1,
                  },
                  pressed && { transform: [{ translateX: -cfg.size / 2 }, { scale: 0.92 }] },
                ]}
              >
                <View
                  style={[
                    styles.treeIconWrap,
                    { width: cfg.size, height: cfg.size },
                    { backgroundColor: theme.dark ? 'rgba(109,175,117,0.16)' : c.primary50 },
                  ]}
                >
                  <MaterialCommunityIcons name={iconName} size={cfg.size * 0.55} color={iconColor} />
                  {isNewest && (
                    <View style={[styles.treeBadge, styles.treeBadgeSun, { backgroundColor: c.sun }]}>
                      <MaterialCommunityIcons name="star" size={12} color={c.sunForeground} />
                    </View>
                  )}
                </View>
                <Text
                  style={[
                    styles.treeLabel,
                    {
                      color: c.foreground,
                      backgroundColor: theme.dark ? 'rgba(0,0,0,0.35)' : 'rgba(250,250,248,0.7)',
                    },
                  ]}
                >
                  {`${day.getMonth() + 1}/${day.getDate()}`}
                </Text>
              </Pressable>
            )
          })}
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 16 }}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="上一块花圃" disabled={safePage === 0} onPress={() => setPage(safePage - 1)} style={{ padding: 12, opacity: safePage === 0 ? 0.4 : 1 }}><Text style={{ color: c.primary }}>上一块</Text></TouchableOpacity>
          <Text style={{ color: c.foreground }}>花圃 {safePage + 1} / {pages}</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="下一块花圃" disabled={safePage === pages - 1} onPress={() => setPage(safePage + 1)} style={{ padding: 12, opacity: safePage === pages - 1 ? 0.4 : 1 }}><Text style={{ color: c.primary }}>下一块</Text></TouchableOpacity>
        </View>
        <Text style={{ color: c.mutedForeground, fontSize: 14, marginBottom: 12 }}>每完成一次专注种下一棵树，每个实际专注分钟获得 1 阳光。</Text>
        {/* 统计概览 */}
        <View style={styles.stats}>
          <View style={[styles.statCard, { backgroundColor: c.card, borderColor: c.border, ...theme.shadow.s1 }]}>
            <Text style={[styles.statVal, { color: c.primary }]}>{treeCount}</Text>
            <Text style={[styles.statLabel, { color: c.mutedForeground }]}>总树数</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: c.card, borderColor: c.border, ...theme.shadow.s1 }]}>
            <Text style={[styles.statVal, { color: c.primary }]}>{thisWeekCount}</Text>
            <Text style={[styles.statLabel, { color: c.mutedForeground }]}>本周新增</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: c.card, borderColor: c.border, ...theme.shadow.s1 }]}>
            <Text style={[styles.statVal, { color: c.primary }]}>Lv.{level}</Text>
            <Text style={[styles.statLabel, { color: c.mutedForeground }]}>等级</Text>
          </View>
        </View>

        {/* 树木收藏 */}
        <View style={styles.collection}>
          <View style={styles.sectionTitle}>
            <MaterialCommunityIcons name="tree" size={20} color={c.primary} />
            <Text style={[styles.sectionTitleText, { color: c.foreground }]}>树木收藏</Text>
          </View>
          <View style={styles.collectionGrid}>
            {SPECIES.map((sp) => {
              const unlocked = treeCount >= sp.reqCount
              return (
                <Pressable
                  key={sp.id}
                  onPress={() =>
                    showToast(unlocked ? `${sp.name} · 已解锁` : `${sp.name} · 再完成 ${sp.reqCount - treeCount} 次专注即可解锁`)
                  }
                  style={({ pressed }) => [
                    styles.collectionCard,
                    { backgroundColor: c.card, borderColor: c.border, ...theme.shadow.s1 },
                    !unlocked && styles.collectionLocked,
                    pressed && { transform: [{ scale: 0.97 }] },
                  ]}
                >
                  <View
                    style={[
                      styles.collectionIcon,
                      { backgroundColor: unlocked ? c.primary50 : c.muted },
                    ]}
                  >
                    <MaterialCommunityIcons
                      name={sp.icon}
                      size={26}
                      color={unlocked ? c.primary600 : c.mutedForeground}
                    />
                  </View>
                  <View style={styles.collectionInfo}>
                    <Text style={[styles.collectionName, { color: c.foreground }]} numberOfLines={1}>
                      {sp.name}
                    </Text>
                    <View style={styles.collectionRarity}>
                      {Array.from({ length: 5 }).map((_, i) => (
                        <MaterialCommunityIcons
                          key={i}
                          name="star"
                          size={12}
                          color={i < sp.rarity ? c.sun : c.neutral400}
                        />
                      ))}
                    </View>
                    <Text style={[styles.collectionMeta, { color: c.mutedForeground }]}>
                      {unlocked ? '已解锁' : `还需 ${sp.reqCount - treeCount} 次专注`}
                    </Text>
                  </View>
                </Pressable>
              )
            })}
          </View>
        </View>
      </ScrollView>

      <BottomSheet visible={!!selectedTree} onClose={() => setSelectedTree(null)}>{selectedTree && (() => {
        const related = tasks.find(t => t.id === selectedTree.taskId)
        return <View style={{ padding: 8 }}><Text style={{ color: c.primary700, fontSize: 14, fontWeight: '700' }}>🌳 一段专注时光</Text><Text style={{ color: c.foreground, fontSize: 21, fontWeight: '700', marginTop: 10 }}>{selectedTree.taskName || related?.name || '自由专注'}</Text><Text style={{ color: c.mutedForeground, fontSize: 15, marginTop: 8 }}>{projectOf(selectedTree)} · {new Date(selectedTree.endedAt).toLocaleString()}</Text><Text style={{ color: c.foreground, fontSize: 16, marginTop: 16 }}>专注 {selectedTree.actualMinutes} 分钟 · +{sunlightFor(selectedTree.actualMinutes)} 阳光</Text>{!!related?.nextAction && <View style={{ backgroundColor: c.primary50, borderRadius: 12, padding: 14, marginTop: 16 }}><Text style={{ color: c.primary700, fontWeight: '700' }}>这个任务当前的下一步</Text><Text style={{ color: c.foreground, marginTop: 6, fontSize: 15 }}>{related.nextAction}</Text></View>}<Pressable accessibilityRole="button" onPress={() => setSelectedTree(null)} style={{ minHeight: 48, justifyContent: 'center', alignItems: 'center', marginTop: 16, borderRadius: 12, backgroundColor: c.primary }}><Text style={{ color: c.primaryForeground, fontWeight: '700' }}>知道了</Text></Pressable></View>
      })()}</BottomSheet>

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
  topbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 14 },
  seasonSegment: { flexDirection: 'row', flex: 1, borderRadius: 12, padding: 4 },
  seasonItem: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10 },
  seasonText: { fontSize: 14 },
  sunlight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#FDF6DD',
  },

  canvas: {
    width: '100%',
    aspectRatio: 1,
    marginTop: 14,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 48 },
  emptyIllustration: { width: 112, height: 112, borderRadius: 56, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  emptyTitle: { fontSize: 17, fontWeight: '600', lineHeight: 25 },
  emptyDesc: { fontSize: 14, marginTop: 6, textAlign: 'center' },
  goFocusBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 48, borderRadius: 14, paddingHorizontal: 20, marginTop: 20 },

  treeItem: { position: 'absolute', alignItems: 'center' },
  treeIconWrap: { borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  treeBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  treeBadgeSun: { top: -6, right: -6 },
  treeLabel: {
    fontSize: 14,
    fontWeight: '500',
    marginTop: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(250,250,248,0.7)',
  },

  stats: { flexDirection: 'row', gap: 10, marginTop: 16 },
  statCard: { flex: 1, alignItems: 'center', paddingVertical: 16, borderRadius: 16, borderWidth: 1 },
  statVal: { fontSize: 20, fontWeight: '600', letterSpacing: -0.4, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 14, fontWeight: '500', marginTop: 4 },

  collection: { marginTop: 24 },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  sectionTitleText: { fontSize: 18, fontWeight: '600', lineHeight: 27 },
  collectionGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  collectionCard: {
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  collectionLocked: { opacity: 0.55 },
  collectionIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  collectionInfo: { flex: 1, minWidth: 0 },
  collectionName: { fontSize: 14, fontWeight: '600' },
  collectionRarity: { flexDirection: 'row', gap: 1, marginTop: 4 },
  collectionMeta: { fontSize: 14, marginTop: 2 },

  toast: { position: 'absolute', alignSelf: 'center', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 999 },
})
