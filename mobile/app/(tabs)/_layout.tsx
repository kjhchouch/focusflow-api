import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAuth } from '../../src/lib/auth'
import { Redirect, Tabs } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '../../src/theme'

const ICONS: Record<string, [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap]> = {
  index: ['home', 'home-outline'],
  plan: ['calendar', 'calendar-outline'],
  garden: ['leaf', 'leaf-outline'],
  stats: ['stats-chart', 'stats-chart-outline'],
  profile: ['person', 'person-outline'],
}

export default function TabsLayout() {
  const insets = useSafeAreaInsets()
  const theme = useTheme()
  const c = theme.colors
  const { token, booting } = useAuth()
  if (booting) return null
  if (!token) return <Redirect href="/login" />

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.mutedForeground,
        tabBarStyle: {
          backgroundColor: c.card,
          borderTopColor: c.border,
          borderTopWidth: 0.5,
          height: 64 + insets.bottom,
          paddingBottom: Math.max(insets.bottom, 8),
          paddingTop: 8,
        },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '500', marginTop: 1 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: '首页',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? ICONS.index[0] : ICONS.index[1]} size={23} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="plan"
        options={{
          title: '计划',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? ICONS.plan[0] : ICONS.plan[1]} size={23} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="garden"
        options={{
          title: '花园',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? ICONS.garden[0] : ICONS.garden[1]} size={23} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="stats"
        options={{
          title: '统计',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? ICONS.stats[0] : ICONS.stats[1]} size={23} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: '我的',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? ICONS.profile[0] : ICONS.profile[1]} size={23} color={color} />
          ),
        }}
      />
    </Tabs>
  )
}
