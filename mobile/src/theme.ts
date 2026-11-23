/* ============================================================
   FocusFlow 设计系统（Forest Healing）— 由 tokens.css v2.0 固化为 TS
   Brand prefix: gf / colors / spacing / radius / shadow / typography
   ============================================================ */

export const palette = {
  primary50: '#EDF5EF',
  primary100: '#D9EBDB',
  primary200: '#B3D7B7',
  primary300: '#8DC393',
  primary400: '#6DAF75',
  primary500: '#4A7C59',
  primary600: '#3D6A4A',
  primary700: '#2F5D3F',
  primary800: '#234A32',
  primary900: '#1A3725',

  neutral0: '#FFFFFF',
  neutral50: '#FAFAF8',
  neutral100: '#F5F5F2',
  neutral200: '#EDEDE8',
  neutral300: '#E5E5E5',
  neutral400: '#C5C5C5',
  neutral500: '#A0A0A0',
  neutral600: '#8A8A8A',
  neutral700: '#5A5A5A',
  neutral800: '#3A3A3A',
  neutral900: '#2D2D2D',

  sun: '#F2C94C',
  sky: '#5B8DB8',
  sakura: '#E8A0BF',
} as const

export type Palette = typeof palette

export const spacing = {
  s1: 4,
  s2: 8,
  s3: 12,
  s4: 16,
  s5: 20,
  s6: 24,
  s7: 32,
  s8: 48,
} as const

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 9999,
} as const

export const font = {
  display: 'System',
  sans: 'System',
  mono: 'monospace',
} as const

/* ============================================================
   移动端排版：页面标题、区块标题、正文与辅助信息保持清晰层级。
   字体保留系统缩放，数字使用等宽字形，避免计时跳动。
   ============================================================ */
export const type = {
  display: { fontSize: 28, fontWeight: '700', lineHeight: 38, letterSpacing: -0.4 },
  h1: { fontSize: 24, fontWeight: '700', lineHeight: 34, letterSpacing: -0.3 },
  h2: { fontSize: 18, fontWeight: '600', lineHeight: 27, letterSpacing: -0.2 },
  h3: { fontSize: 16, fontWeight: '600', lineHeight: 24 },
  body: { fontSize: 16, fontWeight: '400', lineHeight: 24 },
  caption: { fontSize: 14, fontWeight: '400', lineHeight: 21 },
  small: { fontSize: 12, fontWeight: '400', lineHeight: 18 },
} as const

export type TypePreset = typeof type

export type Theme = {
  dark: boolean
  colors: {
    background: string
    foreground: string
    card: string
    cardForeground: string
    popover: string
    popoverForeground: string
    muted: string
    mutedForeground: string
    border: string
    input: string
    ring: string
    destructive: string
    destructiveForeground: string
    primary: string
    primaryForeground: string
    primary50: string
    primary100: string
    primary200: string
    primary300: string
    primary600: string
    primary700: string
    neutral400: string
    sun: string
    sunForeground: string
    sky: string
    skyForeground: string
    sakura: string
    success: string
    warning: string
    error: string
    info: string
  }
  spacing: typeof spacing
  radius: typeof radius
  font: typeof font
  type: TypePreset
  shadow: {
    s1: object
    s2: object
    s3: object
  }
}

export const light: Theme = {
  dark: false,
  colors: {
    background: palette.neutral50,
    foreground: palette.neutral900,
    card: palette.neutral0,
    cardForeground: palette.neutral900,
    popover: palette.neutral0,
    popoverForeground: palette.neutral900,
    muted: palette.neutral200,
    mutedForeground: palette.neutral600,
    border: palette.neutral300,
    input: palette.neutral300,
    ring: palette.primary500,
    destructive: '#EB5757',
    destructiveForeground: '#FFFFFF',
    primary: palette.primary500,
    primaryForeground: '#FFFFFF',
    primary50: palette.primary50,
    primary100: palette.primary100,
    primary200: palette.primary200,
    primary300: palette.primary300,
    primary600: palette.primary600,
    primary700: palette.primary700,
    neutral400: palette.neutral400,
    sun: palette.sun,
    sunForeground: '#2D2D2D',
    sky: palette.sky,
    skyForeground: '#FFFFFF',
    sakura: palette.sakura,
    success: '#6BBF59',
    warning: '#F2994A',
    error: '#EB5757',
    info: palette.sky,
  },
  spacing,
  radius,
  font,
  type,
  shadow: {
    s1: { shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
    s2: { shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 16, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
    s3: { shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: -4 }, elevation: -2 },
  },
}

export const dark: Theme = {
  ...light,
  dark: true,
  colors: {
    ...light.colors,
    background: '#1A1D18',
    foreground: '#EDEBE5',
    card: '#242720',
    cardForeground: '#EDEBE5',
    popover: '#242720',
    popoverForeground: '#EDEBE5',
    muted: '#2E312A',
    mutedForeground: '#9A9788',
    border: '#3A3D34',
    input: '#3A3D34',
    ring: palette.primary400,
    destructive: '#D48787',
    destructiveForeground: '#1A1D18',
    primary: palette.primary400,
    primaryForeground: '#1A1D18',
    // 深色下的绿色系覆盖：卡片浅底/边框/文字亮度与深色背景协调
    primary50: '#232923',
    primary100: '#2C352C',
    primary200: '#37443A',
    primary300: '#4E6B57',
    primary600: '#7FB889',
    primary700: '#9BCBA4',
    neutral400: '#5A5A5A',
  },
  shadow: {
    s1: { shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
    s2: { shadowColor: '#000', shadowOpacity: 0.16, shadowRadius: 16, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
    s3: { shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 16, shadowOffset: { width: 0, height: -4 }, elevation: -3 },
  },
}

/* ============================================================
   主题偏好：light | dark，由「我的 → 深色模式」开关控制并持久化
   ============================================================ */
import AsyncStorage from '@react-native-async-storage/async-storage'
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react'
export type ThemePreference = 'light' | 'dark'
const THEME_KEY = 'gf-theme'

type ThemePreferenceValue = {
  preference: ThemePreference
  setPreference: (p: ThemePreference) => void
}

const ThemePreferenceContext = createContext<ThemePreferenceValue>({
  preference: 'light',
  setPreference: () => {},
})

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>('light')

  useEffect(() => {
    AsyncStorage.getItem(THEME_KEY)
      .then((raw) => {
        if (raw === 'dark' || raw === 'light') setPreferenceState(raw)
      })
      .catch(() => {})
  }, [])

  const value = useMemo<ThemePreferenceValue>(
    () => ({
      preference,
      setPreference: (p) => {
        setPreferenceState(p)
        AsyncStorage.setItem(THEME_KEY, p).catch(() => {})
      },
    }),
    [preference],
  )

  return React.createElement(ThemePreferenceContext.Provider, { value }, children)
}

export function useThemePreference(): ThemePreferenceValue {
  return useContext(ThemePreferenceContext)
}

/** Hook：按用户偏好返回主题 */
export function useTheme(): Theme {
  const { preference } = useThemePreference()
  return preference === 'dark' ? dark : light
}