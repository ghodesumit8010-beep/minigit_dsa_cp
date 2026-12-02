import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

// Wipe any legacy persistent localStorage auth tokens from earlier versions
try {
  for (let i = window.localStorage.length - 1; i >= 0; i--) {
    const key = window.localStorage.key(i)
    if (key && (key.startsWith('sb-') || key.startsWith('mg_active_repo_'))) {
      window.localStorage.removeItem(key)
    }
  }
} catch {
  // ignore storage access errors
}

// Use tab-scoped sessionStorage so:
// 1. Sessions do NOT persist after closing the tab/browser
// 2. Logging in on one tab never auto-logs in another tab
export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: {
    storage: window.sessionStorage,
    storageKey: 'minigit_tab_session',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
})
