import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  Alert,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import { useTheme } from '../src/theme'
import { AppHeader } from '../src/components/AppHeader'
import { apiCreateTasks, type TaskInput } from '../src/lib/api'
import {
  loadCustomTemplates,
  saveCustomTemplates,
  tplUid,
  type FocusTemplate,
} from '../src/lib/templates'

const BUILTIN: FocusTemplate[] = [
  {
    id: 'builtin-thesis',
    builtin: true,
    emoji: '🎓',
    title: '毕业论文',
    desc: '拆解论文写作的各个环节，分阶段推进',
    tasks: [
      { name: '阅读并整理参考文献', estimatedMinutes: 60, priority: 'high', project: '毕业论文' },
      { name: '撰写开题报告', estimatedMinutes: 90, priority: 'high', project: '毕业论文' },
      { name: '数据处理与分析', estimatedMinutes: 120, priority: 'medium', project: '毕业论文' },
      { name: '初稿写作', estimatedMinutes: 120, priority: 'medium', project: '毕业论文' },
    ],
  },
  {
    id: 'builtin-code',
    builtin: true,
    emoji: '💻',
    title: '编程',
    desc: '从设计到上手的编程专注模板',
    tasks: [
      { name: '梳理需求与接口设计', estimatedMinutes: 45, priority: 'high', project: '编程' },
      { name: '实现核心功能', estimatedMinutes: 120, priority: 'high', project: '编程' },
      { name: '编写单元测试', estimatedMinutes: 60, priority: 'medium', project: '编程' },
      { name: '重构与代码 Review', estimatedMinutes: 60, priority: 'medium', project: '编程' },
    ],
  },
  {
    id: 'builtin-research',
    builtin: true,
    emoji: '📚',
    title: '读研',
    desc: '研究生阶段的日常学习节奏模板',
    tasks: [
      { name: '精读今日论文', estimatedMinutes: 90, priority: 'high', project: '读研' },
      { name: '学习专业课程', estimatedMinutes: 120, priority: 'high', project: '读研' },
      { name: '整理学习笔记', estimatedMinutes: 45, priority: 'medium', project: '读研' },
      { name: '推进实验进度', estimatedMinutes: 120, priority: 'medium', project: '读研' },
    ],
  },
  {
    id: 'builtin-fitness',
    builtin: true,
    emoji: '💪',
    title: '健身',
    desc: '规律运动的习惯养成模板',
    tasks: [
      { name: '力量训练（胸/背）', estimatedMinutes: 60, priority: 'high', project: '健身' },
      { name: '有氧慢跑 30 分钟', estimatedMinutes: 30, priority: 'medium', project: '健身' },
      { name: '拉伸放松', estimatedMinutes: 15, priority: 'low', project: '健身' },
    ],
  },
]

const EMOJI_PRESETS = ['🎓', '💻', '📚', '💪', '🏃', '🎨', '🧠', '💼']

type DraftTask = { name: string; minutes: string }
type EditorDraft = { id: string | null; emoji: string; title: string; desc: string; tasks: DraftTask[] }

const EMPTY_DRAFT: EditorDraft = { id: null, emoji: '🎓', title: '', desc: '', tasks: [{ name: '', minutes: '25' }] }

export default function TemplatesScreen() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const c = theme.colors
  const [custom, setCustom] = useState<FocusTemplate[]>([])
  const [using, setUsing] = useState<string | null>(null)
  const [preview, setPreview] = useState<FocusTemplate | null>(null)
  const [editor, setEditor] = useState<EditorDraft | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    loadCustomTemplates().then(setCustom)
  }, [])

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2200)
  }, [])

  const templates = useMemo(() => [...BUILTIN, ...custom], [custom])

  const useTemplate = async (tpl: FocusTemplate) => {
    if (using) return
    setUsing(tpl.id)
    try {
      await apiCreateTasks(tpl.tasks)
      setPreview(null)
      showToast(`已把「${tpl.title}」的 ${tpl.tasks.length} 个任务加入任务列表`)
    } catch (e) {
      console.warn('[templates] create failed', (e as Error)?.message)
      showToast('添加失败，请重试')
    } finally {
      setUsing(null)
    }
  }

  const saveEditor = async () => {
    if (!editor) return
    const title = editor.title.trim()
    const tasks = editor.tasks
      .map((t) => ({ name: t.name.trim(), estimatedMinutes: Math.max(5, Math.min(480, Number(t.minutes) || 25)), priority: 'medium' as const, project: title }))
      .filter((t) => t.name)
    if (!title) {
      showToast('请填写模板名称')
      return
    }
    if (tasks.length === 0) {
      showToast('至少添加 1 个任务')
      return
    }
    const tpl: FocusTemplate = { id: editor.id ?? tplUid(), emoji: editor.emoji || '🎓', title, desc: editor.desc.trim() || `${tasks.length} 个专注任务`, tasks }
    const next = editor.id
      ? custom.map((t) => (t.id === editor.id ? tpl : t))
      : [...custom, tpl]
    setCustom(next)
    await saveCustomTemplates(next)
    setEditor(null)
    showToast(editor.id ? '模板已更新' : '自定义模板已创建')
  }

  const deleteTemplate = (tpl: FocusTemplate) => {
    Alert.alert('删除模板', `确定删除「${tpl.title}」吗？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: () => {
          const next = custom.filter((t) => t.id !== tpl.id)
          setCustom(next)
          saveCustomTemplates(next)
          showToast('模板已删除')
        },
      },
    ])
  }

  const openEditor = (tpl?: FocusTemplate) => {
    if (!tpl) {
      setEditor({ ...EMPTY_DRAFT, id: null })
      return
    }
    setEditor({
      id: tpl.id,
      emoji: tpl.emoji,
      title: tpl.title,
      desc: tpl.desc,
      tasks: tpl.tasks.map((t) => ({ name: t.name, minutes: String(t.estimatedMinutes) })),
    })
  }

  const patchDraft = (patch: Partial<EditorDraft>) => setEditor((cur) => (cur ? { ...cur, ...patch } : cur))

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <AppHeader title="模板" subtitle="常用专注模板" />
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: 32 + insets.bottom }}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.tip, { backgroundColor: c.primary50 }]}>
          <MaterialCommunityIcons name="lightbulb-outline" size={18} color={c.primary600} />
          <Text style={[styles.tipText, { color: c.primary700 }]}>
            点卡片可预览模板任务；点「使用」一键加进任务列表；也可创建自己的模板
          </Text>
        </View>

        {templates.map((tpl) => (
          <TouchableOpacity
            key={tpl.id}
            style={[styles.card, { backgroundColor: c.card, borderColor: c.border, ...theme.shadow.s1 }]}
            onPress={() => setPreview(tpl)}
            activeOpacity={0.85}
          >
            <View style={[styles.emojiBox, { backgroundColor: c.primary100 }]}>
              <Text style={{ fontSize: 22 }}>{tpl.emoji}</Text>
            </View>
            <View style={styles.cardBody}>
              <View style={styles.cardTitleRow}>
                <Text style={[styles.cardTitle, { color: c.foreground }]} numberOfLines={1}>
                  {tpl.title}
                </Text>
                {!tpl.builtin && (
                  <View style={[styles.customBadge, { backgroundColor: c.primary100 }]}>
                    <Text style={{ color: c.primary700, fontSize: 14, fontWeight: '600' }}>自定义</Text>
                  </View>
                )}
              </View>
              <Text style={[styles.cardDesc, { color: c.mutedForeground }]} numberOfLines={2}>
                {tpl.desc}
              </Text>
              <Text style={[styles.cardMeta, { color: c.primary600 }]}>{tpl.tasks.length} 个示例任务</Text>
            </View>
            {!tpl.builtin ? (
              <View style={styles.customActions}>
                <TouchableOpacity
                  style={styles.iconBtn}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  onPress={() => openEditor(tpl)}
                >
                  <MaterialCommunityIcons name="pencil" size={17} color={c.mutedForeground} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.iconBtn}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  onPress={() => deleteTemplate(tpl)}
                >
                  <MaterialCommunityIcons name="trash-can-outline" size={17} color={c.destructive} />
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={[styles.useBtn, { backgroundColor: c.primary }]}
                onPress={() => useTemplate(tpl)}
                disabled={!!using}
                activeOpacity={0.85}
              >
                <Text style={[styles.useText, { color: c.primaryForeground }]}>
                  {using === tpl.id ? '…' : '使用'}
                </Text>
              </TouchableOpacity>
            )}
          </TouchableOpacity>
        ))}

        <TouchableOpacity
          style={[styles.addCard, { borderColor: c.primary, backgroundColor: c.card }]}
          onPress={() => openEditor()}
          activeOpacity={0.8}
        >
          <MaterialCommunityIcons name="plus-circle-outline" size={20} color={c.primary} />
          <Text style={{ color: c.primary, fontSize: 15, fontWeight: '600', marginLeft: 6 }}>新建自定义模板</Text>
        </TouchableOpacity>

        <Text style={[styles.footnote, { color: c.mutedForeground }]}>
          模板任务是示例性质，添加到任务列表后可按需编辑或删除；自定义模板保存在本机。
        </Text>
      </ScrollView>

      {/* ===== 模板预览 ===== */}
      <Modal visible={!!preview} transparent animationType="fade" onRequestClose={() => setPreview(null)}>
        <View style={[styles.modalRoot, { backgroundColor: 'rgba(0,0,0,0.55)' }]}>
          <TouchableOpacity style={StyleSheet.absoluteFill} onPress={() => setPreview(null)} />
          <View style={[styles.previewCard, { backgroundColor: c.card }]}>
            <View style={styles.previewHead}>
              <View style={[styles.emojiBox, { backgroundColor: c.primary100, width: 44, height: 44, marginRight: 12 }]}>
                <Text style={{ fontSize: 19 }}>{preview?.emoji}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, { color: c.foreground }]}>{preview?.title}</Text>
                <Text style={{ color: c.mutedForeground, fontSize: 14, marginTop: 2 }}>{preview?.desc}</Text>
              </View>
              <TouchableOpacity onPress={() => setPreview(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <MaterialCommunityIcons name="close" size={20} color={c.mutedForeground} />
              </TouchableOpacity>
            </View>
            <View style={styles.previewTasks}>
              {preview?.tasks.map((t, i) => (
                <View key={i} style={styles.previewTaskRow}>
                  <View style={[styles.previewDot, { backgroundColor: t.priority === 'high' ? '#EB5757' : t.priority === 'low' ? '#5B8DB8' : '#F2994A' }]} />
                  <Text style={{ flex: 1, color: c.foreground, fontSize: 14 }} numberOfLines={1}>
                    {t.name}
                  </Text>
                  <Text style={{ color: c.mutedForeground, fontSize: 14 }}>{t.estimatedMinutes} 分钟</Text>
                </View>
              ))}
            </View>
            <TouchableOpacity
              style={[styles.previewApply, { backgroundColor: c.primary }]}
              onPress={() => preview && useTemplate(preview)}
              disabled={!!using}
              activeOpacity={0.85}
            >
              <Text style={{ color: c.primaryForeground, fontSize: 15, fontWeight: '600' }}>
                {using === preview?.id ? '正在添加…' : `一键添加 ${preview?.tasks.length ?? 0} 个任务`}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ===== 新建/编辑模板 ===== */}
      <Modal visible={!!editor} animationType="slide" onRequestClose={() => setEditor(null)}>
        <View style={[styles.editorRoot, { backgroundColor: c.background, paddingTop: insets.top }]}>
          <View style={styles.editorHeader}>
            <TouchableOpacity onPress={() => setEditor(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <MaterialCommunityIcons name="close" size={22} color={c.foreground} />
            </TouchableOpacity>
            <Text style={[styles.editorTitle, { color: c.foreground }]}>
              {editor?.id ? '编辑模板' : '新建自定义模板'}
            </Text>
            <TouchableOpacity onPress={saveEditor} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={{ color: c.primary, fontSize: 15, fontWeight: '600' }}>保存</Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }} showsVerticalScrollIndicator={false}>
            <Text style={[styles.fieldLabel, { color: c.mutedForeground }]}>图标</Text>
            <View style={styles.emojiRow}>
              {EMOJI_PRESETS.map((e) => (
                <TouchableOpacity
                  key={e}
                  style={[
                    styles.emojiPick,
                    { backgroundColor: editor?.emoji === e ? c.primary100 : c.card, borderColor: editor?.emoji === e ? c.primary : c.border },
                  ]}
                  onPress={() => patchDraft({ emoji: e })}
                >
                  <Text style={{ fontSize: 18 }}>{e}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={[styles.fieldLabel, { color: c.mutedForeground }]}>模板名称</Text>
            <TextInput
              style={[styles.input, { color: c.foreground, borderColor: c.border, backgroundColor: c.card }]}
              placeholder="例：期末复习"
              placeholderTextColor={c.mutedForeground}
              value={editor?.title}
              maxLength={12}
              onChangeText={(t) => patchDraft({ title: t })}
            />

            <Text style={[styles.fieldLabel, { color: c.mutedForeground }]}>简介（可选）</Text>
            <TextInput
              style={[styles.input, { color: c.foreground, borderColor: c.border, backgroundColor: c.card }]}
              placeholder="一句话描述这个模板"
              placeholderTextColor={c.mutedForeground}
              value={editor?.desc}
              maxLength={30}
              onChangeText={(t) => patchDraft({ desc: t })}
            />

            <Text style={[styles.fieldLabel, { color: c.mutedForeground }]}>任务列表</Text>
            {editor?.tasks.map((t, i) => (
              <View key={i} style={styles.taskRow}>
                <TextInput
                  style={[styles.taskNameInput, { color: c.foreground, borderColor: c.border, backgroundColor: c.card }]}
                  placeholder={`任务 ${i + 1} 名称`}
                  placeholderTextColor={c.mutedForeground}
                  value={t.name}
                  maxLength={20}
                  onChangeText={(name) =>
                    patchDraft({ tasks: editor.tasks.map((x, xi) => (xi === i ? { ...x, name } : x)) })
                  }
                />
                <TextInput
                  style={[styles.taskMinInput, { color: c.foreground, borderColor: c.border, backgroundColor: c.card }]}
                  value={t.minutes}
                  keyboardType="number-pad"
                  maxLength={3}
                  onChangeText={(minutes) =>
                    patchDraft({ tasks: editor.tasks.map((x, xi) => (xi === i ? { ...x, minutes } : x)) })
                  }
                />
                <Text style={{ color: c.mutedForeground, fontSize: 14, marginRight: 8 }}>分钟</Text>
                {editor.tasks.length > 1 && (
                  <TouchableOpacity
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    onPress={() => patchDraft({ tasks: editor.tasks.filter((_, xi) => xi !== i) })}
                  >
                    <MaterialCommunityIcons name="close-circle-outline" size={19} color={c.mutedForeground} />
                  </TouchableOpacity>
                )}
              </View>
            ))}
            <TouchableOpacity style={styles.addTaskBtn} onPress={() => patchDraft({ tasks: [...(editor?.tasks ?? []), { name: '', minutes: '25' }] })}>
              <MaterialCommunityIcons name="plus" size={17} color={c.primary} />
              <Text style={{ color: c.primary, fontSize: 14, fontWeight: '600', marginLeft: 4 }}>添加任务</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>

      {toast ? (
        <View
          style={[
            styles.toast,
            { backgroundColor: c.foreground, position: 'absolute', bottom: insets.bottom + 32, alignSelf: 'center' },
          ]}
        >
          <Text style={{ color: c.card, fontSize: 14, fontWeight: '500' }}>{toast}</Text>
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  tip: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, padding: 12, marginBottom: 16 },
  tipText: { flex: 1, fontSize: 14, lineHeight: 20, marginLeft: 8 },
  card: {
    borderRadius: 16,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'transparent',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  emojiBox: { width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginRight: 14 },
  cardBody: { flex: 1, marginRight: 8 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardTitle: { fontSize: 15, fontWeight: '600', letterSpacing: -0.2 },
  customBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  cardDesc: { fontSize: 14, marginTop: 4, lineHeight: 20 },
  cardMeta: { fontSize: 14, marginTop: 6 },
  customActions: { alignItems: 'center', gap: 10 },
  iconBtn: { padding: 3 },
  useBtn: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 999, minWidth: 52, alignItems: 'center' },
  useText: { fontSize: 14, fontWeight: '600' },
  addCard: { borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', paddingVertical: 15, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', marginBottom: 12 },
  footnote: { fontSize: 14, textAlign: 'center', marginTop: 16, lineHeight: 18 },
  toast: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 999 },

  modalRoot: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  previewCard: { width: '100%', borderRadius: 18, padding: 18 },
  previewHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  previewTasks: { marginBottom: 16 },
  previewTaskRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(0,0,0,0.06)' },
  previewDot: { width: 7, height: 7, borderRadius: 4 },
  previewApply: { borderRadius: 12, minHeight: 46, alignItems: 'center', justifyContent: 'center' },

  editorRoot: { flex: 1 },
  editorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    height: 52,
  },
  editorTitle: { fontSize: 15, fontWeight: '600' },
  fieldLabel: { fontSize: 14, fontWeight: '600', letterSpacing: 0.4, marginBottom: 8, marginTop: 18 },
  emojiRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  emojiPick: { width: 42, height: 42, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 44, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, fontSize: 15 },
  taskRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  taskNameInput: { flex: 1, minHeight: 42, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, fontSize: 14 },
  taskMinInput: { width: 56, minHeight: 42, borderRadius: 10, borderWidth: 1, paddingHorizontal: 10, fontSize: 14, textAlign: 'center' },
  addTaskBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(0,0,0,0.15)', marginBottom: 8 },
})
