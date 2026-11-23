import { useEffect } from 'react'
import { useRouter } from 'expo-router'
import { View, ActivityIndicator } from 'react-native'
import { useAuth } from '../src/lib/auth'
import { useTheme } from '../src/theme'

/** 启动路由守卫：恢复会话完成后，未登录 → login，已登录 → (tabs) */
export default function Index() {
  const { token, user, booting } = useAuth()
  const router = useRouter()
  const theme = useTheme()

  useEffect(() => {
    if (booting) return
    if (!token) {
      router.replace('/login')
      return
    }
    // 已登录但未完成 onboarding → 引导
    if (user && !user.onboarded) {
      router.replace('/onboarding')
      return
    }
    router.replace('/(tabs)')
  }, [booting, token, user])

  if (booting) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.background }}>
        <ActivityIndicator color={theme.colors.primary} size="large" />
      </View>
    )
  }
  return <View style={{ flex: 1, backgroundColor: theme.colors.background }} />
}