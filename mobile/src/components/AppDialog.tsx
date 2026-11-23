import React from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '../theme'

export type DialogAction = {
  label: string
  onPress: () => void
  variant?: 'primary' | 'secondary' | 'destructive' | 'cancel'
}

/** A theme-aware confirmation that remains usable with long text and large system fonts. */
export function AppDialog({ visible, title, message, actions, onClose }: {
  visible: boolean
  title: string
  message: string
  actions: DialogAction[]
  onClose: () => void
}) {
  const c = useTheme().colors
  const insets = useSafeAreaInsets()
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.overlay, { paddingTop: Math.max(insets.top, 24), paddingBottom: Math.max(insets.bottom, 24) }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="关闭提示" style={StyleSheet.absoluteFill} onPress={onClose} />
        <View accessibilityViewIsModal style={[styles.card, { backgroundColor: c.card }]}>
          <ScrollView bounces={false} contentContainerStyle={styles.content}>
            <View style={[styles.icon, { backgroundColor: c.primary50 }]}>
              <MaterialCommunityIcons name="leaf" size={24} color={c.primary} />
            </View>
            <Text accessibilityRole="header" style={[styles.title, { color: c.foreground }]}>{title}</Text>
            <Text style={[styles.message, { color: c.mutedForeground }]}>{message}</Text>
            <View style={styles.actions}>
              {actions.map((action, index) => {
                const variant = action.variant ?? (index === 0 ? 'primary' : 'secondary')
                const filled = variant === 'primary' || variant === 'destructive'
                const backgroundColor = variant === 'primary' ? c.primary : variant === 'destructive' ? c.destructive : variant === 'secondary' ? c.muted : 'transparent'
                const color = variant === 'primary' ? c.primaryForeground : variant === 'destructive' ? c.destructiveForeground : variant === 'cancel' ? c.mutedForeground : c.foreground
                return (
                  <Pressable key={`${action.label}-${index}`} accessibilityRole="button" onPress={action.onPress}
                    style={({ pressed }) => [styles.action, { backgroundColor, opacity: pressed ? 0.78 : 1 }]}>
                    <Text style={[styles.actionText, { color, fontWeight: filled ? '600' : '500' }]}>{action.label}</Text>
                  </Pressable>
                )
              })}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24, backgroundColor: 'rgba(10, 26, 16, 0.62)' },
  card: { width: '100%', maxWidth: 360, maxHeight: '100%', borderRadius: 24, overflow: 'hidden', elevation: 12 },
  content: { padding: 24 },
  icon: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  title: { fontSize: 20, lineHeight: 29, fontWeight: '700' },
  message: { fontSize: 15, lineHeight: 23, marginTop: 8 },
  actions: { gap: 8, marginTop: 24 },
  action: { minHeight: 48, borderRadius: 14, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 11 },
  actionText: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
})
