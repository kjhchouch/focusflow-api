import React from 'react'
import { View, Text, StyleSheet } from 'react-native'
import { useTheme } from '../theme'

export function EmptyState({
  icon = '🌱',
  title,
  description,
}: {
  icon?: string
  title: string
  description?: string
}) {
  const theme = useTheme()
  const c = theme.colors
  return (
    <View style={styles.wrap}>
      <View style={[styles.illo, { backgroundColor: c.primary50 }]}>
        <Text style={{ fontSize: 35.5 }}>{icon}</Text>
      </View>
      <Text style={[styles.title, { color: c.foreground }]}>{title}</Text>
      {description ? <Text style={[styles.desc, { color: c.mutedForeground }]}>{description}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 20 },
  illo: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  title: { fontSize: 14.5, fontWeight: '600' },
  desc: { fontSize: 14, textAlign: 'center', marginTop: 6, lineHeight: 20 },
})