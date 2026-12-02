import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../supabase.js'
import { getMe, getRepos, postSignup, createRepo as apiCreateRepo, deleteRepo as apiDeleteRepo, setActiveRepoId as syncApiRepoId } from '../api.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [repos, setRepos] = useState([])
  const [activeRepoId, setActiveRepoIdState] = useState('')
  const [authLoading, setAuthLoading] = useState(true)
  const [reposLoading, setReposLoading] = useState(false)
  const [repoError, setRepoError] = useState('')
  const loadedUserIdRef = useRef('')

  const selectRepo = useCallback((id, userId) => {
    setActiveRepoIdState(id || '')
    syncApiRepoId(id || '')
    const uid = userId || session?.user?.id
    if (uid && id) {
      sessionStorage.setItem(`mg_active_repo_${uid}`, id)
    }
    window.dispatchEvent(new CustomEvent('minigit-updated'))
  }, [session?.user?.id])

  const loadUserAndRepos = useCallback(async (activeSession, { silent = false } = {}) => {
    if (!activeSession?.user) {
      setProfile(null)
      setRepos([])
      setActiveRepoIdState('')
      syncApiRepoId('')
      setRepoError('')
      return
    }

    if (!silent) setReposLoading(true)
    setRepoError('')
    try {
      const [meData, reposData] = await Promise.all([getMe(), getRepos()])
      setProfile(meData)
      const list = reposData.repos || []
      setRepos(list)

      const savedId = sessionStorage.getItem(`mg_active_repo_${activeSession.user.id}`)
      const validSaved = list.find((r) => r.id === savedId)
      const chosenId = validSaved ? validSaved.id : (list[0]?.id || '')
      setActiveRepoIdState(chosenId)
      syncApiRepoId(chosenId)
      if (chosenId) {
        sessionStorage.setItem(`mg_active_repo_${activeSession.user.id}`, chosenId)
      }
    } catch (err) {
      setRepoError(err.message || 'Failed to load user repositories')
    } finally {
      if (!silent) setReposLoading(false)
    }
  }, [])

  useEffect(() => {
    let mounted = true
    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return
      const sess = data?.session || null
      setSession(sess)
      if (sess?.user?.id) {
        loadedUserIdRef.current = sess.user.id
        await loadUserAndRepos(sess)
      }
      if (mounted) setAuthLoading(false)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return
      if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') {
        if (nextSession) setSession(nextSession)
        return
      }
      setSession(nextSession)
      if (nextSession?.user?.id) {
        if (loadedUserIdRef.current !== nextSession.user.id) {
          loadedUserIdRef.current = nextSession.user.id
          loadUserAndRepos(nextSession)
        }
      } else {
        loadedUserIdRef.current = ''
        setProfile(null)
        setRepos([])
        setActiveRepoIdState('')
        syncApiRepoId('')
      }
    })

    return () => {
      mounted = false
      listener?.subscription?.unsubscribe()
    }
  }, [loadUserAndRepos])

  const signUp = async ({ username, email, password }) => {
    await postSignup(username, email, password)
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })
    if (error) throw error
    return data
  }

  const signIn = async ({ email, password }) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })
    if (error) throw error
    return data
  }

  const signOut = async () => {
    loadedUserIdRef.current = ''
    await supabase.auth.signOut()
    setSession(null)
    setProfile(null)
    setRepos([])
    setActiveRepoIdState('')
    syncApiRepoId('')
  }

  const refreshRepos = useCallback(async () => {
    if (!session) return
    await loadUserAndRepos(session)
  }, [session, loadUserAndRepos])

  const createRepo = async (name, description = '') => {
    const res = await apiCreateRepo(name, description)
    if (!res.success || !res.repo) {
      throw new Error(res.error || 'Could not create repository')
    }
    const created = res.repo
    setRepos((prev) => [...prev, created])
    selectRepo(created.id, session?.user?.id)
    return created
  }

  const deleteRepo = async (repoId) => {
    const res = await apiDeleteRepo(repoId)
    if (!res.success) {
      throw new Error(res.error || 'Could not delete repository')
    }
    const nextList = repos.filter((r) => r.id !== repoId)
    setRepos(nextList)
    if (activeRepoId === repoId) {
      const fallback = nextList[0]?.id || ''
      selectRepo(fallback, session?.user?.id)
    }
  }

  const activeRepo = repos.find((r) => r.id === activeRepoId) || null

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user || null,
        profile,
        repos,
        activeRepoId,
        activeRepo,
        authLoading,
        reposLoading,
        repoError,
        signUp,
        signIn,
        signOut,
        selectRepo,
        createRepo,
        deleteRepo,
        refreshRepos,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
