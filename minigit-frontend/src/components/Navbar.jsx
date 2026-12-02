import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useState, useEffect, useRef } from 'react'
import { getHistory, getHealth } from '../api.js'
import { useAuth } from '../context/AuthContext.jsx'

const LINKS = [
  { to: '/repos',     label: 'Repos',     icon: '📦' },
  { to: '/graph',     label: 'Graph',     icon: '🔀', needsRepo: true },
  { to: '/branches',  label: 'Branches',  icon: '🌿', needsRepo: true },
  { to: '/diff',      label: 'Diff',      icon: '⚡', needsRepo: true },
  { to: '/history',   label: 'History',   icon: '📜', needsRepo: true },
]

export default function Navbar() {
  const nav = useNavigate()
  const loc = useLocation()
  const {
    profile,
    user,
    repos,
    activeRepo,
    activeRepoId,
    selectRepo,
    createRepo,
    deleteRepo,
    signOut,
  } = useAuth()

  const [branch, setBranch] = useState('main')
  const [backendOk, setBackendOk] = useState(true)
  const [repoMenuOpen, setRepoMenuOpen] = useState(false)
  const [newRepoName, setNewRepoName] = useState('')
  const [creatingRepo, setCreatingRepo] = useState(false)
  const [repoMsg, setRepoMsg] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState('')
  const menuRef = useRef(null)

  useEffect(() => {
    const handleOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setRepoMenuOpen(false)
        setConfirmDeleteId('')
        setRepoMsg('')
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        if (activeRepoId) {
          const data = await getHistory()
          if (!cancelled) {
            setBranch(data.currentBranch || 'main')
            setBackendOk(true)
          }
        } else {
          await getHealth()
          if (!cancelled) setBackendOk(true)
        }
      } catch {
        if (!cancelled) setBackendOk(false)
      }
    }
    load()
    window.addEventListener('minigit-updated', load)
    return () => { cancelled = true; window.removeEventListener('minigit-updated', load) }
  }, [loc.pathname, activeRepoId])

  const handleCreateRepo = async (e) => {
    e.preventDefault()
    if (!newRepoName.trim()) return
    setCreatingRepo(true)
    setRepoMsg('')
    try {
      await createRepo(newRepoName.trim())
      setNewRepoName('')
      setRepoMenuOpen(false)
    } catch (err) {
      setRepoMsg(err.message || 'Failed to create repository')
    } finally {
      setCreatingRepo(false)
    }
  }

  const handleDeleteRepo = async (id) => {
    setRepoMsg('')
    try {
      await deleteRepo(id)
      setConfirmDeleteId('')
    } catch (err) {
      setRepoMsg(err.message || 'Failed to delete repository')
    }
  }

  const displayUser = profile?.username || user?.user_metadata?.username || user?.email?.split('@')[0] || 'user'

  return (
    <header className="fixed top-0 left-0 right-0 z-40 bg-white/90 backdrop-blur-md border-b border-purple-100 shadow-sm">
      <div className="max-w-screen-xl mx-auto px-4 h-16 flex items-center gap-3">

        {/* Logo */}
        <button onClick={() => nav('/')}
          className="flex items-center gap-2 mr-1 group shrink-0">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-purple-600 to-indigo-600 flex items-center justify-center text-white font-bold text-xs group-hover:scale-105 transition-transform">
            M
          </div>
          <span className="font-bold text-purple-900 text-sm hidden md:block">MiniGit</span>
        </button>

        {/* Repository Switcher */}
        <div className="relative shrink-0" ref={menuRef}>
          <button
            id="repo-switcher-btn"
            onClick={() => setRepoMenuOpen((v) => !v)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 border border-purple-200 text-purple-900 text-xs font-semibold transition-all max-w-[170px]"
            title="Switch or create repository"
          >
            <span>📦</span>
            <span className="truncate font-mono">{activeRepo?.name || 'No repo'}</span>
            <span className="text-[10px] text-purple-500 ml-0.5">▾</span>
          </button>

          {repoMenuOpen && (
            <div className="absolute left-0 mt-2 w-72 bg-white border border-purple-100 rounded-2xl shadow-xl p-3 z-50 animate-fade-in">
              <div className="flex items-center justify-between px-1 pb-2 border-b border-purple-50">
                <span className="text-[11px] font-bold uppercase tracking-widest text-purple-800">
                  Your Repositories ({repos.length})
                </span>
                <button
                  onClick={() => { setRepoMenuOpen(false); nav('/repos') }}
                  className="text-[11px] font-semibold text-purple-600 hover:underline"
                >
                  View all →
                </button>
              </div>

              <div className="max-h-48 overflow-y-auto py-1.5 space-y-1">
                {repos.length === 0 ? (
                  <p className="text-xs text-slate-400 px-2 py-2">No repositories yet. Create one below.</p>
                ) : repos.map((r) => {
                  const isCurrent = r.id === activeRepoId
                  const isConfirming = confirmDeleteId === r.id
                  return (
                    <div
                      key={r.id}
                      className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs transition-colors ${
                        isCurrent
                          ? 'bg-purple-600 text-white font-semibold'
                          : 'hover:bg-purple-50 text-slate-700'
                      }`}
                    >
                      <button
                        onClick={() => {
                          selectRepo(r.id)
                          setRepoMenuOpen(false)
                        }}
                        className="flex items-center gap-2 flex-1 min-w-0 text-left"
                      >
                        <span className="shrink-0">{isCurrent ? '✓' : '📦'}</span>
                        <span className="font-mono truncate">{r.name}</span>
                      </button>

                      {isConfirming ? (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => handleDeleteRepo(r.id)}
                            className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold hover:bg-red-700"
                          >
                            Del
                          </button>
                          <button
                            onClick={() => setConfirmDeleteId('')}
                            className="px-1 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px]"
                          >
                            ✕
                          </button>
                        </div>
                      ) : (
                        <button
                          title="Delete repository"
                          onClick={() => setConfirmDeleteId(r.id)}
                          className={`text-[11px] px-1 rounded shrink-0 ${
                            isCurrent
                              ? 'text-white/75 hover:text-white'
                              : 'text-slate-400 hover:text-red-600'
                          }`}
                        >
                          🗑️
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>

              {/* Create new repo form */}
              <form onSubmit={handleCreateRepo} className="pt-2 mt-1 border-t border-purple-100 space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 px-1">
                  New Repository
                </p>
                <div className="flex items-center gap-1.5">
                  <input
                    id="new-repo-name"
                    type="text"
                    value={newRepoName}
                    onChange={(e) => setNewRepoName(e.target.value)}
                    placeholder="e.g. dsa-project"
                    className="flex-1 bg-slate-50 border border-purple-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-800 focus:border-purple-500 focus:bg-white"
                  />
                  <button
                    id="create-repo-btn"
                    type="submit"
                    disabled={creatingRepo || !newRepoName.trim()}
                    className="px-2.5 py-1.5 rounded-lg bg-purple-600 text-white text-xs font-semibold hover:bg-purple-700 disabled:opacity-40"
                  >
                    {creatingRepo ? '…' : '+'}
                  </button>
                </div>
                {repoMsg && (
                  <p className="text-[11px] text-red-600 px-1">{repoMsg}</p>
                )}
              </form>
            </div>
          )}
        </div>

        {/* Nav links */}
        <nav className="flex items-center gap-1 flex-1 overflow-x-auto">
          {LINKS.map(({ to, label, icon, needsRepo }) => {
            const disabled = needsRepo && !activeRepoId
            return (
              <NavLink key={to} to={disabled ? '/repos' : to}
                className={({ isActive }) =>
                  `flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all
                  ${disabled
                    ? 'text-slate-300 cursor-not-allowed'
                    : isActive
                    ? 'bg-purple-600 text-white shadow-md shadow-purple-200'
                    : 'text-slate-600 hover:bg-purple-50 hover:text-purple-700'}`
                }>
                <span className="text-base">{icon}</span>
                {label}
              </NavLink>
            )
          })}
        </nav>

        {/* Branch badge + user + logout + backend status */}
        <div className="flex items-center gap-2 shrink-0 ml-auto">
          {activeRepoId && (
            <div className="hidden sm:flex items-center gap-1.5 bg-purple-50 border border-purple-200 rounded-xl px-2.5 py-1.5">
              <span className="text-purple-500 text-xs">⬡</span>
              <span className="text-purple-800 font-semibold text-xs font-mono">{branch}</span>
            </div>
          )}

          <button
            onClick={() => nav('/repos')}
            title="Profile & Repositories"
            className="flex items-center gap-1.5 bg-slate-50 hover:bg-purple-50 border border-slate-200 hover:border-purple-200 rounded-xl px-2.5 py-1.5 transition-all"
          >
            <span className="text-xs font-medium text-slate-700">{displayUser}</span>
          </button>

          <button
            id="navbar-logout-btn"
            onClick={async () => {
              await signOut()
              nav('/auth')
            }}
            title="Sign out"
            className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-500 hover:text-red-600 hover:bg-red-50 border border-transparent hover:border-red-100 transition-all"
          >
            Logout
          </button>

          <div className={`w-2.5 h-2.5 rounded-full ${backendOk ? 'bg-emerald-500' : 'bg-red-500'} shadow-sm`}
            title={backendOk ? 'Backend online' : 'Backend offline'} />
        </div>
      </div>
    </header>
  )
}
