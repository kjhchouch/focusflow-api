import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Switch,
  FlatList,
  Modal,
  Pressable,
  AppState,
  Alert,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useFocusEffect } from 'expo-router'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import { guardAvailable } from '../modules/focus-guard'
import { useTheme } from '../src/theme'
import { AppHeader } from '../src/components/AppHeader'
import {
  FocusGuardNative as FocusGuard,
  MODE_LABEL,
  effectiveWhitelist,
  loadGuardConfig,
  saveGuardConfig,
  uid,
  type FocusCategory,
  type GuardConfig,
  type GuardMode,
  type InstalledApp,
  type WhitelistGroup,
} from '../src/lib/guard'

const MODES: GuardMode[] = ['none', 'whitelist', 'full']

export default function GuardScreen() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const c = theme.colors

  const [config, setConfig] = useState<GuardConfig | null>(null)
  const [accessibilityOn, setAccessibilityOn] = useState(false)
  const [dndGranted, setDndGranted] = useState(false)
  const [overlayGranted, setOverlayGranted] = useState(false)
  const [apps, setApps] = useState<InstalledApp[]>([])
  const [appsLoading, setAppsLoading] = useState(false)
  const [pickerGroupId, setPickerGroupId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [newCategoryName, setNewCategoryName] = useState('')
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')

  const commitGroupName = (groupId: string) => {
    if (!config) return
    const name = editingName.trim()
    if (name) {
      update({ ...config, groups: config.groups.map((g) => (g.id === groupId ? { ...g, name } : g)) })
    }
    setEditingGroupId(null)
  }

  useFocusEffect(
    useCallback(() => {
      loadGuardConfig().then(setConfig)
      setAccessibilityOn(FocusGuard.isAccessibilityOn())
      setDndGranted(FocusGuard.isDndGranted())
      setOverlayGranted(FocusGuard.isOverlayGranted())
    }, []),
  )

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active' && guardAvailable) {
        setAccessibilityOn(FocusGuard.isAccessibilityOn()); setDndGranted(FocusGuard.isDndGranted()); setOverlayGranted(FocusGuard.isOverlayGranted())
      }
    })
    return () => sub.remove()
  }, [])
  const update = (next: GuardConfig) => {
    setConfig(next)
    void saveGuardConfig(next).catch(() => { loadGuardConfig().then(setConfig); Alert.alert('保存失败', '屏蔽设置未保存，请重试。') })
  }

  const openPicker = async (groupId: string) => {
    setPickerGroupId(groupId)
    if (apps.length === 0) {
      setAppsLoading(true)
      try {
        setApps(await FocusGuard.getInstalledApps())
      } catch (e) {
        console.warn('[guard] list apps failed', (e as Error)?.message)
      } finally {
        setAppsLoading(false)
      }
    }
  }

  const patchGroup = (groupId: string, patch: Partial<WhitelistGroup>) => {
    if (!config) return
    update({
      ...config,
      groups: config.groups.map((g) => (g.id === groupId ? { ...g, ...patch } : g)),
    })
  }

  const togglePickerApp = (app: { pkg: string; label: string }) => {
    if (!config || !pickerGroupId) return
    update({
      ...config,
      groups: config.groups.map((g) => {
        if (g.id !== pickerGroupId) return g
        const exists = g.apps.some((a) => a.pkg === app.pkg)
        return {
          ...g,
          apps: exists ? g.apps.filter((a) => a.pkg !== app.pkg) : [...g.apps, { pkg: app.pkg, label: app.label }],
        }
      }),
    })
  }

  const addCategory = () => {
    if (!config) return
    const name = newCategoryName.trim()
    if (!name) return
    update({
      ...config,
      categories: [...config.categories, { id: uid('cat'), name, mode: 'whitelist' }],
    })
    setNewCategoryName('')
  }

  const pickerGroup = config?.groups.find((g) => g.id === pickerGroupId) || null
  const pickerApps = useMemo(() => {
    const q = search.trim().toLowerCase()
    return apps.filter((a) => !q || a.label.toLowerCase().includes(q) || a.pkg.toLowerCase().includes(q))
  }, [apps, search])

  const whitelistCount = config ? effectiveWhitelist(config.groups).length : 0

  if (!guardAvailable) return <View style={{ flex: 1, backgroundColor: c.background }}><AppHeader title="专注屏蔽" /><Text style={{ padding: 24, fontSize: 16, color: c.foreground }}>当前平台支持普通专注计时。应用屏蔽需要安装 Android 自定义构建。</Text></View>

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <AppHeader title="专注屏蔽" showBack />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 60 + insets.bottom }}
        showsVerticalScrollIndicator={false}
      >
        {/* ===== 权限 ===== */}
        <Text style={[styles.sectionTitle, { color: c.mutedForeground }]}>权限设置</Text>
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border, ...theme.shadow.s1 }]}>
          <View style={styles.permRow}>
            <MaterialCommunityIcons name="eye-outline" size={20} color={c.primary700} />
            <View style={styles.permInfo}>
              <Text style={[styles.permName, { color: c.foreground }]}>无障碍服务</Text>
              <Text style={[styles.permDesc, { color: c.mutedForeground }]}>用于在专注期间拦截被屏蔽的应用</Text>
            </View>
            {accessibilityOn ? (
              <Text style={[styles.permOk, { color: theme.colors.success }]}>已开启</Text>
            ) : (
              <TouchableOpacity
                style={[styles.permBtn, { backgroundColor: c.primary }]}
                onPress={() => {
                  FocusGuard.openAccessibilitySettings()
                  setTimeout(() => setAccessibilityOn(FocusGuard.isAccessibilityOn()), 1500)
                }}
                activeOpacity={0.85}
              >
                <Text style={{ color: c.primaryForeground, fontSize: 14, fontWeight: '500' }}>去开启</Text>
              </TouchableOpacity>
            )}
          </View>
          <View style={[styles.divider, { backgroundColor: c.border }]} />
          <View style={styles.permRow}>
            <MaterialCommunityIcons name="bell-off-outline" size={20} color={c.primary700} />
            <View style={styles.permInfo}>
              <Text style={[styles.permName, { color: c.foreground }]}>勿扰权限</Text>
              <Text style={[styles.permDesc, { color: c.mutedForeground }]}>用于在专注期间静音全部通知</Text>
            </View>
            {dndGranted ? (
              <Text style={[styles.permOk, { color: theme.colors.success }]}>已开启</Text>
            ) : (
              <TouchableOpacity
                style={[styles.permBtn, { backgroundColor: c.primary }]}
                onPress={() => {
                  FocusGuard.openDndSettings()
                  setTimeout(() => setDndGranted(FocusGuard.isDndGranted()), 1500)
                }}
                activeOpacity={0.85}
              >
                <Text style={{ color: c.primaryForeground, fontSize: 14, fontWeight: '500' }}>去开启</Text>
              </TouchableOpacity>
            )}
          </View>
          <View style={[styles.divider, { backgroundColor: c.border }]} />
          <View style={styles.permRow}>
            <MaterialCommunityIcons name="picture-in-picture-bottom-right" size={20} color={c.primary700} />
            <View style={styles.permInfo}>
              <Text style={[styles.permName, { color: c.foreground }]}>悬浮窗权限</Text>
              <Text style={[styles.permDesc, { color: c.mutedForeground }]}>专注时在桌面上显示计时胶囊</Text>
            </View>
            {overlayGranted ? (
              <Text style={[styles.permOk, { color: theme.colors.success }]}>已开启</Text>
            ) : (
              <TouchableOpacity
                style={[styles.permBtn, { backgroundColor: c.primary }]}
                onPress={() => {
                  FocusGuard.openOverlaySettings()
                  setTimeout(() => setOverlayGranted(FocusGuard.isOverlayGranted()), 1500)
                }}
                activeOpacity={0.85}
              >
                <Text style={{ color: c.primaryForeground, fontSize: 14, fontWeight: '500' }}>去开启</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* ===== 专注分类 ===== */}
        <Text style={[styles.sectionTitle, { color: c.mutedForeground }]}>专注分类</Text>
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border, ...theme.shadow.s1 }]}>
          {config?.categories.map((cat: FocusCategory, idx) => (
            <View key={cat.id}>
              {idx > 0 ? <View style={[styles.divider, { backgroundColor: c.border }]} /> : null}
              <View style={styles.catRow}>
                <View style={styles.catHead}>
                  <Text style={[styles.catName, { color: c.foreground }]}>{cat.name}</Text>
                  {cat.id.startsWith('cat-custom-') && (
                    <TouchableOpacity
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      onPress={() =>
                        config && update({ ...config, categories: config.categories.filter((x) => x.id !== cat.id) })
                      }
                    >
                      <MaterialCommunityIcons name="trash-can-outline" size={16} color={c.mutedForeground} />
                    </TouchableOpacity>
                  )}
                </View>
                <View style={[styles.modeSeg, { backgroundColor: c.muted }]}>
                  {MODES.map((m) => (
                    <TouchableOpacity
                      key={m}
                      style={[styles.modeItem, cat.mode === m && { backgroundColor: c.card, borderRadius: 8 }]}
                      onPress={() =>
                        config &&
                        update({
                          ...config,
                          categories: config.categories.map((x) => (x.id === cat.id ? { ...x, mode: m } : x)),
                        })
                      }
                    >
                      <Text
                        style={{
                          fontSize: 14,
                          fontWeight: cat.mode === m ? '700' : '500',
                          color: cat.mode === m ? c.primary : c.mutedForeground,
                        }}
                      >
                        {MODE_LABEL[m]}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            </View>
          ))}
          <View style={[styles.divider, { backgroundColor: c.border }]} />
          <View style={styles.addCatRow}>
            <TextInput
              style={[styles.addCatInput, { color: c.foreground, borderColor: c.border, backgroundColor: c.card }]}
              placeholder="新分类名称"
              placeholderTextColor={c.mutedForeground}
              value={newCategoryName}
              maxLength={12}
              onChangeText={setNewCategoryName}
            />
            <TouchableOpacity style={[styles.addCatBtn, { backgroundColor: c.primary }]} onPress={addCategory} activeOpacity={0.85}>
              <Text style={{ color: c.primaryForeground, fontSize: 14, fontWeight: '600' }}>添加</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* ===== 白名单分组 ===== */}
        <View style={styles.sectionTitleRow}>
          <Text style={[styles.sectionTitle, { color: c.mutedForeground, marginBottom: 0 }]}>白名单分组</Text>
          <Text style={{ color: c.mutedForeground, fontSize: 14 }}>生效 {whitelistCount} 个应用</Text>
        </View>
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border, ...theme.shadow.s1 }]}>
          {config && config.groups.length === 0 && (
            <Text style={{ color: c.mutedForeground, fontSize: 14, paddingVertical: 12, lineHeight: 20 }}>
              还没有分组。白名单里的应用在「白名单专注」分类下不会被屏蔽；「深度屏蔽」会拦截所有应用。
            </Text>
          )}
          {config?.groups.map((g) => (
            <View key={g.id}>
              <View style={[styles.divider, { backgroundColor: c.border }]} />
              <View style={styles.groupRow}>
                <View style={{ flex: 1 }}>
                  {editingGroupId === g.id ? (
                    <TextInput
                      style={[styles.groupNameInput, { color: c.foreground, borderColor: c.primary }]}
                      value={editingName}
                      autoFocus
                      maxLength={12}
                      onChangeText={setEditingName}
                      onBlur={() => commitGroupName(g.id)}
                      onSubmitEditing={() => commitGroupName(g.id)}
                    />
                  ) : (
                    <Pressable
                      style={styles.groupNameRow}
                      onPress={() => {
                        setEditingGroupId(g.id)
                        setEditingName(g.name)
                      }}
                    >
                      <Text style={[styles.catName, { color: c.foreground }]}>{g.name}</Text>
                      <MaterialCommunityIcons name="pencil" size={13} color={c.mutedForeground} />
                    </Pressable>
                  )}
                  <Text style={{ color: c.mutedForeground, fontSize: 14, marginTop: 2 }}>
                    {g.apps.length} 个应用 · 点名称可修改
                  </Text>
                </View>
                <Switch
                  value={g.enabled}
                  onValueChange={(v) => patchGroup(g.id, { enabled: v })}
                  trackColor={{ true: c.primary, false: c.border }}
                  thumbColor="#FFFFFF"
                />
              </View>
              <View style={styles.groupAppsRow}>
                <TouchableOpacity
                  style={[styles.groupBtn, { borderColor: c.primary, borderWidth: 1.5 }]}
                  onPress={() => openPicker(g.id)}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="pencil-plus" size={14} color={c.primary} />
                  <Text style={{ color: c.primary, fontSize: 14, marginLeft: 4 }}>选择应用</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.groupBtn, { borderColor: c.border, borderWidth: 1.5 }]}
                  onPress={() =>
                    config && update({ ...config, groups: config.groups.filter((x) => x.id !== g.id) })
                  }
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="trash-can-outline" size={14} color={c.mutedForeground} />
                  <Text style={{ color: c.mutedForeground, fontSize: 14, marginLeft: 4 }}>删除</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
          <View style={[styles.divider, { backgroundColor: c.border }]} />
          <TouchableOpacity
            style={styles.addGroupBtn}
            onPress={() =>
              config &&
              update({
                ...config,
                groups: [...config.groups, { id: uid('grp'), name: `分组 ${config.groups.length + 1}`, enabled: true, apps: [] }],
              })
            }
            activeOpacity={0.7}
          >
            <MaterialCommunityIcons name="plus" size={18} color={c.primary} />
            <Text style={{ color: c.primary, fontSize: 14, fontWeight: '600', marginLeft: 4 }}>添加分组</Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.footnote, { color: c.mutedForeground }]}>
          用法：先在「白名单分组」里添加分组并勾选专注时不屏蔽的应用 → 开始专注前选择分类。普通专注不屏蔽任何应用；白名单专注放行已开启分组里的全部应用；深度屏蔽拦截除本 App 外的所有应用。三种分类开启后都会自动静音通知（需已授予勿扰权限），结束后恢复。
        </Text>
      </ScrollView>

      {/* ===== 应用选择器 ===== */}
      <Modal visible={!!pickerGroupId} animationType="slide" onRequestClose={() => setPickerGroupId(null)}>
        <View style={[styles.pickerRoot, { backgroundColor: c.background, paddingTop: insets.top }]}>
          <View style={styles.pickerHeader}>
            <TouchableOpacity onPress={() => setPickerGroupId(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <MaterialCommunityIcons name="close" size={24} color={c.foreground} />
            </TouchableOpacity>
            <Text style={[styles.pickerTitle, { color: c.foreground }]}>选择应用（{pickerGroup?.apps.length ?? 0}）</Text>
            <TouchableOpacity onPress={() => setPickerGroupId(null)}>
              <Text style={{ color: c.primary, fontSize: 15, fontWeight: '600' }}>完成</Text>
            </TouchableOpacity>
          </View>
          <View style={[styles.pickerSearch, { backgroundColor: c.card, borderColor: c.border }]}>
            <MaterialCommunityIcons name="magnify" size={20} color={c.mutedForeground} />
            <TextInput
              style={{ flex: 1, color: c.foreground, fontSize: 14, paddingVertical: 0 }}
              placeholder="搜索应用"
              placeholderTextColor={c.mutedForeground}
              value={search}
              onChangeText={setSearch}
            />
          </View>
          {appsLoading ? (
            <Text style={{ color: c.mutedForeground, textAlign: 'center', marginTop: 40 }}>正在读取应用列表…</Text>
          ) : (
            <FlatList
              data={pickerApps}
              keyExtractor={(item) => item.pkg}
              contentContainerStyle={{ paddingBottom: 40 }}
              renderItem={({ item }) => {
                const checked = pickerGroup?.apps.some((a) => a.pkg === item.pkg) ?? false
                return (
                  <TouchableOpacity style={styles.appRow} onPress={() => togglePickerApp(item)} activeOpacity={0.6}>
                    <MaterialCommunityIcons
                      name={checked ? 'checkbox-marked-circle' : 'checkbox-blank-circle-outline'}
                      size={20}
                      color={checked ? c.primary : c.border}
                    />
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <Text style={{ color: c.foreground, fontSize: 14, fontWeight: '500' }} numberOfLines={1}>
                        {item.label}
                      </Text>
                      <Text style={{ color: c.mutedForeground, fontSize: 14 }} numberOfLines={1}>
                        {item.pkg}
                      </Text>
                    </View>
                    {item.isSystem ? (
                      <Text style={{ color: c.mutedForeground, fontSize: 14, backgroundColor: c.muted, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}>
                        系统
                      </Text>
                    ) : null}
                  </TouchableOpacity>
                )
              }}
            />
          )}
        </View>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  sectionTitle: { fontSize: 14, fontWeight: '600', letterSpacing: 0.05, marginBottom: 8, marginTop: 20 },
  sectionTitleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 20, marginBottom: 8, paddingHorizontal: 0 },
  card: { borderRadius: 16, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 4 },
  divider: { height: StyleSheet.hairlineWidth },

  permRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, gap: 12 },
  permInfo: { flex: 1 },
  permName: { fontSize: 15, fontWeight: '500' },
  permDesc: { fontSize: 14, marginTop: 2, lineHeight: 16 },
  permOk: { fontSize: 14, fontWeight: '600' },
  permBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },

  catRow: { paddingVertical: 12 },
  catHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  catName: { fontSize: 15, fontWeight: '600' },
  modeSeg: { flexDirection: 'row', borderRadius: 10, padding: 3 },
  modeItem: { flex: 1, alignItems: 'center', paddingVertical: 6 },
  addCatRow: { flexDirection: 'row', gap: 10, paddingVertical: 12 },
  addCatInput: { flex: 1, minHeight: 40, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, fontSize: 14 },
  addCatBtn: { paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },

  groupRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 8 },
  groupNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  groupNameInput: {
    fontSize: 15,
    fontWeight: '600',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  groupAppsRow: { flexDirection: 'row', gap: 10, paddingBottom: 12 },
  groupBtn: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  addGroupBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 14 },

  footnote: { fontSize: 14, lineHeight: 19, marginTop: 16 },

  pickerRoot: { flex: 1 },
  pickerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, height: 52 },
  pickerTitle: { fontSize: 14.5, fontWeight: '600' },
  pickerSearch: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 20, marginBottom: 8, paddingHorizontal: 12, height: 40, borderRadius: 10, borderWidth: 1 },
  appRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 10, gap: 4 },
})
