import React from 'react'
import { View, Text, Pressable, StyleSheet } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useRouter } from 'expo-router'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import { type as typography, useTheme } from '../theme'

export function AppHeader({
  title,
  subtitle,
  onBack,
  showBack = true,
  right,
}: {
  title: string
  subtitle?: string
  onBack?: () => void
  showBack?: boolean
  right?: React.ReactNode
}) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const c = theme.colors

  const handleBack = () => {
    if (onBack) onBack()
    else if (router.canGoBack()) router.back()
  }

  return (
    <View style={[styles.wrap, { paddingTop: insets.top + 8, backgroundColor: c.background, borderBottomColor: c.border }]}>
      <View style={styles.row}>
        {showBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="返回上一页"
            onPress={handleBack}
            style={({ pressed }) => [styles.iconBtn, { backgroundColor: pressed ? c.muted : 'transparent' }]}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <MaterialCommunityIcons name="arrow-left" size={24} color={c.foreground} />
          </Pressable>
        ) : (
          <View style={styles.iconBtn} />
        )}
        <View style={styles.center}>
          <Text style={[styles.title, { color: c.foreground }]}>{title}</Text>
          {subtitle ? <Text style={[styles.sub, { color: c.mutedForeground }]}>{subtitle}</Text> : null}
        </View>
        <View style={styles.iconBtn}>{right}</View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 12,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  iconBtn: { width: 44, height: 44, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center' },
  title: { ...typography.h3, textAlign: 'center' },
  sub: { ...typography.caption, marginTop: 1, textAlign: 'center' },
})