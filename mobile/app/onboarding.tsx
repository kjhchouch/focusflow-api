import { useState } from 'react'
import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useRouter } from 'expo-router'
import { useAuth } from '../src/lib/auth'
import { useTheme } from '../src/theme'
import { Button } from '../src/components/Button'
import { apiUpdatePlan } from '../src/lib/api'

const QUESTIONS = [
  {
    question: '你通常能连续专注多长时间？',
    options: ['少于5分钟', '5-10分钟', '10-20分钟', '20-35分钟', '超过35分钟'],
  },
  {
    question: '你每天有几个不被打扰的时间段？',
    options: ['几乎没有', '1-2个', '3-4个', '5个以上'],
  },
  {
    question: '专注时最容易被打断的原因？',
    options: ['手机通知', '环境噪音', '脑中杂念', '身体疲劳'],
  },
  {
    question: '你对专注训练的最大期望？',
    options: ['提升效率', '减少焦虑', '养成习惯', '深度工作'],
  },
  {
    question: '你更喜欢哪种工作节奏？',
    options: ['短频快（多次短专注）', '深度沉浸（少次长专注）', '灵活混合'],
  },
]

// 3 个问题无布局映射，直接映射到 plan 字段
function derivePlan(answers: string[]) {
  const lengthMap: Record<string, number> = {
    '少于5分钟': 5, '5-10分钟': 5, '10-20分钟': 10, '20-35分钟': 25, '超过35分钟': 35,
  }
  const countMap: Record<string, number> = {
    '几乎没有': 1, '1-2个': 2, '3-4个': 3, '5个以上': 5,
  }
  const rateMap: Record<string, number> = {
    '养成习惯': 60, '减少焦虑': 70, '提升效率': 75, '深度工作': 80,
  }
  const blockLength = lengthMap[answers[0]] || 25
  const blockCount = countMap[answers[1]] || 3
  const targetRate = rateMap[answers[3]] || 70
  return { blockLength, blockCount, targetRate, why: `建议从 ${blockLength} 分钟专注块开始，每日 ${blockCount} 块。` }
}

// 4 步：欢迎 → 隐私 → 评估 → 计划
const WELCOME_TEXT = '专注当下，慢慢生长。用番茄钟 + 森林花园，养成你的专注习惯。'

export default function OnboardingScreen() {
  const insets = useSafeAreaInsets()
  const [error, setError] = useState('')
  const theme = useTheme()
  const router = useRouter()
  const { setOnboarded } = useAuth()
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<string[]>([])
  const [saving, setSaving] = useState(false)

  const c = theme.colors

  // 步骤：0 欢迎、1 隐私、2..(2+N-1) 问卷、问卷结束后自动保存进计划页
  const LAST_QUESTION = 2 + QUESTIONS.length - 1

  const pick = (opt: string) => {
    const idx = step - 2
    const next = [...answers]
    next[idx] = opt
    setAnswers(next)
    if (step >= LAST_QUESTION) {
      setStep(999) // 计划页
      setError('')
    } else {
      setStep(step + 1)
    }
  }

  const runPlan = async (ans: string[]) => {
    setSaving(true); setError('')
    const { blockLength, blockCount, targetRate, why } = derivePlan(ans)
    try {
      await apiUpdatePlan({
        plan: { blockLength, blockCount, targetRate },
        onboardingAnswers: ans,
        onboarded: true,
      })
      setOnboarded(true)
      router.replace('/(tabs)')
    } catch (e: any) {
      setError('保存失败，请检查网络后重试，问卷答案已保留。')
    } finally {
      setSaving(false)
    }
  }

  // 渲染主体
  return (
    <View style={{ flex: 1, backgroundColor: c.background, paddingTop: insets.top + 12 }}>
      <ScrollView contentContainerStyle={styles.body}>

        {/* 欢迎 */}
        {step === 0 && (
          <>
            <View style={styles.hero}>
              <View style={[styles.illo, { backgroundColor: c.primary50, ...theme.shadow.s2 }]}>
                <Text style={{ fontSize: 48.5 }}>🌱</Text>
              </View>
              <Text style={[styles.h1, { color: c.foreground }]}>渐专注</Text>
              <Text style={[styles.bodyText, { color: c.mutedForeground }]}>{WELCOME_TEXT}</Text>
            </View>
            <Button label="开始" onPress={() => setStep(1)} style={styles.spacing} />
          </>
        )}

        {/* 隐私 */}
        {step === 1 && (
          <>
            <View style={styles.step}>
              <Text style={[styles.h2, { color: c.foreground }]}>关于你的数据</Text>
              <Text style={[styles.bodyText, { color: c.mutedForeground }]}>
                我们仅在本地 + 后端安全存储你的任务、专注记录与目标数据，用于跨设备同步。你的 AI
                拆解请求会将任务内容发送到服务端配置的 AI 服务。请避免输入敏感信息。
              </Text>
            </View>
            <Button label="继续" onPress={() => setStep(2)} style={styles.spacing} />
          </>
        )}

        {/* 评估问卷 */}
        {step >= 2 && step <= LAST_QUESTION && (
          <View>
            <View style={styles.progressRow}>
              <Text style={[styles.progress, { color: c.mutedForeground }]}>
                第 {step - 1} / {QUESTIONS.length} 题
              </Text>
              <Text style={[styles.progressPct, { color: c.primary }]}>
                {Math.round(((step - 2) / QUESTIONS.length) * 100)}%
              </Text>
            </View>
            <View style={[styles.progressBar, { backgroundColor: c.muted }]}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${((step - 2) / QUESTIONS.length) * 100}%`, backgroundColor: c.primary },
                ]}
              />
            </View>
            <Text style={[styles.h2, { color: c.foreground, marginBottom: 20, marginTop: 20 }]}>
              {QUESTIONS[step - 2].question}
            </Text>
            {QUESTIONS[step - 2].options.map((opt) => (
              <Pressable
                key={opt}
                style={({ pressed }) => [
                  styles.option,
                  { backgroundColor: c.card, borderColor: c.border, ...theme.shadow.s1 },
                  pressed && { transform: [{ scale: 0.98 }], opacity: 0.9 },
                ]}
                onPress={() => pick(opt)}
              >
                <View style={[styles.optionRing, { borderColor: c.primary }]} />
                <Text style={[styles.optionText, { color: c.foreground }]}>{opt}</Text>
              </Pressable>
            ))}
          </View>
        )}

        {/* 计划结果 */}
        {step >= 999 && (
          <View style={styles.center}>
            <Text style={[styles.h2, { color: c.foreground, marginBottom: 12 }]}>方案已生成</Text>
            <Text style={{ color: c.mutedForeground, textAlign: 'center' }}>
              {derivePlan(answers).why}
            </Text>
            {!!error && <Text style={{ color: c.error, marginTop: 12 }}>{error}</Text>}
            <Button label="保存计划并开始" loading={saving} onPress={() => void runPlan(answers)} style={{ marginTop: 20 }} />
            <Button label="重新选择" variant="secondary" disabled={saving} onPress={() => { setStep(2); setAnswers([]); setError('') }} style={{ marginTop: 12 }} />
          </View>
        )}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  body: { padding: 24, paddingBottom: 60 },
  hero: { alignItems: 'center', marginBottom: 32 },
  illo: { width: 160, height: 160, borderRadius: 80, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  h1: { fontSize: 24.5, fontWeight: '700', letterSpacing: -0.5 },
  h2: { fontSize: 18, fontWeight: '600', letterSpacing: -0.3 },
  bodyText: { fontSize: 15, lineHeight: 26, marginTop: 10, textAlign: 'center', maxWidth: 300 },
  step: { marginBottom: 32 },
  progressRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 },
  progress: { fontSize: 14, marginBottom: 8 },
  progressPct: { fontSize: 14, fontWeight: '600', marginBottom: 8, fontVariant: ['tabular-nums'] },
  progressBar: { height: 6, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 2,
    paddingHorizontal: 16,
    minHeight: 54,
    marginBottom: 12,
  },
  optionRing: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    marginRight: 12,
  },
  optionText: { fontSize: 15, fontWeight: '500' },
  spacing: { marginTop: 16 },
  center: { alignItems: 'center', paddingTop: 80, minHeight: 300 },
})