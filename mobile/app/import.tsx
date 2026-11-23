import React, { useCallback, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useRouter } from 'expo-router'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import { useTheme } from '../src/theme'
import { aiParseTasks, apiCreateTasks } from '../src/lib/api'
import { AppHeader } from '../src/components/AppHeader'
import { Button } from '../src/components/Button'
import { formatMinutes } from '../src/lib/format'
import type { TaskInput } from '../src/lib/api'

type ParsedItem = {
  id: string
  task_name: string
  due_date: string | null
  estimated_minutes: number | null
  priority: 'high' | 'medium' | 'low' | null
  checked: boolean
}

const PRIORITY_LABEL: Record<string, string> = { high: '高', medium: '中', low: '低' }
const PRIORITY_DOT: Record<string, string> = { high: '#EB5757', medium: '#F2994A', low: '#5B8DB8' }

const DEFAULT_TEXT =
  '例：\n整理周报 30分钟\n明天下午3点 约客户开会 高优先级\n晚上背单词 20分钟 中优先级'

export default function ImportScreen() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const c = theme.colors

  const [text, setText] = useState('')
  const [items, setItems] = useState<ParsedItem[]>([])
  const [parseState, setParseState] = useState<'idle' | 'loading' | 'error'>('idle')
  const [saving, setSaving] = useState(false)
  const [tip, setTip] = useState('')

  const canParse = text.trim().length > 0

  const runParse = useCallback(async () => {
    if (!canParse || parseState === 'loading') return
    setParseState('loading')
    setTip('')
    try {
      const parsed = await aiParseTasks(text)
      const list = (parsed || []).filter((p) => p && p.task_name).map((p, i) => ({
        id: `${Date.now()}-${i}`,
        task_name: p.task_name,
        due_date: p.due_date ?? null,
        estimated_minutes: p.estimated_minutes ?? null,
        priority: p.priority ?? ('medium' as const),
        checked: true,
      }))
      if (list.length === 0) {
        setParseState('error')
        setTip('没有解析出可识别的任务，请调整描述后重试，或稍后再试。')
        return
      }
      setItems(list)
      setParseState('idle')
    } catch (e) {
      console.warn('[import] parse failed', (e as Error)?.message)
      setParseState('error')
      setTip('AI 解析暂不可用：请稍后重试，或返回首页手动添加任务。输入内容已保留。')
    }
  }, [text, canParse, parseState])

  const toggle = (id: string) =>
    setItems((list) => list.map((it) => (it.id === id ? { ...it, checked: !it.checked } : it)))

  const toggleAll = () => {
    const all = items.every((it) => it.checked)
    setItems((list) => list.map((it) => ({ ...it, checked: !all })))
  }

  const checkedCount = items.filter((it) => it.checked).length

  const handleImport = async () => {
    const picked = items.filter((it) => it.checked)
    if (picked.length === 0 || saving) return
    setSaving(true)
    try {
      const bodies: TaskInput[] = picked.map((it) => {
        const body: TaskInput = { name: it.task_name }
        if (it.estimated_minutes && it.estimated_minutes > 0) body.estimatedMinutes = it.estimated_minutes
        if (it.due_date) body.dueDate = it.due_date
        if (it.priority) body.priority = it.priority
        return body
      })
      await apiCreateTasks(bodies)
      if (router.canGoBack()) router.back()
    } catch (e) {
      console.warn('[import] create failed', (e as Error)?.message)
      setTip('导入失败，请稍后重试。')
    } finally {
      setSaving(false)
    }
  }

  const hasResult = items.length > 0

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <AppHeader title="导入任务" />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 40 + insets.bottom }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Text style={[styles.fieldLabel, { color: c.foreground }]}>粘贴任务描述</Text>
          <Text style={{ color: c.mutedForeground, fontSize: 14, marginBottom: 8 }}>
            每行一个任务，可用自然语言描述：名称、时长、截止时间、优先级。支持多语言拼写。
          </Text>
          <View style={[styles.inputBox, { borderColor: c.border, backgroundColor: c.card }]}>
            <TextInput
              style={[styles.multiline, { color: c.foreground }]}
              placeholder={DEFAULT_TEXT}
              placeholderTextColor={c.mutedForeground}
              value={text}
              onChangeText={value => { setText(value); setItems([]); setTip('') }}
              multiline
              textAlignVertical="top"
            />
          </View>

          <TouchableOpacity
            style={[styles.parseBtn, { backgroundColor: c.primary50, opacity: canParse && parseState !== 'loading' ? 1 : 0.6 }]}
            onPress={runParse}
            disabled={!canParse || parseState === 'loading'}
          >
            {parseState === 'loading' ? (
              <ActivityIndicator color={c.primary} size="small" />
            ) : (
              <MaterialCommunityIcons name="creation" size={15} color={c.primary} />
            )}
            <Text style={[styles.parseBtnText, { color: c.primary }]}>
              {parseState === 'loading' ? ' AI 解析中…' : ' AI 解析任务'}
            </Text>
          </TouchableOpacity>

          {tip ? (
            <View style={[styles.tip, { backgroundColor: c.primary50, borderRadius: 12 }]}>
              <MaterialCommunityIcons name="information-outline" size={16} color={c.primary700} />
              <Text style={[styles.tipText, { color: c.primary700 }]}>{tip}</Text>
            </View>
          ) : null}

          {hasResult && (
            <View style={{ marginTop: 16 }}>
              <View style={styles.resultHeader}>
                <Text style={[styles.fieldLabel, { color: c.foreground, marginTop: 0 }]}>解析结果（{checkedCount}/{items.length}）</Text>
                <TouchableOpacity onPress={toggleAll} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Text style={{ color: c.primary, fontSize: 14, fontWeight: '500' }}>
                    {items.every((it) => it.checked) ? '全不选' : '全选'}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={[styles.list, { borderColor: c.border, backgroundColor: c.muted }]}>
                {items.map((it) => (
                  <TouchableOpacity
                    key={it.id}
                    style={[
                      styles.item,
                      { backgroundColor: c.card, borderColor: c.border, ...theme.shadow.s1 },
                    ]}
                    onPress={() => toggle(it.id)}
                    activeOpacity={0.8}
                  >
                    <View
                      style={[
                        styles.check,
                        it.checked ? { backgroundColor: c.primary } : { borderColor: c.border },
                      ]}
                    >
                      {it.checked ? <MaterialCommunityIcons name="check" size={12} color="#fff" /> : null}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.itemName,
                          { color: c.foreground },
                          !it.checked && { color: c.mutedForeground, textDecorationLine: 'line-through' },
                        ]}
                        numberOfLines={2}
                      >
                        {it.task_name}
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
                        <View style={[styles.dot, { backgroundColor: PRIORITY_DOT[it.priority ?? 'medium'] }]} />
                        <Text style={{ color: c.mutedForeground, fontSize: 14, marginRight: 10 }}>
                          {PRIORITY_LABEL[it.priority ?? 'medium']}优先级
                        </Text>
                        <Text style={{ color: c.mutedForeground, fontSize: 14 }}>
                          {it.estimated_minutes ? `约${formatMinutes(it.estimated_minutes)}` : '时长未知'}
                        </Text>
                        {it.due_date ? <Text style={{ color: c.mutedForeground, fontSize: 14, marginLeft: 10 }}>截止 {it.due_date.slice(0, 10)}</Text> : null}
                      </View>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>

              <Button
                label={`导入选中的 ${checkedCount} 项`}
                onPress={handleImport}
                loading={saving}
                disabled={checkedCount === 0}
                style={{ marginTop: 16 }}
              />
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  fieldLabel: { fontSize: 15, fontWeight: '600', marginTop: 8, marginBottom: 6 },
  inputBox: { borderWidth: 1.5, borderRadius: 14, marginBottom: 12 },
  multiline: { minHeight: 160, padding: 14, fontSize: 15, lineHeight: 26 },
  parseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    paddingVertical: 13,
  },
  parseBtnText: { fontWeight: '500', marginLeft: 4 },
  tip: { flexDirection: 'row', alignItems: 'center', padding: 12, marginTop: 12, gap: 6 },
  tipText: { flex: 1, fontSize: 14, lineHeight: 20 },
  resultHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  list: { borderRadius: 14, padding: 10, borderWidth: 1, minHeight: 80 },
  item: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: 'transparent' },
  check: { width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  itemName: { fontSize: 15, fontWeight: '500' },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
})