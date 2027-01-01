"use client"
import React, { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { fetchApi } from '@/lib/api'

const NOTIF_CACHE_KEY = 'toque_notif_cache'
const NOTIF_TTL_MS = 30000
function readNotifCache(): any | null {
  try {
    const raw = sessionStorage.getItem(NOTIF_CACHE_KEY)
    if (!raw) return null
    const { at, data } = JSON.parse(raw)
    return Date.now() - at < NOTIF_TTL_MS ? data : null
  } catch {
    return null
  }
}
function writeNotifCache(data: any) {
  try {
    sessionStorage.setItem(NOTIF_CACHE_KEY, JSON.stringify({ at: Date.now(), data }))
  } catch {}
}

export default function Header() {
  const router = useRouter()
  const { user, permissions } = useAuth()

  // Notification state
  const [notifications, setNotifications] = useState<any[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [showNotifications, setShowNotifications] = useState(false)
  const [loadingNotifs, setLoadingNotifs] = useState(false)
  const notifRef = useRef<HTMLDivElement>(null)
  const prevCountRef = useRef<number | null>(null)
  const knownIdsRef = useRef<Set<string>>(new Set())
  const visTimeoutRef = useRef<NodeJS.Timeout | null>(null)

  // Web Audio Notification Chime (Crystal clear ding-dong)
  const playNotificationSound = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
      if (!AudioCtx) return
      const ctx = new AudioCtx()
      
      // First tone: 659.25 Hz (E5)
      const osc1 = ctx.createOscillator()
      const gain1 = ctx.createGain()
      osc1.type = 'sine'
      osc1.frequency.setValueAtTime(659.25, ctx.currentTime)
      gain1.gain.setValueAtTime(0.18, ctx.currentTime)
      gain1.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35)
      osc1.connect(gain1)
      gain1.connect(ctx.destination)
      osc1.start(ctx.currentTime)
      osc1.stop(ctx.currentTime + 0.35)

      // Second tone: 880 Hz (A5)
      const osc2 = ctx.createOscillator()
      const gain2 = ctx.createGain()
      osc2.type = 'sine'
      osc2.frequency.setValueAtTime(880, ctx.currentTime + 0.14)
      gain2.gain.setValueAtTime(0.22, ctx.currentTime + 0.14)
      gain2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6)
      osc2.connect(gain2)
      gain2.connect(ctx.destination)
      osc2.start(ctx.currentTime + 0.14)
      osc2.stop(ctx.currentTime + 0.6)
    } catch (e) {
      console.warn('Audio chime playback error:', e)
    }
  }

  const fetchNotifications = async (force = false) => {
    if (typeof window !== 'undefined' && (!navigator.onLine || document.hidden)) return
    try {
      // Reuse a result fetched in the last 30s (Header remounts on every page)
      const cachedNotifs = readNotifCache()
      let data: any
      if (!force && cachedNotifs) {
        data = cachedNotifs
      } else {
        setLoadingNotifs(true)
        data = await fetchApi('/api/v1/notifications?limit=20', {}, 1)
        writeNotifCache(data)
      }
      if (data) {
        const notifs = data.notifications || []
        const currentUnread = data.unreadCount || 0

        // Check if new unread notification arrived
        if (prevCountRef.current !== null && currentUnread > prevCountRef.current && !document.hidden) {
          playNotificationSound()
        } else if (prevCountRef.current !== null && !document.hidden) {
          // Also check if any new notification id appeared
          const hasNewId = notifs.some((n: any) => !knownIdsRef.current.has(n.id))
          if (hasNewId && currentUnread > 0) {
            playNotificationSound()
          }
        }

        prevCountRef.current = currentUnread
        knownIdsRef.current = new Set(notifs.map((n: any) => n.id))

        setNotifications(notifs)
        setUnreadCount(currentUnread)
      }
    } catch (error: any) {
      // Quietly ignore network offline errors during dev server restart or sleep
      if (error?.name !== 'AbortError') {
        console.warn('[notifications] Notification sync paused')
      }
    } finally {
      setLoadingNotifs(false)
    }
  }

  // Fetch notifications on mount, poll every 30s when active, and fetch with debounce when tab becomes visible
  useEffect(() => {
    // Show cached data at once; let page data load first before hitting the API
    if (readNotifCache()) fetchNotifications()
    const initialTimer = setTimeout(() => fetchNotifications(), 1500)
    const interval = setInterval(() => fetchNotifications(true), 30000)

    const handleVisibilityChange = () => {
      if (!document.hidden && typeof navigator !== 'undefined' && navigator.onLine) {
        // Debounce slightly to allow network stack and session sync to settle
        if (visTimeoutRef.current) clearTimeout(visTimeoutRef.current)
        visTimeoutRef.current = setTimeout(() => {
          fetchNotifications()
        }, 3000)
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      clearInterval(interval)
      clearTimeout(initialTimer)
      if (visTimeoutRef.current) clearTimeout(visTimeoutRef.current)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setShowNotifications(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleBellClick = () => {
    setShowNotifications(!showNotifications)
    if (!showNotifications) fetchNotifications()
  }

  const markAsRead = async (id: string) => {
    try {
      await fetchApi(`/api/v1/notifications/${id}`, { method: 'PATCH' })
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, isRead: true } : n))
      setUnreadCount(prev => Math.max(0, prev - 1))
    } catch (err) {
      console.error('Failed to mark notification as read:', err)
    }
  }

  const markAllAsRead = async () => {
    try {
      await fetchApi('/api/v1/notifications/read-all', { method: 'PATCH' })
      setNotifications(prev => prev.map(n => ({ ...n, isRead: true })))
      setUnreadCount(0)
    } catch (err) {
      console.error('Failed to mark all as read:', err)
    }
  }

  const getNotifIcon = (type: string) => {
    switch (type) {
      case 'success': return '✅'
      case 'warning': return '⚠️'
      case 'error': return '❌'
      case 'action': return '🔔'
      default: return 'ℹ️'
    }
  }

  const timeAgo = (date: string) => {
    const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000)
    if (seconds < 60) return 'Just now'
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`
    return `${Math.floor(seconds / 86400)}d ago`
  }

  const handleLogout = async () => {
    try {
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('torque_explicit_logout', 'true')
        try { localStorage.removeItem('toque_user_profile') } catch {}
      }
      await supabase.auth.signOut()
      router.push('/login')
    } catch (error) {
      console.error('Error logging out:', error)
    }
  }

  return (
    <header className="h-16 bg-white border-b border-gray-200 flex items-center justify-between px-4 md:px-8 z-20">
      <div className="flex items-center gap-4 flex-1">
        {/* Spacer for hamburger on mobile */}
        <div className="w-10 md:hidden"></div>
        <div className="relative w-full max-w-md hidden md:block">
          <input 
            type="text" 
            placeholder="Search policies, leads..." 
            className="w-full bg-gray-50 border border-gray-200 rounded-xl py-2 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
          />
        </div>
      </div>

      <div className="flex items-center gap-2 md:gap-4">
        {/* Notification Bell */}
        <div className="relative" ref={notifRef}>
          <button 
            onClick={handleBellClick}
            className="p-2 text-gray-500 hover:bg-gray-100 rounded-lg transition-colors relative"
          >
            🔔
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] bg-red-500 rounded-full border-2 border-white flex items-center justify-center text-[9px] font-black text-white px-1">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {/* Notification Dropdown */}
          {showNotifications && (
            <div className="absolute right-0 top-full mt-2 w-80 md:w-96 bg-white border border-gray-200 rounded-2xl shadow-2xl z-50 overflow-hidden">
              {/* Header */}
              <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
                <div>
                  <h3 className="font-bold text-gray-900 text-sm">Notifications</h3>
                  {unreadCount > 0 && (
                    <p className="text-[10px] text-gray-500">{unreadCount} unread</p>
                  )}
                </div>
                {unreadCount > 0 && (
                  <button 
                    onClick={markAllAsRead}
                    className="text-[10px] font-bold text-blue-600 hover:text-blue-700 px-2 py-1 hover:bg-blue-50 rounded-lg transition-all"
                  >
                    Mark all read
                  </button>
                )}
              </div>

              {/* Notification List */}
              <div className="max-h-80 overflow-y-auto">
                {loadingNotifs && notifications.length === 0 ? (
                  <div className="py-10 text-center">
                    <div className="animate-spin w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full mx-auto mb-2" />
                    <p className="text-xs text-gray-400">Loading...</p>
                  </div>
                ) : notifications.length === 0 ? (
                  <div className="py-10 text-center">
                    <p className="text-2xl mb-2">🔕</p>
                    <p className="text-xs text-gray-400 font-medium">No notifications yet</p>
                  </div>
                ) : (
                  notifications.map(notif => (
                    <div 
                      key={notif.id}
                      onClick={() => {
                        if (!notif.isRead) markAsRead(notif.id)
                        setShowNotifications(false)

                        const roleName = (typeof user?.role === 'string' ? user.role : user?.role?.name || '').toUpperCase()
                        const isManagerOrAdmin = roleName.includes('MANAGER') || roleName.includes('ADMIN')
                        const searchParam = notif.data?.vehicleNo || notif.data?.clientName || ''

                        // 1. Policy Submission / Review / Revert / Approval
                        if (
                          notif.type === 'policy_submission' || 
                          notif.title?.includes('Policy Submission') || 
                          notif.title?.includes('Policy Approved') || 
                          notif.title?.includes('Policy Reverted')
                        ) {
                          if (isManagerOrAdmin || (permissions.includes('policy.approve') && notif.title?.includes('Policy Submission'))) {
                            router.push(`/manager/documents?search=${encodeURIComponent(searchParam)}`)
                          } else {
                            router.push(`/leads?search=${encodeURIComponent(searchParam)}`)
                          }
                        } else if (notif.entityType === 'hisab') {
                          router.push('/daily-accounts')
                        } else if (notif.entityType === 'DataChangeRequest' || notif.title?.includes('Agent Approval') || notif.title?.includes('Agent')) {
                          router.push('/data')
                        } else if ((notif.entityType === 'Lead' || notif.entityType === 'lead') && (notif.entityId || notif.data?.leadId)) {
                          router.push(`/leads?search=${encodeURIComponent(searchParam)}`)
                        } else {
                          router.push('/leads')
                        }
                      }}
                      className={`px-4 py-3 border-b border-gray-50 hover:bg-gray-50/50 transition-colors cursor-pointer ${
                        !notif.isRead ? 'bg-blue-50/30' : ''
                      }`}
                    >
                      <div className="flex gap-3">
                        <span className="text-lg mt-0.5 shrink-0">{getNotifIcon(notif.type)}</span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className={`text-xs font-bold truncate ${!notif.isRead ? 'text-gray-900' : 'text-gray-600'}`}>
                              {notif.title}
                            </p>
                            {!notif.isRead && (
                              <span className="w-2 h-2 bg-blue-500 rounded-full shrink-0" />
                            )}
                          </div>
                          <p className="text-[11px] text-gray-500 mt-0.5 line-clamp-2">{notif.body}</p>
                          <p className="text-[10px] text-gray-400 mt-1 font-medium">{timeAgo(notif.createdAt)}</p>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <div className="h-8 w-px bg-gray-200 mx-1 hidden md:block"></div>
        <div className="flex items-center gap-2 md:gap-4">
          {user?.isActive === false && (
            <span className="px-2.5 py-1 bg-amber-50 text-amber-700 text-[10px] font-black uppercase tracking-wider border border-amber-200 rounded-xl animate-pulse flex items-center gap-1 shrink-0">
              ⏳ Pending Approval
            </span>
          )}
          <button 
            onClick={() => router.push('/settings')}
            title="Edit Profile & Settings"
            className="flex items-center gap-2 p-1 pr-3 hover:bg-gray-100 rounded-full transition-colors cursor-pointer"
          >
            <div className="w-8 h-8 rounded-full bg-red-600 flex items-center justify-center text-white font-bold text-sm shadow-sm">
              {user?.fullName?.charAt(0) || '👤'}
            </div>
            <span className="text-sm font-semibold text-gray-700 hidden sm:inline hover:text-blue-600 transition-colors">{user?.fullName || 'User'}</span>
          </button>
          <button 
            onClick={handleLogout}
            className="text-sm font-semibold text-red-600 hover:text-red-700 px-2 md:px-3 py-1 hover:bg-red-50 rounded-lg transition-all"
          >
            Logout
          </button>
        </div>
      </div>
    </header>
  )
}
