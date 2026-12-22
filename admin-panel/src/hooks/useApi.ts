import { useCallback } from 'react'
import { useAuth } from '@/context/AuthContext'
import { getValidAccessToken, safeRefreshToken } from '@/lib/api'

/**
 * Returns an authenticated fetch that automatically attaches the
 * Bearer token from AuthContext to every request.
 */
export function useApi() {
  const { token, user } = useAuth()

  const apiFetch = useCallback(async (url: string, options: RequestInit = {}) => {
    const headers: Record<string, string> = {
      ...(options.headers as Record<string, string> || {}),
    }

    // Only set Content-Type for non-GET requests with a body
    if (options.body && !(options.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json'
    }

    // Always prefer a fresh session token: the one kept in memory can be expired
    let activeToken = (await getValidAccessToken()) || token
    if (!activeToken) {
      activeToken = await safeRefreshToken()
    }

    if (activeToken) {
      headers['Authorization'] = `Bearer ${activeToken}`
    }

    const expired = () =>
      new Response(JSON.stringify({ error: 'Your login has expired. Please log out, log in again, and try once more.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })
    if (!activeToken) return expired()

    const res = await fetch(url, { ...options, headers })
    if (res.status !== 401) return res
    // Token was refused: renew the login once and retry
    const fresh = await safeRefreshToken()
    if (!fresh || fresh === activeToken) return expired()
    return fetch(url, { ...options, headers: { ...headers, Authorization: `Bearer ${fresh}` } })
  }, [token, user])

  return apiFetch
}
