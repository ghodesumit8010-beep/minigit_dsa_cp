import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'

const inputCls = `w-full bg-white border border-purple-200 rounded-xl px-4 py-2.5 text-slate-800
  placeholder-slate-400 focus:border-purple-500 focus:ring-2 focus:ring-purple-100
  transition-all text-sm shadow-sm`

const btnPrimary = `flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm
  bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-md shadow-purple-200
  hover:shadow-purple-300 hover:-translate-y-0.5 disabled:opacity-40 disabled:cursor-not-allowed
  disabled:transform-none transition-all`

function formatDate(iso) {
  if (!iso) return 'Just now'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

export default function RepositoriesPage() {
  const navigate = useNavigate()
  const {
    user,
    profile,
    repos,
    activeRepoId,
    selectRepo,
    createRepo,
    deleteRepo,
    signOut,
  } = useAuth()

  const [search, setSearch] = useState('')
  const [showNewForm, setShowNewForm] = useState(false)
  const [newName, setNewName] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState('')

  const username =
    profile?.username ||
    user?.user_metadata?.username ||
    user?.email?.split('@')[0] ||
    'developer'
  const email = profile?.email || user?.email || ''
  const joinedDate = formatDate(profile?.createdAt || user?.created_at)
  const avatarLetter = username.charAt(0).toUpperCase() || 'U'

  const filteredRepos = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return repos
    return repos.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        (r.description || '').toLowerCase().includes(q)
    )
  }, [repos, search])

  const handleCreate = async (e) => {
    e.preventDefault()
    if (!newName.trim()) {
      setError('Repository name is required.')
      return
    }
    setCreating(true)
    setError('')
    setSuccessMsg('')
    try {
      const created = await createRepo(newName.trim(), newDesc.trim())
      setNewName('')
      setNewDesc('')
      setShowNewForm(false)
      setSuccessMsg(`Created repository "${created.name}".`)
    } catch (err) {
      setError(err.message || 'Failed to create repository.')
    } finally {
      setCreating(false)
    }
  }

  const handleOpenRepo = (repoId, target = '/workspace') => {
    selectRepo(repoId)
    navigate(target)
  }

  const handleDelete = async (repoId) => {
    setError('')
    setSuccessMsg('')
    try {
      await deleteRepo(repoId)
      setConfirmDeleteId('')
      setSuccessMsg('Repository deleted.')
    } catch (err) {
      setError(err.message || 'Failed to delete repository.')
    }
  }

  return (
    <div className="mx-auto max-w-screen-xl px-6 py-8 animate-fade-in">
      <div className="flex flex-col lg:flex-row gap-8 items-start">
        {/* ── Left Profile Sidebar (GitHub-style, no contribution boxes) ──── */}
        <aside className="w-full lg:w-72 shrink-0 bg-white border border-purple-100 rounded-2xl p-6 shadow-sm space-y-5">
          <div className="flex lg:flex-col items-center lg:items-start gap-4">
            <div className="w-20 h-20 rounded-full bg-gradient-to-br from-purple-600 to-indigo-600 flex items-center justify-center text-white text-3xl font-black shadow-lg shadow-purple-200 shrink-0">
              {avatarLetter}
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-black text-purple-950 truncate">{username}</h1>
              <p className="text-xs text-slate-500 truncate mt-0.5">{email}</p>
            </div>
          </div>

          <div className="pt-4 border-t border-purple-100 space-y-2.5 text-xs">
            <div className="flex items-center justify-between text-slate-600">
              <span className="text-slate-400">Repositories</span>
              <span className="font-mono font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full">
                {repos.length}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span className="text-slate-400">Joined</span>
              <span className="font-medium text-slate-700">{joinedDate}</span>
            </div>
            {user?.id && (
              <div className="flex items-center justify-between text-slate-600">
                <span className="text-slate-400">Account ID</span>
                <span className="font-mono text-slate-500">{user.id.slice(0, 8)}</span>
              </div>
            )}
          </div>

          <button
            onClick={async () => {
              await signOut()
              navigate('/auth')
            }}
            className="w-full py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-red-600 bg-slate-50 hover:bg-red-50 border border-slate-200 hover:border-red-200 transition-all"
          >
            Sign Out
          </button>
        </aside>

        {/* ── Right Repositories Column ─────────────────────────────────────── */}
        <section className="flex-1 min-w-0 w-full space-y-5">
          {/* Header + Search + New Repo Button */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
            <div className="flex items-center gap-2.5">
              <h2 className="text-2xl font-black text-purple-950">Repositories</h2>
              <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-700">
                {repos.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <input
                id="repos-search-input"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Find a repository…"
                className="bg-white border border-purple-200 rounded-xl px-3.5 py-2 text-sm text-slate-800 placeholder-slate-400 focus:border-purple-500 focus:ring-2 focus:ring-purple-100 w-full sm:w-56 shadow-sm"
              />
              <button
                id="repos-new-btn"
                onClick={() => {
                  setShowNewForm((v) => !v)
                  setError('')
                }}
                className={btnPrimary}
              >
                <span>➕</span> New Repository
              </button>
            </div>
          </div>

          {error && (
            <div className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
              ❌ {error}
            </div>
          )}

          {successMsg && (
            <div className="flex items-center justify-between gap-3 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
              <span>✅ {successMsg}</span>
              {activeRepoId && (
                <button
                  onClick={() => navigate('/workspace')}
                  className="font-semibold text-emerald-800 underline hover:no-underline shrink-0"
                >
                  Open Workspace →
                </button>
              )}
            </div>
          )}

          {/* Create Repository Form */}
          {showNewForm && (
            <form
              onSubmit={handleCreate}
              className="bg-white border border-purple-200 rounded-2xl p-6 shadow-md space-y-4 animate-fade-in"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-purple-950">Create a new repository</h3>
                <button
                  type="button"
                  onClick={() => setShowNewForm(false)}
                  className="text-slate-400 hover:text-slate-600 text-lg leading-none"
                >
                  ×
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-purple-700 mb-1.5 uppercase tracking-widest">
                    Repository Name
                  </label>
                  <input
                    id="repos-create-name"
                    autoFocus
                    className={inputCls}
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. graph-algorithms"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-purple-700 mb-1.5 uppercase tracking-widest">
                    Description (optional)
                  </label>
                  <input
                    id="repos-create-desc"
                    className={inputCls}
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="Short summary of your project"
                  />
                </div>
              </div>
              <div className="flex items-center gap-3 pt-1">
                <button
                  id="repos-create-submit"
                  type="submit"
                  disabled={creating || !newName.trim()}
                  className={btnPrimary}
                >
                  {creating ? 'Creating…' : 'Create Repository'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewForm(false)}
                  className="px-4 py-2 rounded-xl text-sm text-slate-500 hover:bg-purple-50 hover:text-purple-700 transition-all"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* Repository List */}
          {repos.length === 0 ? (
            <div className="bg-white border border-purple-100 rounded-2xl p-12 text-center shadow-sm space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-purple-50 border border-purple-100 flex items-center justify-center text-3xl">
                📦
              </div>
              <div>
                <h3 className="text-lg font-bold text-purple-950">You don&apos;t have any repositories yet</h3>
                <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                  Create your first repository to start writing files, branching, merging, and visualizing your commit DAG.
                </p>
              </div>
              <button
                onClick={() => setShowNewForm(true)}
                className={`${btnPrimary} mx-auto`}
              >
                <span>➕</span> New Repository
              </button>
            </div>
          ) : filteredRepos.length === 0 ? (
            <div className="bg-white border border-purple-100 rounded-2xl p-10 text-center text-sm text-slate-500 shadow-sm">
              No repositories match &ldquo;{search}&rdquo;.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredRepos.map((repo) => {
                const isSelected = repo.id === activeRepoId
                const isConfirming = confirmDeleteId === repo.id
                return (
                  <div
                    key={repo.id}
                    className={`bg-white border rounded-2xl p-5 shadow-sm transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                      isSelected ? 'border-purple-400 ring-2 ring-purple-100' : 'border-purple-100 hover:border-purple-300'
                    }`}
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          onClick={() => handleOpenRepo(repo.id, '/workspace')}
                          className="text-base font-bold font-mono text-purple-800 hover:text-purple-600 hover:underline truncate text-left"
                        >
                          {repo.name}
                        </button>
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-purple-50 border border-purple-200 text-purple-700">
                          ⬡ {repo.currentBranch || 'main'}
                        </span>
                      </div>
                      {repo.description && repo.description !== 'Default starter repository' && (
                        <p className="text-xs text-slate-500">{repo.description}</p>
                      )}
                      <p className="text-[11px] text-slate-400">
                        Created {formatDate(repo.createdAt)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        onClick={() => handleOpenRepo(repo.id, '/workspace')}
                        className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-sm hover:-translate-y-0.5 transition-all"
                      >
                        ✏️ Open Workspace
                      </button>
                      <button
                        onClick={() => handleOpenRepo(repo.id, '/graph')}
                        className="px-3 py-2 rounded-xl text-xs font-semibold bg-purple-50 border border-purple-200 text-purple-700 hover:bg-purple-100 transition-all"
                      >
                        🔀 Graph
                      </button>

                      {isConfirming ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => handleDelete(repo.id)}
                            className="px-2.5 py-2 rounded-xl text-xs font-bold bg-red-600 text-white hover:bg-red-700"
                          >
                            Confirm
                          </button>
                          <button
                            onClick={() => setConfirmDeleteId('')}
                            className="px-2.5 py-2 rounded-xl text-xs bg-slate-100 text-slate-600 hover:bg-slate-200"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteId(repo.id)}
                          className="px-3 py-2 rounded-xl text-xs font-semibold bg-red-50 border border-red-200 text-red-600 hover:bg-red-100 transition-all"
                        >
                          🗑️ Delete
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
