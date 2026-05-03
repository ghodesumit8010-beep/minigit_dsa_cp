import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useState, useEffect } from 'react'
import { getHistory } from '../api.js'

const LINKS = [
  { to: '/workspace', label: 'Workspace', icon: '✏️' },
  { to: '/graph',     label: 'Graph',     icon: '🔀' },
  { to: '/branches',  label: 'Branches',  icon: '🌿' },
  { to: '/diff',      label: 'Diff',      icon: '⚡' },
  { to: '/history',   label: 'History',   icon: '📜' },
]

export default function Navbar() {
  const nav = useNavigate()
  const loc = useLocation()
  const [branch,    setBranch]    = useState('main')
  const [backendOk, setBackendOk] = useState(true)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const data = await getHistory()
        if (!cancelled) { setBranch(data.currentBranch || 'main'); setBackendOk(true) }
      } catch {
        if (!cancelled) setBackendOk(false)
      }
    }
    load()
    window.addEventListener('minigit-updated', load)
    return () => { cancelled = true; window.removeEventListener('minigit-updated', load) }
  }, [loc.pathname])

  return (
    <header className="fixed top-0 left-0 right-0 z-40 bg-white/90 backdrop-blur-md border-b border-purple-100 shadow-sm">
      <div className="max-w-screen-xl mx-auto px-4 h-16 flex items-center gap-4">

        {/* Logo */}
        <button onClick={() => nav('/')}
          className="flex items-center gap-2 mr-4 group shrink-0">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-purple-600 to-indigo-600 flex items-center justify-center text-white font-bold text-xs group-hover:scale-105 transition-transform">
            M
          </div>
          <span className="font-bold text-purple-900 text-sm hidden sm:block">MiniGit</span>
        </button>

        {/* Nav links */}
        <nav className="flex items-center gap-1 flex-1 overflow-x-auto">
          {LINKS.map(({ to, label, icon }) => (
            <NavLink key={to} to={to}
              className={({ isActive }) =>
                `flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all
                ${isActive
                  ? 'bg-purple-600 text-white shadow-md shadow-purple-200'
                  : 'text-slate-600 hover:bg-purple-50 hover:text-purple-700'}`
              }>
              <span className="text-base">{icon}</span>
              {label}
            </NavLink>
          ))}
        </nav>

        {/* Branch badge + status */}
        <div className="flex items-center gap-3 shrink-0 ml-auto">
          <div className="flex items-center gap-2 bg-purple-50 border border-purple-200 rounded-xl px-3 py-1.5">
            <span className="text-purple-500 text-xs">⬡</span>
            <span className="text-purple-800 font-semibold text-xs font-mono">{branch}</span>
          </div>
          <div className={`w-2.5 h-2.5 rounded-full ${backendOk ? 'bg-emerald-500' : 'bg-red-500'} shadow-sm`}
            title={backendOk ? 'Backend online' : 'Backend offline'} />
        </div>
      </div>
    </header>
  )
}
