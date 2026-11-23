import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { AuthProvider } from '../src/lib/auth'
import { ThemeProvider, useTheme } from '../src/theme'
import { SafeAreaProvider } from 'react-native-safe-area-context'

export default function RootLayout() {
  return <ThemeProvider><RootContent /></ThemeProvider>
}

function RootContent() {
  const theme = useTheme()
  return (
    <>
      <SafeAreaProvider>
        <AuthProvider>
          <StatusBar style={theme.dark ? 'light' : 'dark'} />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: theme.colors.background },
            }}
          >
            {/* 鉴权与引导 */}
            <Stack.Screen name="index" />
            <Stack.Screen name="login" />
            <Stack.Screen name="register" />
            <Stack.Screen name="onboarding" />
            {/* 主 Tab */}
            <Stack.Screen name="(tabs)" />
            {/* 子页面 */}
            <Stack.Screen name="focus/[task]" options={{ presentation: 'fullScreenModal' }} />
            <Stack.Screen name="goals" />
            <Stack.Screen name="import" />
            <Stack.Screen name="templates" />
          </Stack>
        </AuthProvider>
      </SafeAreaProvider>
    </>
  )
}