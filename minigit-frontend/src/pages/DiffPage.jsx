import { useState, useEffect, useCallback } from 'react'
import { getHistory, getDiff } from '../api.js'
import DiffViewer from '../components/DiffViewer.jsx'

const selectCls = `w-full bg-white border border-purple-200 rounded-xl px-4 py-2.5 text-slate-800
  placeholder-slate-400 focus:border-purple-500 focus:ring-2 focus:ring-purple-100
  transition-all text-sm shadow-sm cursor-pointer`

const btnPrimary = `flex items-center gap-2 px-6 py-2.5 rounded-xl font-semibold text-sm
  bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-md shadow-purple-200
  hover:-translate-y-0.5 hover:shadow-purple-300 disabled:opacity-40 disabled:cursor-not-allowed
  disabled:transform-none transition-all`

export default function DiffPage() {
  const [commits, setCommits]     = useState([])
  const [commitA, setCommitA]     = useState('')
  const [commitB, setCommitB]     = useState('')
  const [filename, setFilename]   = useState('')
  const [diffLines, setDiffLines] = useState(null)
  const [loading, setLoading]     = useState(false)
  const [error, setError]         = useState('')
  const [initError, setInitError] = useState('')

  const load = useCallback(async () => {
    try {
      const data = await getHistory()
      setCommits(data.commits || [])
    } catch (e) { setInitError(e.message) }
  }, [])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    const h = () => load()
    window.addEventListener('minigit-updated', h)
    return () => window.removeEventListener('minigit-updated', h)
  }, [load])

  const filesA = commits.find(c => c.id === commitA)?.files || []
  const filesB = commits.find(c => c.id === commitB)?.files || []
  const sharedFiles = [...new Set([...filesA, ...filesB])]

  const handleCompare = async () => {
    if (!commitA || !commitB) return setError('Please select both commits.')
    if (!filename)            return setError('Please select a filename.')
    setLoading(true); setError(''); setDiffLines(null)
    try {
      const data = await getDiff(commitA, commitB, filename)
      if (data.lines) setDiffLines(data.lines)
      else setError(data.error || 'No diff data returned.')
    } catch (e) { setError(e.message) }
    finally { setLoading(false) }
  }

  const shortId = (id) => id ? id.slice(0, 6) : ''

  return (
    <div className="mx-auto max-w-4xl px-6 py-8 animate-fade-in">
      <div className="mb-8">
        <h1 className="text-2xl font-black text-purple-950 mb-1">Diff Viewer</h1>
        <p className="text-slate-500 text-sm">
          Compare any two commits file-by-file using the LCS (Longest Common Subsequence) algorithm.
        </p>
      </div>

      {initError && (
        <div className="mb-4 text-red-600 text-sm bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          ⚠ {initError} — Is the C++ backend running?
        </div>
      )}

      {/* Selector card */}
      <div className="bg-white border border-purple-100 rounded-2xl p-6 space-y-5 mb-6 shadow-sm">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-purple-700 mb-1.5 uppercase tracking-widest">
              Commit A (from)
            </label>
            <select id="diff-commit-a" className={selectCls}
              value={commitA} onChange={e => { setCommitA(e.target.value); setDiffLines(null) }}>
              <option value="">— Select commit —</option>
              {commits.map(c => (
                <option key={c.id} value={c.id}>[{shortId(c.id)}] {c.message.slice(0, 28)}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-purple-700 mb-1.5 uppercase tracking-widest">
              Commit B (to)
            </label>
            <select id="diff-commit-b" className={selectCls}
              value={commitB} onChange={e => { setCommitB(e.target.value); setDiffLines(null) }}>
              <option value="">— Select commit —</option>
              {commits.map(c => (
                <option key={c.id} value={c.id}>[{shortId(c.id)}] {c.message.slice(0, 28)}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-purple-700 mb-1.5 uppercase tracking-widest">
              File
            </label>
            <select id="diff-filename" className={selectCls}
              value={filename} onChange={e => { setFilename(e.target.value); setDiffLines(null) }}>
              <option value="">— Select file —</option>
              {sharedFiles.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </div>
        </div>

        {commitA && commitB && (
          <div className="flex items-center gap-2 text-sm font-mono bg-purple-50 border border-purple-100 rounded-xl px-4 py-2.5">
            <span className="text-purple-600 font-semibold">{shortId(commitA)}</span>
            <span className="text-slate-400">→</span>
            <span className="text-purple-600 font-semibold">{shortId(commitB)}</span>
            {filename && <>
              <span className="text-slate-300 mx-1">|</span>
              <span className="text-blue-600 font-medium">{filename}</span>
            </>}
          </div>
        )}

        <div className="flex items-center gap-4">
          <button id="diff-compare-btn" className={btnPrimary} onClick={handleCompare} disabled={loading}>
            <span>{loading ? '⏳' : '⚡'}</span>
            {loading ? 'Computing diff…' : 'Compare'}
          </button>
          {diffLines && (
            <span className="text-sm text-slate-500 font-mono bg-slate-50 border border-slate-200 rounded-lg px-3 py-1">
              <span className="text-emerald-600 font-semibold">+{diffLines.filter(l => l.type === 'added').length}</span>
              {' / '}
              <span className="text-red-500 font-semibold">-{diffLines.filter(l => l.type === 'removed').length}</span>
            </span>
          )}
        </div>

        {error && (
          <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-4 py-2">
            ✖ {error}
          </p>
        )}
      </div>

      {/* Diff output */}
      <DiffViewer lines={diffLines} />

      {/* Algorithm note */}
      <div className="mt-6 flex items-start gap-3 bg-blue-50 border border-blue-200 rounded-2xl px-5 py-4">
        <span className="text-lg mt-0.5">🧠</span>
        <div className="text-sm">
          <p className="font-semibold text-blue-700 mb-0.5">LCS Algorithm</p>
          <p className="text-slate-500">
            Diffs are computed using <span className="text-blue-600 font-medium">Longest Common Subsequence</span> dynamic
            programming in C++. The DP table is O(m×n) in space and time, where m and n are the line counts
            of the two file snapshots.
          </p>
        </div>
      </div>
    </div>
  )
}
