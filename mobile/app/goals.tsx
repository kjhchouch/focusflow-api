import React, { useCallback, useMemo, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useFocusEffect } from 'expo-router'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import { useTheme } from '../src/theme'
import { apiGetGoals, apiCreateGoal, apiUpdateGoal, apiDeleteGoal, type Goal } from '../src/lib/api'
import { AppHeader } from '../src/components/AppHeader'
import { EmptyState } from '../src/components/EmptyState'
import BottomSheet from '../src/components/BottomSheet'

const STATUS_LABEL: Record<string, string> = {
  active: '进行中',
  achieved: '已达成',
  archived: '已归档',
}

export default function GoalsScreen() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const c = theme.colors

  const [error, setError] = useState('')
  const [goals, setGoals] = useState<Goal[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  // 添加目标弹窗
  const [addOpen, setAddOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [targetBlocks, setTargetBlocks] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    try {
      const list = await apiGetGoals()
      setGoals(list); setError('')
    } catch (e) {
      setError('目标加载失败，点击重试')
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

  const openAdd = () => {
    setTitle('')
    setTargetBlocks('')
    setAddOpen(true)
  }

  const handleCreate = async () => {
    const name = title.trim()
    const target = targetBlocks.trim() === '' ? undefined : Number(targetBlocks)
    if (!name || saving) return
    setSaving(true)
    try {
      await apiCreateGoal({
        title: name,
        targetBlocks: target && target > 0 ? target : null,
      })
      setAddOpen(false)
      load()
    } catch (e) {
      Alert.alert('操作失败', '原数据已保留，请检查网络后重试。')
    } finally {
      setSaving(false)
    }
  }

  const markAchieved = (goal: Goal) => {
    Alert.alert('标记已达成', `确认「${goal.title}」已完成？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '标记',
        style: 'default',
        onPress: async () => {
          try {
            await apiUpdateGoal(goal.id, { status: 'achieved' })
            load()
          } catch (e) {
            Alert.alert('操作失败', '原数据已保留，请检查网络后重试。')
          }
        },
      },
    ])
  }

  const deleteGoal = (goal: Goal) => {
    Alert.alert('删除目标', `删除「${goal.title}」？此操作不可撤销。`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: async () => {
          try {
            await apiDeleteGoal(goal.id)
            setGoals((list) => list.filter((g) => g.id !== goal.id))
          } catch (e) {
            Alert.alert('操作失败', '原数据已保留，请检查网络后重试。')
          }
        },
      },
    ])
  }

  const onRefresh = () => {
    setRefreshing(true)
    load()
  }

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <AppHeader
        title="目标"
        right={
          <TouchableOpacity onPress={openAdd} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <MaterialCommunityIcons name="plus-circle-outline" size={26} color={c.primary} />
          </TouchableOpacity>
        }
      />

      <ScrollView
        contentContainerStyle={{ paddingBottom: 120 + insets.bottom, paddingHorizontal: 20, paddingTop: 8 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.primary} />}
      >
        {!!error && <TouchableOpacity onPress={() => void load()}><Text style={{ color: c.error, padding: 12 }}>{error}</Text></TouchableOpacity>}
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator color={c.primary} />
          </View>
        ) : goals.length === 0 && !error ? (
          <EmptyState icon="🎯" title="还没有目标" description="点右上角 + 创建一个目标，把大目标拆成专注块一步步完成" />
        ) : (
          goals.map((g) => {
            const pct = g.targetBlocks && g.targetBlocks > 0 ? Math.min(100, (g.currentBlocks / g.targetBlocks) * 100) : 0
            const achieved = g.status === 'achieved'
            const archived = g.status === 'archived'
            return (
              <View key={g.id} style={[styles.card, { backgroundColor: c.card, borderColor: c.border, ...theme.shadow.s1, opacity: archived ? 0.6 : 1 }]}>
                <View style={[styles.accent, { backgroundColor: achieved ? c.success : c.primary }]} />
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Text style={[styles.title, { color: c.foreground, textDecorationLine: achieved ? 'line-through' : 'none' }]} numberOfLines={1}>
                        {g.title}
                      </Text>
                      {archived ? <Text style={[styles.badge, { backgroundColor: c.muted, color: c.mutedForeground }]}>{STATUS_LABEL[g.status]}</Text> : null}
                      {achieved ? <Text style={[styles.badge, { backgroundColor: c.primary50, color: c.primary600 }]}>{STATUS_LABEL[g.status]}</Text> : null}
                    </View>
                    <Text style={{ color: c.mutedForeground, fontSize: 14, marginTop: 4 }}>
                      {g.currentBlocks} / {g.targetBlocks ?? '—'} 个专注块
                      {g.targetRate ? `  目标达成率 ${g.targetRate}%` : ''}
                    </Text>
                  </View>
                  <View style={styles.actions}>
                    {!achieved && !archived && (
                      <TouchableOpacity onPress={() => markAchieved(g)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                        <MaterialCommunityIcons name="trophy-outline" size={22} color={c.success} />
                      </TouchableOpacity>
                    )}
                    {!archived && (
                      <TouchableOpacity style={{ marginLeft: 12 }} onPress={() => deleteGoal(g)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                        <MaterialCommunityIcons name="trash-can-outline" size={22} color={c.mutedForeground} />
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                <View style={[styles.track, { backgroundColor: c.muted }]}>
                  <View style={[styles.fill, { width: `${pct}%`, backgroundColor: achieved ? c.success : c.primary }]} />
                </View>

                <Text style={{ color: c.mutedForeground, fontSize: 14, marginTop: 6 }}>已达成 {Math.round(pct)}%</Text>
              </View>
            )
          })
        )}

        {goals.length > 0 && (
          <TouchableOpacity
            style={[styles.addRow, { borderColor: c.primary }]}
            onPress={openAdd}
          >
            <MaterialCommunityIcons name="plus" size={18} color={c.primary} />
            <Text style={{ color: c.primary, fontWeight: '500' }}>添加目标</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      <BottomSheet visible={addOpen} onClose={() => setAddOpen(false)}>
        <View style={{ paddingHorizontal: 4, paddingBottom: 8 }}>
          <Text style={[styles.sheetTitle, { color: c.foreground }]}>添加目标</Text>

          <Text style={[styles.fieldLabel, { color: c.foreground }]}>目标名称</Text>
          <View style={[styles.inputWrap, { borderColor: c.border, backgroundColor: c.card }]}>
            <TextInput
              style={[styles.input, { color: c.foreground }]}
              placeholder="例：完成毕业设计"
              placeholderTextColor={c.mutedForeground}
              value={title}
              maxLength={50}
              onChangeText={setTitle}
            />
          </View>

          <Text style={[styles.fieldLabel, { color: c.foreground }]}>目标专注块数（可选）</Text>
          <View style={[styles.inputWrap, { borderColor: c.border, backgroundColor: c.card, flexDirection: 'row', alignItems: 'center' }]}>
            <TextInput
              style={[styles.input, { color: c.foreground, flex: 1 }]}
              placeholder="如 40"
              placeholderTextColor={c.mutedForeground}
              keyboardType="number-pad"
              value={targetBlocks}
              onChangeText={setTargetBlocks}
            />
            <Text style={{ color: c.mutedForeground, marginRight: 12 }}>块</Text>
          </View>

          <View style={styles.sheetActions}>
            <TouchableOpacity style={[styles.cancelBtn, { borderColor: c.primary }]} onPress={() => setAddOpen(false)}>
              <Text style={{ color: c.primary, fontWeight: '500' }}>取消</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.submitBtn, { backgroundColor: c.primary, opacity: title.trim() ? 1 : 0.5 }]}
              onPress={handleCreate}
              disabled={!title.trim() || saving}
            >
              {saving ? <ActivityIndicator color={c.primaryForeground} size="small" /> : <Text style={{ color: c.primaryForeground, fontWeight: '600' }}>创建</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </BottomSheet>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  centerBox: { paddingTop: 80, alignItems: 'center' },
  card: {
    borderRadius: 16,
    padding: 18,
    paddingLeft: 22,
    marginBottom: 14,
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
    borderWidth: 1,
    borderColor: 'transparent',
    overflow: 'hidden',
  },
  accent: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start' },
  title: { fontSize: 14.5, fontWeight: '600', flexShrink: 1, letterSpacing: -0.4 },
  badge: { marginLeft: 8, fontSize: 14, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' },
  actions: { flexDirection: 'row', alignItems: 'center', marginLeft: 8 },
  track: { height: 8, borderRadius: 4, marginTop: 14, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderRadius: 14,
    paddingVertical: 14,
    marginTop: 4,
  },
  sheetTitle: { fontSize: 18, fontWeight: '700', marginBottom: 16 },
  fieldLabel: { fontSize: 14, fontWeight: '500', marginBottom: 6, marginTop: 6 },
  inputWrap: { borderWidth: 1.5, borderRadius: 12, marginBottom: 12 },
  input: { paddingHorizontal: 14, minHeight: 48, fontSize: 15 },
  sheetActions: { flexDirection: 'row', gap: 12, marginTop: 4 },
  cancelBtn: { flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  submitBtn: { flex: 1, minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
})