import React from 'react'
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import { useTheme } from '../theme'

export function Label({ children }: { children: React.ReactNode }) {
  const theme = useTheme()
  return <Text style={[styles.label, { color: theme.colors.foreground }]}>{children}</Text>
}

export function Input({
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
  autoCapitalize,
  keyboardType,
  style,
}: {
  value: string
  onChangeText: (t: string) => void
  placeholder?: string
  secureTextEntry?: boolean
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters'
  keyboardType?: 'default' | 'email-address'
  style?: StyleProp<ViewStyle>
}) {
  const theme = useTheme()
  return (
    <TextInput
      accessibilityLabel={placeholder}
      textContentType={secureTextEntry ? 'password' : keyboardType === 'email-address' ? 'emailAddress' : 'none'}
      style={[
        styles.input,
        {
          backgroundColor: theme.colors.card,
          color: theme.colors.foreground,
          borderColor: theme.colors.border,
        },
        style,
      ]}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={theme.colors.mutedForeground}
      secureTextEntry={secureTextEntry}
      autoCapitalize={autoCapitalize}
      autoCorrect={false}
      keyboardType={keyboardType}
    />
  )
}

const styles = StyleSheet.create({
  label: { fontSize: 15, fontWeight: '500', marginBottom: 8, marginLeft: 2 },
  input: {
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 16,
    minHeight: 52,
    fontSize: 15,
  },
})