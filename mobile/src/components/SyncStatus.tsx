import React, { useEffect, useState } from 'react'
import { Text, TouchableOpacity } from 'react-native'
import { pendingSessionCount, pendingContinuationCount, tasksFromCache, sessionsFromCache, syncPendingSessions, syncContinuations } from '../lib/api'
import { useTheme } from '../theme'

export function SyncStatus() {
  const c = useTheme().colors
  const [count, setCount] = useState(0)
  const [cached, setCached] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    const update = async () => {
      try { const n = await pendingSessionCount() + await pendingContinuationCount(); if (active) { setCount(n); setCached(sessionsFromCache || tasksFromCache) } }
      catch { if (active) setError('本机记录读取失败，请保留应用数据并重试') }
    }
    void update()
    const timer = setInterval(() => void update(), 2000)
    return () => { active = false; clearInterval(timer) }
  }, [])
  if (!count && !cached && !error) return null
  return <TouchableOpacity accessibilityRole="button" disabled={busy} style={{ margin: 12, padding: 12, borderRadius: 10, backgroundColor: c.primary50 }} onPress={async () => {
    setBusy(true)
    try { setCount(await syncPendingSessions() + await syncContinuations()); setError('') }
    catch { setError('同步失败，记录已保存在本机') }
    finally { setBusy(false) }
  }}><Text accessibilityLiveRegion="polite" style={{ color: c.primary700, fontSize: 14 }}>{busy ? '正在同步…' : error || (count ? `${count} 条记录已存本机，将自动重试；也可点击同步` : '当前显示本机缓存，下拉刷新获取最新记录')}</Text></TouchableOpacity>
}
