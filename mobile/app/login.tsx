import { useState } from 'react'
import { View, Text, StyleSheet, KeyboardAvoidingView, Platform, ScrollView } from 'react-native'
import { useRouter } from 'expo-router'
import { useAuth } from '../src/lib/auth'
import { useTheme } from '../src/theme'
import { Button } from '../src/components/Button'
import { Input, Label } from '../src/components/Input'

export default function LoginScreen() {
  const theme = useTheme()
  const router = useRouter()
  const { signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const submit = async () => {
    if (!email || !password) {
      setError('请输入邮箱和密码')
      return
    }
    setError('')
    setLoading(true)
    try {
      const user = await signIn(email.trim(), password)
      router.replace(user.onboarded ? '/(tabs)' : '/onboarding')
    } catch (e: any) {
      const msg =
        e?.message === 'INVALID_CREDENTIALS'
          ? '邮箱或密码错误'
          : '登录失败，请检查网络或账号'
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
        <View style={styles.brand}>
          <View style={[styles.logo, { backgroundColor: c.primary100, ...theme.shadow.s2 }]}>
            <Text style={[styles.logoText, { color: c.primary700 }]}>🌿</Text>
          </View>
          <Text style={[styles.title, { color: c.foreground }]}>渐专注</Text>
          <Text style={[styles.subtitle, { color: c.mutedForeground }]}>
            专注当下，慢慢生长
          </Text>
        </View>

        <View style={styles.form}>
          {error ? (
            <View style={[styles.errorBox, { backgroundColor: `${c.error}14`, borderColor: `${c.error}33` }]}>
              <Text style={{ color: c.error, fontSize: 14, fontWeight: '500' }}>{error}</Text>
            </View>
          ) : null}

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

          <Button label="登录" onPress={submit} loading={loading} style={styles.submit} />
        </View>

        <View style={styles.footer}>
          <Text style={{ color: c.mutedForeground }}>还没有账号？</Text>
          <Text
            style={{ color: c.primary, fontWeight: '600', marginLeft: 4 }}
            onPress={() => router.push('/register')}
          >
            去注册
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 24, justifyContent: 'center' },
  brand: { alignItems: 'center', marginBottom: 40 },
  logo: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  logoText: { fontSize: 32.5 },
  title: { fontSize: 22.5, fontWeight: '700', letterSpacing: -0.5 },
  subtitle: { fontSize: 15, marginTop: 6 },
  form: { width: '100%' },
  field: { marginBottom: 18 },
  submit: { marginTop: 8 },
  errorBox: { padding: 12, borderRadius: 12, marginBottom: 18, borderWidth: 1, flexDirection: 'row', alignItems: 'flex-start' },
  footer: { flexDirection: 'row', justifyContent: 'center', marginTop: 32 },
})