/**
 * src/utils/api.ts
 * Thin fetch wrapper that automatically attaches the Supabase JWT to every request.
 * Always uses the live Vercel backend — localhost is NOT available on mobile.
 */
import Constants from 'expo-constants';
import { supabase } from '../lib/supabase';

export const getBaseUrl = () => {
  const extraUrl = Constants.expoConfig?.extra?.apiUrl;
  const raw = extraUrl || process.env.EXPO_PUBLIC_API_URL;
  if (raw) {
    return String(raw).replace(/\/api\/v1\/?$/, '').replace(/\/$/, '');
  }
  return 'https://admin-panel-delta-steel.vercel.app';
};

export const BASE_URL = getBaseUrl();

let tabRefreshPromise: Promise<string | null> | null = null;

export async function safeRefreshToken(): Promise<string | null> {
  if (tabRefreshPromise) {
    return tabRefreshPromise;
  }

  tabRefreshPromise = (async () => {
    try {
      if (typeof window !== 'undefined' && 'locks' in navigator) {
        const signal = typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal
          ? AbortSignal.timeout(12000)
          : undefined;
        return await (navigator as any).locks.request('torque_auth_refresh_lock', signal ? { signal } : {}, async () => {
          const { data: { session } } = await supabase.auth.getSession();
          const nowSec = Math.floor(Date.now() / 1000);
          if (session?.access_token && session.expires_at && session.expires_at - nowSec > 60) {
            return session.access_token;
          }

          const { data, error } = await Promise.race([
          supabase.auth.refreshSession(),
          new Promise<any>((resolve) => setTimeout(() => resolve({ data: { session: null }, error: new Error('timeout') }), 4000)),
        ]);
          if (error || !data.session) {
            return session?.access_token || null;
          }
          return data.session.access_token;
        });
      } else {
        const { data: { session } } = await supabase.auth.getSession();
        const nowSec = Math.floor(Date.now() / 1000);
        if (session?.access_token && session.expires_at && session.expires_at - nowSec > 60) {
          return session.access_token;
        }
        const { data, error } = await Promise.race([
          supabase.auth.refreshSession(),
          new Promise<any>((resolve) => setTimeout(() => resolve({ data: { session: null }, error: new Error('timeout') }), 4000)),
        ]);
        if (error || !data.session) {
          return session?.access_token || null;
        }
        return data.session.access_token;
      }
    } catch {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        return session?.access_token || null;
      } catch {
        return null;
      }
    } finally {
      tabRefreshPromise = null;
    }
  })();

  return tabRefreshPromise;
}

let cachedToken: string | null = null;
let cachedTokenExp = 0;
let sessionLoad: Promise<any> | null = null;

try {
  supabase.auth.getSession().then(({ data }) => {
    if (data?.session?.access_token) {
      cachedToken = data.session.access_token;
      cachedTokenExp = data.session.expires_at ?? 0;
    }
  }).catch(() => {});
  supabase.auth.onAuthStateChange((_event, session) => {
    cachedToken = session?.access_token ?? null;
    cachedTokenExp = session?.expires_at ?? 0;
  });
} catch {}

async function getValidToken(): Promise<string | null> {
  try {
    const nowSec = Math.floor(Date.now() / 1000);
    if (cachedToken && (!cachedTokenExp || cachedTokenExp - nowSec > 60)) {
      return cachedToken;
    }

    // On a cold start (e.g. right after an app update) the session is still loading
    // from storage. Without a token the request would be rejected (401) and screens
    // would show empty data, so wait longer when we have no token at all.
    if (!sessionLoad) {
      sessionLoad = supabase.auth.getSession().finally(() => { sessionLoad = null; });
    }
    const sessionRes = await Promise.race([
      sessionLoad,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), cachedToken ? 2500 : 10000)),
    ]);
    const session = (sessionRes as any)?.data?.session;
    if (!session) return cachedToken;

    cachedToken = session.access_token ?? null;
    cachedTokenExp = session.expires_at ?? 0;

    const isExpiringSoon = session.expires_at ? (session.expires_at - nowSec < 90) : false;

    if (isExpiringSoon) {
      const refreshed = await Promise.race([
        safeRefreshToken(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
      ]);
      if (refreshed) {
        cachedToken = refreshed;
        return refreshed;
      }
    }

    return cachedToken;
  } catch {
    return cachedToken;
  }
}

async function request<T = any>(method: string, path: string, body?: any, isRetry = false, timeoutMs = 25000): Promise<T> {
  let token = await getValidToken();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const config: RequestInit = { method, headers };
  if (body && method !== 'GET') {
    config.body = JSON.stringify(body);
  }

  // Trim trailing slashes from the path to avoid Next.js redirects
  const cleanPath = path.replace(/\/+(\?|$)/, '$1');
  const url = `${BASE_URL}/api/v1${cleanPath}`;

  const startedAt = Date.now();
  try {
    const response = await Promise.race([
      fetch(url, config),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Timeout after ${timeoutMs / 1000}s (${method} ${url}, auth=${token ? 'yes' : 'no'})`)), timeoutMs)
      ),
    ]);
    if (!response.ok) {
      // If 401 Unauthorized, attempt to refresh token once and retry
      if (response.status === 401 && !isRetry) {
        const refreshed = await safeRefreshToken();
        if (refreshed) {
          return request<T>(method, path, body, true, timeoutMs);
        }
      }

      // Safely read error response - read as text first then try JSON
      let errData: any = {};
      try {
        const errText = await response.text();
        try {
          errData = JSON.parse(errText);
        } catch {
          errData = { error: errText || `HTTP error! status: ${response.status}` };
        }
      } catch {
        errData = { error: `HTTP error! status: ${response.status}` };
      }
      const errorMsg = errData.error || errData.detail || errData.message || `HTTP error! status: ${response.status}`;
      throw new Error(errorMsg);
    }
    // Safely parse success response
    const responseText = await response.text();
    if (!responseText || responseText.trim() === '') {
      return {} as T;
    }
    try {
      return JSON.parse(responseText) as T;
    } catch {
      console.warn('[api] Response is not valid JSON:', responseText.substring(0, 200));
      throw new Error('Server returned invalid JSON response');
    }
  } catch (err: any) {
    const ms = Date.now() - startedAt;
    throw new Error(err?.message || `Network failed after ${ms}ms (${url})`);
  }
}

export const api = {
  get: <T = any>(path: string) => request<T>('GET', path),
  post: <T = any>(path: string, body?: any, timeoutMs?: number) => request<T>('POST', path, body, false, timeoutMs),
  put: <T = any>(path: string, body?: any) => request<T>('PUT', path, body),
  patch: <T = any>(path: string, body?: any) => request<T>('PATCH', path, body),
  delete: <T = any>(path: string, body?: any) => request<T>('DELETE', path, body),
};
