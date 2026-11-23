import { useState } from 'react'
import { View, Text, StyleSheet, KeyboardAvoidingView, Platform, ScrollView, TouchableOpacity } from 'react-native'
import { useRouter } from 'expo-router'
import { useAuth } from '../src/lib/auth'
import { useTheme } from '../src/theme'
import { Button } from '../src/components/Button'
import { Input, Label } from '../src/components/Input'

export default function RegisterScreen() {
  const theme = useTheme()
  const router = useRouter()
  const { signUp } = useAuth()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const submit = async () => {
    if (!email || !password) {
      setError('请输入邮箱和密码')
      return
    }
    if (password.length < 6) {
      setError('密码至少 6 位')
      return
    }
    setError('')
    setLoading(true)
    try {
      const user = await signUp(email.trim(), password, name.trim() || undefined)
      // 注册完成 → 引导（新用户未 onboarded）
      router.replace(user.onboarded ? '/(tabs)' : '/onboarding')
    } catch (e: any) {
      const msg =
        e?.message === 'EMAIL_TAKEN'
          ? '该邮箱已被注册'
          : e?.message === 'WEAK_PASSWORD'
            ? '密码强度不足'
            : '注册失败，请重试'
      setError(msg)
    } finally {
      setLoading(false)
    }
  }

  const c = theme.colors
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <TouchableOpacity onPress={() => router.back()} style={styles.back}>
          <Text style={{ color: c.primary, fontSize: 15 }}>‹ 返回</Text>
        </TouchableOpacity>

        <View style={styles.header}>
          <Text style={[styles.title, { color: c.foreground }]}>创建账号</Text>
          <Text style={[styles.subtitle, { color: c.mutedForeground }]}>开启你的专注之旅</Text>
        </View>

        <View style={styles.form}>
          {error ? (
            <View style={[styles.errorBox, { backgroundColor: `${c.error}14`, borderColor: `${c.error}33` }]}>
              <Text style={{ color: c.error, fontSize: 14, fontWeight: '500' }}>{error}</Text>
            </View>
          ) : null}

          <Label>昵称（可选）</Label>
          <Input value={name} onChangeText={setName} placeholder="你的称呼" style={styles.field} />

          <Label>邮箱</Label>
          <Input
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            style={styles.field}
          />

          <Label>密码</Label>
          <Input
            value={password}
            onChangeText={setPassword}
            placeholder="至少 6 位"
            secureTextEntry
            autoCapitalize="none"
            style={styles.field}
          />

          <Button label="注册" onPress={submit} loading={loading} style={styles.submit} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 24, justifyContent: 'center' },
  back: { position: 'absolute', top: 60, left: 20, padding: 8, zIndex: 10 },
  header: { alignItems: 'center', marginBottom: 36 },
  title: { fontSize: 22.5, fontWeight: '700', letterSpacing: -0.5 },
  subtitle: { fontSize: 15, marginTop: 6 },
  form: { width: '100%' },
  field: { marginBottom: 18 },
  submit: { marginTop: 8 },
  errorBox: { padding: 12, borderRadius: 12, marginBottom: 18, borderWidth: 1 },
})