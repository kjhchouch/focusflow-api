import React from 'react'
import {
  StyleSheet,
  Text,
  Pressable,
  ActivityIndicator,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import { useTheme } from '../theme'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

const FILLED: Variant[] = ['primary', 'danger']

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  style,
}: {
  label: string
  onPress?: () => void
  variant?: Variant
  disabled?: boolean
  loading?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const theme = useTheme()
  const c = theme.colors
  const bg: Record<Variant, string> = {
    primary: c.primary,
    secondary: 'transparent',
    ghost: 'transparent',
    danger: c.destructive,
  }
  const color: Record<Variant, string> = {
    primary: c.primaryForeground,
    secondary: c.primary,
    ghost: c.mutedForeground,
    danger: c.destructiveForeground,
  }
  const filled = FILLED.includes(variant)
  const shadow = filled ? theme.shadow.s1 : undefined

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn,
        filled && styles.filled,
        {
          backgroundColor: bg[variant],
          borderWidth: variant === 'secondary' ? 1.5 : undefined,
          borderColor: variant === 'secondary' ? c.primary : undefined,
          ...shadow,
        },
        (disabled || loading) && styles.disabled,
        pressed && !disabled && !loading && { transform: [{ scale: 0.97 }], opacity: 0.9 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={color[variant]} />
      ) : (
        <Text style={[styles.label, { color: color[variant] }]}>{label}</Text>
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  btn: {
    minHeight: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  filled: { borderRadius: 14 },
  label: { fontSize: 16, fontWeight: '600', lineHeight: 24 },
  disabled: { opacity: 0.5 },
})