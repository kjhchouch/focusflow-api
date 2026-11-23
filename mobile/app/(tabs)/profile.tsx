import React, { useCallback, useState } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Switch, TextInput, Alert } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useRouter, useFocusEffect } from 'expo-router'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import { useTheme, useThemePreference } from '../../src/theme'
import { Button } from '../../src/components/Button'
import { useAuth } from '../../src/lib/auth'
import BottomSheet from '../../src/components/BottomSheet'
import { apiGetPlan, apiUpdatePlan } from '../../src/lib/api'
import { formatMinutes } from '../../src/lib/format'

type PlanInfo = {
  blockLength?: number
  blockCount?: number
  targetRate?: number
}

const MENU: { icon: keyof typeof MaterialCommunityIcons.glyphMap; label: string; route: string }[] = [
  { icon: 'shield-outline', label: '专注屏蔽', route: '/guard' },
  { icon: 'download-circle-outline', label: '导入任务', route: '/import' },
  { icon: 'target', label: '目标', route: '/goals' },
  { icon: 'view-grid-outline', label: '模板', route: '/templates' },
]

type RowProps = {
  icon: keyof typeof MaterialCommunityIcons.glyphMap
  label: string
  value?: string
  onPress?: () => void
  trailing?: React.ReactNode
}

function SettingsRow({ icon, label, value, onPress, trailing }: RowProps) {
  const theme = useTheme()
  const c = theme.colors
  const content = (
    <>
      <View style={[styles.iconBox, { backgroundColor: c.primary50 }]}>
        <MaterialCommunityIcons name={icon} size={20} color={c.primary700} />
      </View>
      <Text style={[styles.rowLabel, { color: c.foreground }]}>{label}</Text>
      <View style={styles.rowRight}>
        {trailing ? (
          trailing
        ) : (
          <>
            {value ? (
              <Text style={[styles.rowValue, { color: c.mutedForeground }]} numberOfLines={1}>
                {value}
              </Text>
            ) : null}
            {onPress ? (
              <MaterialCommunityIcons name="chevron-right" size={20} color={c.mutedForeground} />
            ) : null}
          </>
        )}
      </View>
    </>
  )
  if (onPress) {
    return (
      <TouchableOpacity style={styles.row} activeOpacity={0.7} onPress={onPress}>
        {content}
      </TouchableOpacity>
    )
  }
  return <View style={styles.row}>{content}</View>
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  const theme = useTheme()
  const c = theme.colors
  return (
    <View style={styles.group}>
      <Text style={[styles.groupTitle, { color: c.mutedForeground }]}>{title}</Text>
      <View style={[styles.groupCard, { backgroundColor: c.card, borderColor: c.border, ...theme.shadow.s1 }]}>
        {children}
      </View>
    </View>
  )
}

export default function ProfileScreen() {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const c = theme.colors
  const { user, signOut } = useAuth()
  const { preference, setPreference } = useThemePreference()
  const dark = preference === 'dark'

  const [planOpen, setPlanOpen] = useState(false)
  const [suggestionsOn, setSuggestionsOn] = useState(true)
  const [length, setLength] = useState('25')
  const [count, setCount] = useState('3')
  const [rate, setRate] = useState('70')
  const [savingPlan, setSavingPlan] = useState(false)
  const [planError, setPlanError] = useState('')
  const [plan, setPlan] = useState<PlanInfo>({})
  const [signingOut, setSigningOut] = useState(false)

  useFocusEffect(
    useCallback(() => {
      let active = true
      apiGetPlan()
        .then((data: any) => {
          if (active && data?.plan) {
            setPlan({
              blockLength: data.plan.blockLength,
              blockCount: data.plan.blockCount,
              targetRate: data.plan.targetRate,
            })
          }
        })
        .catch(() => {
          /* 静默：拉取失败不打扰用户 */
        })
      if (user) void AsyncStorage.getItem(`gf-suggestions-off:${user.id}`).then(value => { if (active) setSuggestionsOn(value !== '1') }).catch(() => {})
      return () => {
        active = false
      }
    }, [user?.id]),
  )

  const displayName = user?.displayName && user.displayName.trim() ? user.displayName : user?.email?.split('@')[0] || '专注者'
  const initial = (displayName || '?').slice(0, 1).toUpperCase()

  const openPlan = () => {
    setLength(String(plan.blockLength || 25)); setCount(String(plan.blockCount || 3)); setRate(String(plan.targetRate ?? 70)); setPlanError(''); setPlanOpen(true)
  }
  const savePlan = async () => {
    const values = [Number(length), Number(count), Number(rate)]
    if (values.some(n => !Number.isInteger(n)) || values[0] < 5 || values[0] > 90 || values[1] < 1 || values[1] > 10 || values[2] < 0 || values[2] > 100) { setPlanError('时长 5–90 分钟，每日 1–10 块，目标完成率 0–100%，均需为整数。'); return }
    setSavingPlan(true)
    try { const data = await apiUpdatePlan({ plan: { blockLength: values[0], blockCount: values[1], targetRate: values[2] } }); setPlan(data.plan); setPlanOpen(false) }
    catch { setPlanError('保存失败，请检查网络后重试。') }
    finally { setSavingPlan(false) }
  }
  const onLogout = async () => {
    setSigningOut(true)
    try {
      await signOut()
      router.replace('/login')
    } finally {
      setSigningOut(false)
    }
  }

  const planDesc =
    plan.blockCount && plan.blockLength
      ? `${plan.blockCount} 块 × ${formatMinutes(plan.blockLength)}`
      : plan.targetRate
        ? `目标专注率 ${Math.round(plan.targetRate)}%`
        : '未设置计划'

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      {/* 顶部状态栏留白（替代原 AppHeader） */}
      <View style={{ height: insets.top + 8 }} />
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: 40 + insets.bottom }}
        showsVerticalScrollIndicator={false}
      >
        {/* 个人资料 */}
        <View style={styles.profile}>
          <View style={[styles.avatar, { backgroundColor: c.primary300 }]}>
            <Text style={[styles.avatarText, { color: c.primaryForeground }]}>{initial}</Text>
          </View>
          <Text style={[styles.name, { color: c.foreground }]} numberOfLines={1}>
            {displayName}
          </Text>
          <Text style={[styles.email, { color: c.mutedForeground }]} numberOfLines={1}>
            {user?.email || ''}
          </Text>
        </View>

        {/* 账户信息 */}
        <Group title="账户信息">
          <SettingsRow icon="timer-outline" label="专注计划" value={planDesc} onPress={openPlan} />
          <RowDivider color={c} />
          <SettingsRow icon="email-outline" label="邮箱" value={user?.email || '-'} />
        </Group>

        {/* 快捷入口 */}
        <Group title="快捷入口">
          {MENU.map((item, idx) => (
            <View key={item.label}>
              {idx > 0 ? <RowDivider color={c} /> : null}
              <SettingsRow icon={item.icon} label={item.label} onPress={() => router.push(item.route)} />
            </View>
          ))}
        </Group>

        {/* 外观 */}
        <Group title="外观">
          <SettingsRow
            icon="theme-light-dark"
            label="深色模式"
            trailing={
              <Switch
                value={dark}
                onValueChange={(v) => setPreference(v ? 'dark' : 'light')}
                trackColor={{ false: c.border, true: c.primary300 }}
                thumbColor="#fff"
              />
            }
          />
        </Group>

        <Group title="专注偏好">
          <SettingsRow icon="lightbulb-outline" label="渐进时长建议" trailing={<Switch accessibilityLabel="渐进时长建议" value={suggestionsOn} onValueChange={value => {
            if (!user) return
            const previous = suggestionsOn
            setSuggestionsOn(value)
            void AsyncStorage.setItem(`gf-suggestions-off:${user.id}`, value ? '0' : '1').catch(() => { setSuggestionsOn(previous); Alert.alert('保存失败', '请重试。') })
          }} trackColor={{ false: c.border, true: c.primary300 }} thumbColor="#fff" />} />
        </Group>

        {/* 退出登录 */}
        <Button label="退出登录" variant="danger" loading={signingOut} onPress={onLogout} style={styles.logout} />
      </ScrollView>
      <BottomSheet visible={planOpen} onClose={() => { if (!savingPlan) setPlanOpen(false) }}>
        <Text style={{ color: c.foreground, fontSize: 20, fontWeight: '600', marginBottom: 16 }}>调整专注计划</Text>
        {[{ label: '每块时长（5–90 分钟）', value: length, change: setLength }, { label: '每日块数（1–10）', value: count, change: setCount }, { label: '目标完成率（0–100%）', value: rate, change: setRate }].map(field => <View key={field.label} style={{ marginBottom: 16 }}><Text style={{ color: c.foreground, fontSize: 15, marginBottom: 8 }}>{field.label}</Text><TextInput accessibilityLabel={field.label} keyboardType="number-pad" value={field.value} onChangeText={field.change} style={{ color: c.foreground, fontSize: 16, padding: 12, minHeight: 48, borderRadius: 10, backgroundColor: c.muted }} /></View>)}
        {!!planError && <Text style={{ color: c.error, fontSize: 14, marginBottom: 12 }}>{planError}</Text>}
        <Button label="保存计划" loading={savingPlan} onPress={() => void savePlan()} />
      </BottomSheet>
    </View>
  )
}

function RowDivider({ color }: { color: { border: string } }) {
  return <View style={[styles.divider, { backgroundColor: color.border }]} />
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  profile: { alignItems: 'center', paddingVertical: 12 },
  avatar: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 21, fontWeight: '700' },
  name: { fontSize: 18, fontWeight: '700', marginTop: 12, letterSpacing: -0.3, lineHeight: 28 },
  email: { fontSize: 14, marginTop: 4, lineHeight: 20 },

  group: { marginTop: 16 },
  groupTitle: { fontSize: 16, fontWeight: '600', lineHeight: 24, paddingHorizontal: 4, marginBottom: 10 },
  groupCard: { borderRadius: 18, borderWidth: 1, borderColor: 'transparent', overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 14,
    minHeight: 50,
  },
  iconBox: { width: 36, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  rowLabel: { flex: 1, fontSize: 16, fontWeight: '500', lineHeight: 24 },
  rowRight: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, marginLeft: 8, gap: 2 },
  rowValue: { fontSize: 14, fontWeight: '500', marginRight: 2 },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 62, opacity: 0.7 },
  logout: { marginTop: 28 },
})
