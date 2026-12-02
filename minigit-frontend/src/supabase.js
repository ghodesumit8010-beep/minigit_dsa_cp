import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const IDLE_TIMEOUT_MS = 10 * 60 * 1000 // 10 minutes inactivity timeout
const ACTIVITY_KEY = 'mg_last_activity'
const AUTH_STORAGE_KEY = 'minigit_tab_session'

export function clearTabAuthStorage() {
  try {
    window.sessionStorage.removeItem(AUTH_STORAGE_KEY)
    window.sessionStorage.removeItem(ACTIVITY_KEY)
    for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
      const key = window.sessionStorage.key(i)
      if (key && key.startsWith('mg_active_repo_')) {
        window.sessionStorage.removeItem(key)
      }
    }
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const key = window.localStorage.key(i)
      if (key && (key.startsWith('sb-') || key.startsWith('mg_active_repo_'))) {
        window.localStorage.removeItem(key)
      }
    }
  } catch {
    // ignore storage access errors
  }
}

export function touchSessionActivity() {
  try {
    window.sessionStorage.setItem(ACTIVITY_KEY, String(Date.now()))
  } catch {
    // ignore
  }
}

export function isSessionExpiredByIdle() {
  try {
    const hasSession = !!window.sessionStorage.getItem(AUTH_STORAGE_KEY)
    if (!hasSession) return false
    const raw = window.sessionStorage.getItem(ACTIVITY_KEY)
    if (!raw) return true
    const last = Number(raw)
    if (!Number.isFinite(last)) return true
    return Date.now() - last > IDLE_TIMEOUT_MS
  } catch {
    return false
  }
}

// Wipe legacy persistent tokens AND any idle-expired session before Supabase initializes
clearTabAuthStorageIfNeeded()

function clearTabAuthStorageIfNeeded() {
  try {
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const key = window.localStorage.key(i)
      if (key && (key.startsWith('sb-') || key.startsWith('mg_active_repo_'))) {
        window.localStorage.removeItem(key)
      }
    }
    if (isSessionExpiredByIdle()) {
      clearTabAuthStorage()
    }
  } catch {
    // ignore
  }
}

// Tab-scoped sessionStorage + strict idle expiry so sessions never linger after inactivity
export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: {
    storage: window.sessionStorage,
    storageKey: AUTH_STORAGE_KEY,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
})
