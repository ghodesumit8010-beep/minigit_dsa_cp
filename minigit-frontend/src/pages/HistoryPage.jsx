import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { getHistory, getReflog, postRestore } from '../api.js'

const selectCls = `w-full bg-white border border-purple-200 rounded-xl px-4 py-2.5 text-slate-800
  placeholder-slate-400 focus:border-purple-500 focus:ring-2 focus:ring-purple-100 text-sm shadow-sm transition-all cursor-pointer`

const btnPrimary = `flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm
  bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-md shadow-purple-200
  hover:-translate-y-0.5 disabled:opacity-40 disabled:cursor-not-allowed disabled:transform-none transition-all`

const ACTION_ICONS = { commit:'💾', merge:'🔗', checkout:'🔀', branch:'🌿', tag:'🏷️', undo:'⏪', redo:'⏩', restore:'♻️' }
function actionIcon(a = '') {
  for (const [k, v] of Object.entries(ACTION_ICONS)) if (a.toLowerCase().includes(k)) return v
  return '📋'
}
function actionLabel(entry, commitById) {
  const raw = entry.action || ''
  if (raw.startsWith('undo') || raw.startsWith('redo')) {
    const verb = raw.startsWith('undo') ? 'Undo' : 'Redo'
    if (entry.commitId && commitById[entry.commitId]) return `${verb}: "${commitById[entry.commitId].message}"`
    const q = raw.match(/"([^"]+)"/)
    return q ? `${verb}: "${q[1]}"` : verb
  }
  if (raw.startsWith('commit: ')) return raw.slice(8)
  return raw.charAt(0).toUpperCase() + raw.slice(1)
}

export default function HistoryPage() {
  const navigate = useNavigate()
  const [reflog, setReflog]             = useState([])
  const [commits, setCommits]           = useState([])
  const [tags, setTags]                 = useState({})
  const [selectedCommit, setSelectedCommit] = useState(null)
  const [selectedFile, setSelectedFile] = useState('')
  const [fileContent, setFileContent]   = useState('')
  const [loading, setLoading]           = useState(true)
  const [restoreMsg, setRestoreMsg]     = useState('')
  const [error, setError]               = useState('')

  const load = useCallback(async () => {
    try {
      const [h, r] = await Promise.all([getHistory(), getReflog()])
      setCommits(h.commits || []); setTags(h.tags || {}); setReflog(r.entries || [])
      setError('')
    } catch (e) { setError(e.message) } finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    const h = () => load()
    window.addEventListener('minigit-updated', h)
    return () => window.removeEventListener('minigit-updated', h)
  }, [load])

  const commitById = {}
  commits.forEach(c => { commitById[c.id] = c })

  const tagsByCommit = {}
  for (const [t, cid] of Object.entries(tags)) {
    if (!tagsByCommit[cid]) tagsByCommit[cid] = []
    tagsByCommit[cid].push(t)
  }

  const handleCommitSelect = (e) => {
    const c = commits.find(x => x.id === e.target.value) || null
    setSelectedCommit(c); setSelectedFile(''); setFileContent('')
  }

  const handleFileSelect = (e) => {
    const f = e.target.value; setSelectedFile(f)
    if (!f || !selectedCommit) { setFileContent(''); return }
    setFileContent('Loading…')
    postRestore(selectedCommit.id, f).then(d => setFileContent(d.content ?? '')).catch(e => setFileContent('Error: ' + e.message))
  }

  const handleRestore = async () => {
    if (!selectedCommit || !selectedFile) { setRestoreMsg('Select a commit and file first.'); return }
    try {
      const d = await postRestore(selectedCommit.id, selectedFile)
      if (d.success) navigate('/workspace', { state: { filename: selectedFile, content: d.content } })
      else setRestoreMsg('Error: ' + d.error)
    } catch (e) { setRestoreMsg('Error: ' + e.message) }
  }

  if (loading) return <div className="flex items-center justify-center h-64 text-purple-400 animate-pulse">Loading…</div>

  return (
    <div className="mx-auto max-w-screen-xl px-6 py-8 animate-fade-in">
      <div className="mb-8">
        <h1 className="text-2xl font-black text-purple-950 mb-1">History</h1>
        <p className="text-slate-500 text-sm">Browse the reflog and explore any commit's file snapshot.</p>
      </div>

      {error && <div className="mb-4 text-red-600 text-sm bg-red-50 border border-red-200 rounded-xl px-4 py-3">⚠ {error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Reflog */}
        <div className="bg-white border border-purple-100 rounded-2xl p-5 flex flex-col shadow-sm">
          <h2 className="text-base font-bold text-purple-900 mb-4 flex items-center gap-2">
            <span>📜</span> Reflog
            <span className="ml-auto text-xs text-slate-400 font-normal">{reflog.length} entries</span>
          </h2>
          <div className="flex-1 overflow-y-auto space-y-2 max-h-[540px] pr-1">
            {reflog.length === 0
              ? <p className="text-sm text-slate-400 text-center py-10">No actions recorded yet.</p>
              : reflog.map((entry, i) => (
                <div key={i} className="flex items-start gap-3 bg-purple-50/50 border border-purple-100 rounded-xl px-4 py-3 hover:border-purple-300 transition-all">
                  <span className="text-lg shrink-0 mt-0.5">{actionIcon(entry.action)}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-slate-800 truncate font-medium">{actionLabel(entry, commitById)}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      {entry.commitId && <span className="text-xs font-mono text-purple-500">{entry.commitId.slice(0,6)}</span>}
                      <span className="text-xs text-slate-400">⬡ {entry.branch}</span>
                    </div>
                  </div>
                  <span className="text-xs text-slate-400 shrink-0 mt-0.5">{entry.timestamp.slice(11)}</span>
                </div>
              ))
            }
          </div>
        </div>

        {/* Commit Explorer */}
        <div className="bg-white border border-purple-100 rounded-2xl p-5 space-y-4 shadow-sm">
          <h2 className="text-base font-bold text-purple-900 flex items-center gap-2"><span>🔍</span> Commit Explorer</h2>

          <div>
            <label className="block text-xs text-slate-400 mb-1.5 uppercase tracking-widest">Select Commit</label>
            <select id="hist-commit-select" className={selectCls} value={selectedCommit?.id || ''} onChange={handleCommitSelect}>
              <option value="">— Select commit —</option>
              {[...commits].reverse().map(c => (
                <option key={c.id} value={c.id}>[{c.id.slice(0,6)}] {c.message.slice(0,35)} ({c.branch})</option>
              ))}
            </select>
          </div>

          {selectedCommit && (
            <div className="bg-purple-50/60 border border-purple-100 rounded-xl p-4 text-sm space-y-2">
              <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                <span className="text-slate-400 text-xs">ID</span>
                <span className="font-mono text-purple-700 text-xs break-all">{selectedCommit.id}</span>
                <span className="text-slate-400 text-xs">Message</span>
                <span className="text-slate-700 text-xs">{selectedCommit.message}</span>
                <span className="text-slate-400 text-xs">Branch</span>
                <span className="text-xs font-mono text-white bg-purple-600 px-2 py-0.5 rounded-full inline-flex w-fit">⬡ {selectedCommit.branch}</span>
                <span className="text-slate-400 text-xs">Time</span>
                <span className="text-slate-500 font-mono text-xs">{selectedCommit.timestamp}</span>
              </div>
              {tagsByCommit[selectedCommit.id] && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {tagsByCommit[selectedCommit.id].map(t => <span key={t} className="text-xs bg-amber-100 border border-amber-200 text-amber-700 px-2 py-0.5 rounded-full">🏷️ {t}</span>)}
                </div>
              )}
            </div>
          )}

          {selectedCommit?.files?.length > 0 && (
            <div>
              <label className="block text-xs text-slate-400 mb-1.5 uppercase tracking-widest">File Snapshot</label>
              <select id="hist-file-select" className={selectCls} value={selectedFile} onChange={handleFileSelect}>
                <option value="">— Select file —</option>
                {selectedCommit.files.map(f => <option key={f} value={f}>{f}</option>)}
              </select>
            </div>
          )}

          {selectedFile && (
            <div className="space-y-3">
              <textarea readOnly
                className="w-full h-48 bg-slate-50 border border-purple-100 rounded-xl p-3 font-mono text-xs text-purple-800 resize-none leading-relaxed focus:outline-none"
                value={fileContent} />
              <div className="flex items-center gap-3">
                <button id="hist-restore-btn" className={btnPrimary} onClick={handleRestore}>♻️ Restore to Workspace</button>
                {restoreMsg && <span className="text-xs text-slate-400">{restoreMsg}</span>}
              </div>
            </div>
          )}

          {!selectedCommit && (
            <div className="flex items-center justify-center h-40 text-slate-400 text-sm">
              Select a commit above to explore its snapshot.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
