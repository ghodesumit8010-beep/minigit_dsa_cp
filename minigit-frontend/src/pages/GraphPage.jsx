import { useState, useEffect, useCallback, useRef } from 'react'
import { getHistory, postUndo, postRedo } from '../api.js'
import CommitGraph from '../components/CommitGraph.jsx'

const btnBase = `flex items-center gap-2 px-4 py-2 rounded-xl font-semibold text-sm transition-all`
const btnPurple = `${btnBase} bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-md shadow-purple-200 hover:-translate-y-0.5 disabled:opacity-40 disabled:cursor-not-allowed disabled:transform-none`
const btnMuted  = `${btnBase} bg-white border border-purple-200 text-purple-700 hover:bg-purple-50 disabled:opacity-40 disabled:cursor-not-allowed`
const inputCls  = `bg-white border border-purple-200 rounded-xl px-3 py-2 text-slate-800 placeholder-slate-400 focus:border-purple-500 focus:ring-2 focus:ring-purple-100 text-sm shadow-sm transition-all`

function CommitSidePanel({ commit, onClose, tags }) {
  if (!commit) return null
  const tagEntries = Object.entries(tags || {}).filter(([, cid]) => cid === commit.id)
  return (
    <div className="w-72 shrink-0 bg-white border border-purple-100 rounded-2xl p-5 flex flex-col gap-4 animate-slide-up overflow-y-auto max-h-[calc(100vh-180px)] shadow-lg">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-purple-900 text-sm">Commit Detail</h3>
        <button onClick={onClose} className="text-slate-400 hover:text-red-500 text-xl leading-none transition-colors">×</button>
      </div>
      <div className="space-y-3 text-sm">
        {[
          ['ID', <span className="font-mono text-purple-700 text-xs break-all">{commit.id}</span>],
          ['Message', <span className="text-slate-700">{commit.message}</span>],
          ['Branch', <span className="inline-flex items-center gap-1 text-xs font-mono text-white bg-purple-600 px-2.5 py-0.5 rounded-full">⬡ {commit.branch}</span>],
          ['Timestamp', <span className="text-slate-500 font-mono text-xs">{commit.timestamp}</span>],
        ].map(([label, val]) => (
          <div key={label}>
            <p className="text-xs text-slate-400 mb-0.5">{label}</p>
            {val}
          </div>
        ))}
        {commit.parentIds?.length > 0 && (
          <div>
            <p className="text-xs text-slate-400 mb-0.5">Parent(s)</p>
            {commit.parentIds.map(p => <p key={p} className="font-mono text-slate-400 text-xs">{p}</p>)}
          </div>
        )}
        {tagEntries.length > 0 && (
          <div>
            <p className="text-xs text-slate-400 mb-1">Tags</p>
            <div className="flex flex-wrap gap-1">
              {tagEntries.map(([t]) => <span key={t} className="text-xs bg-amber-100 border border-amber-200 text-amber-700 px-2 py-0.5 rounded-full">🏷️ {t}</span>)}
            </div>
          </div>
        )}
        {commit.changedFiles?.length > 0 && (
          <div>
            <p className="text-xs text-slate-400 mb-1">📝 Changed in this commit</p>
            <div className="space-y-1">
              {commit.changedFiles.map(f => (
                <div key={f} className={`flex items-center gap-1.5 text-xs font-mono rounded-lg px-2 py-1
                  ${f.startsWith('~')
                    ? 'text-red-600 bg-red-50 border border-red-100'
                    : 'text-purple-700 bg-purple-50 border border-purple-100'}`}>
                  {f.startsWith('~') ? '🗑️' : '📄'} {f.replace(/^~/, '')}
                </div>
              ))}
            </div>
          </div>
        )}
        {commit.files?.length > 0 && (
          <div>
            <p className="text-xs text-slate-400 mb-1">📁 Full snapshot ({commit.files.length} files)</p>
            <div className="flex flex-wrap gap-1">
              {commit.files.map(f => (
                <span key={f} className="text-xs font-mono text-slate-500 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-lg">
                  {f}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default function GraphPage() {
  const [data, setData]           = useState({ commits: [], edges: [], branches: [], tags: {}, branchHeads: {}, currentBranchAncestors: [], currentBranch: 'main' })
  const [loading, setLoading]     = useState(true)
  const [error, setError]         = useState('')
  const [selected, setSelected]   = useState(null)
  const [search, setSearch]       = useState('')
  const [branchFilter, setBranchFilter] = useState('')
  const [actionMsg, setActionMsg] = useState('')
  const [actionOk, setActionOk]   = useState(true)
  const [graphKey, setGraphKey]   = useState(0)

  const load = useCallback(async () => {
    try { const d = await getHistory(); setData(d); setError('') }
    catch (e) { setError(e.message) }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    const h = () => load()
    window.addEventListener('minigit-updated', h)
    return () => window.removeEventListener('minigit-updated', h)
  }, [load])

  const showMsg = (msg, ok = true) => {
    setActionMsg(msg); setActionOk(ok)
    setTimeout(() => setActionMsg(''), 2500)
  }

  const handleUndo = async () => {
    try {
      const d = await postUndo()
      if (d.success) {
        showMsg('Undo successful ✓', true)
        await load(); setGraphKey(k => k + 1); setSelected(null)
        window.dispatchEvent(new CustomEvent('minigit-updated'))
      } else { showMsg(d.error || 'Nothing to undo.', false) }
    } catch (e) { showMsg('Error: ' + e.message, false) }
  }

  const handleRedo = async () => {
    try {
      const d = await postRedo()
      if (d.success) {
        showMsg('Redo successful ✓', true)
        await load(); setGraphKey(k => k + 1); setSelected(null)
        window.dispatchEvent(new CustomEvent('minigit-updated'))
      } else { showMsg(d.error || 'Nothing to redo.', false) }
    } catch (e) { showMsg('Error: ' + e.message, false) }
  }

  return (
    <div className="mx-auto max-w-screen-xl px-6 py-8 animate-fade-in">
      <div className="mb-6">
        <h1 className="text-2xl font-black text-purple-950 mb-1">Commit Graph</h1>
        <p className="text-slate-500 text-sm">Visual DAG of your commit history. Click a node to inspect it.</p>
      </div>

      {error && (
        <div className="mb-4 text-red-600 text-sm bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          ⚠ {error} — Make sure the C++ backend is running on port 8080.
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <input id="graph-search" className={`${inputCls} w-52`}
          placeholder="Search commits…" value={search} onChange={e => setSearch(e.target.value)} />
        <select id="graph-branch-filter" className={`${inputCls} cursor-pointer`}
          value={branchFilter} onChange={e => setBranchFilter(e.target.value)}>
          <option value="">All branches</option>
          {data.branches.map(b => <option key={b} value={b}>{b}</option>)}
        </select>

        <div className="flex items-center gap-2 ml-auto">
          {actionMsg && (
            <span className={`text-xs font-semibold px-3 py-1.5 rounded-xl border transition-all ${
              actionOk ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-red-700 bg-red-50 border-red-200'}`}>
              {actionMsg}
            </span>
          )}
          <button id="graph-undo-btn" className={btnMuted} onClick={handleUndo}>⏪ Undo</button>
          <button id="graph-redo-btn" className={btnMuted} onClick={handleRedo}>⏩ Redo</button>
          <button className={btnPurple} onClick={() => { load(); setGraphKey(k => k + 1) }}>↺ Refresh</button>
        </div>
      </div>

      {/* Graph + Side Panel */}
      <div className="flex gap-5">
        <div className="flex-1 min-w-0">
          {loading ? (
            <div className="flex items-center justify-center bg-white border border-purple-100 rounded-2xl text-purple-400 animate-pulse shadow-sm" style={{ height: 640 }}>
              Loading graph…
            </div>
          ) : data.commits.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 bg-white border border-purple-100 rounded-2xl shadow-sm" style={{ height: 640 }}>
              <span className="text-5xl">🌱</span>
              <p className="text-sm text-slate-500">No commits yet. Go to <span className="text-purple-600 font-semibold">Workspace</span> and make your first commit!</p>
            </div>
          ) : (
            <CommitGraph
              key={graphKey}
              commits={data.commits}
              edges={data.edges}
              branches={data.branches}
              tags={data.tags}
              branchHeads={data.branchHeads || {}}
              activePath={data.currentBranchAncestors || []}
              currentBranch={data.currentBranch}
              onNodeClick={setSelected}
              highlightBranch={branchFilter || null}
              searchQuery={search}
            />
          )}
        </div>
        {selected && <CommitSidePanel commit={selected} tags={data.tags} onClose={() => setSelected(null)} />}
      </div>

      {!loading && data.commits.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-400">
          <span>🔵 {data.commits.length} commits</span>
          <span>🌿 {data.branches.length} branches</span>
          <span>🏷️ {Object.keys(data.tags || {}).length} tags</span>
          <span>📍 HEAD → <span className="text-purple-600 font-mono font-semibold">{data.currentBranch}</span></span>
        </div>
      )}
    </div>
  )
}
