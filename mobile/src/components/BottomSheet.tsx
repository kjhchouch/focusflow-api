import React, { useEffect, useRef } from 'react'
import { Modal, View, StyleSheet, Animated, PanResponder, Pressable, Easing, KeyboardAvoidingView, Platform, ScrollView, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '../theme'

/** Safe-area and keyboard-aware sheet with a scrollable body and drag handle. */
export default function BottomSheet({
  visible,
  onClose,
  children,
  maxHeightRatio = 0.7,
}: {
  visible: boolean
  onClose: () => void
  children: React.ReactNode
  maxHeightRatio?: number
}) {
  const { height: screenHeight } = useWindowDimensions()
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const c = theme.colors

  const REST_OFFSET = Math.max(12, insets.bottom)
  const START_OFFSET = REST_OFFSET

  const translateY = useRef(new Animated.Value(START_OFFSET)).current
  const scale = useRef(new Animated.Value(0.92)).current
  const sheetOpacity = useRef(new Animated.Value(0)).current
  const backdropOpacity = useRef(new Animated.Value(0)).current

  useEffect(() => {
    if (visible) {
      translateY.setValue(START_OFFSET)
      scale.setValue(0.92)
      sheetOpacity.setValue(0)
      backdropOpacity.setValue(0)
      Animated.parallel([
        // 欠阻尼 spring：过冲后回弹一两次，回弹感明显
        Animated.spring(translateY, {
          toValue: 0,
          damping: 11,
          stiffness: 210,
          mass: 1,
          useNativeDriver: true,
        }),
        Animated.spring(scale, {
          toValue: 1,
          damping: 11,
          stiffness: 210,
          mass: 1,
          useNativeDriver: true,
        }),
        Animated.timing(sheetOpacity, { toValue: 1, duration: 180, useNativeDriver: true }),
        Animated.timing(backdropOpacity, { toValue: 1, duration: 250, useNativeDriver: true }),
      ]).start()
    } else {
      Animated.parallel([
        Animated.timing(translateY, {
          toValue: START_OFFSET,
          duration: 320,
          easing: Easing.bezier(0.2, 0.8, 0.2, 1),
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 0.92,
          duration: 320,
          easing: Easing.bezier(0.2, 0.8, 0.2, 1),
          useNativeDriver: true,
        }),
        Animated.timing(sheetOpacity, { toValue: 0, duration: 150, useNativeDriver: true }),
        Animated.timing(backdropOpacity, { toValue: 0, duration: 150, useNativeDriver: true }),
      ]).start()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible])

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 0 && g.dy > Math.abs(g.dx),
      onPanResponderMove: (_, g) => {
        if (g.dy > 0) translateY.setValue(g.dy)
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > 80) {
          Animated.timing(translateY, {
            toValue: START_OFFSET,
            duration: 320,
            easing: Easing.bezier(0.2, 0.8, 0.2, 1),
            useNativeDriver: true,
          }).start()
          onClose()
        } else {
          Animated.spring(translateY, { toValue: 0, damping: 11, stiffness: 210, mass: 1, useNativeDriver: true }).start()
        }
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ).current

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.root, { paddingBottom: REST_OFFSET }]}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: backdropOpacity }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>
        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: c.card,
              opacity: sheetOpacity,
              transform: [{ translateY }, { scale }],
              paddingBottom: 24,
              borderTopColor: c.border,
            },
          ]}
        >
          <View {...pan.panHandlers} style={styles.grip}>
            <View style={[styles.handle, { backgroundColor: c.neutral400 }]} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 8 }} style={{ maxHeight: screenHeight * maxHeightRatio }}>{children}</ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 8,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: -6 },
    elevation: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  grip: { alignItems: 'center', paddingVertical: 10 },
  handle: { width: 36, height: 4, borderRadius: 2 },
})
