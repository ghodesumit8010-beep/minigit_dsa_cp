import { useState, useEffect, useCallback } from 'react'
import { getHistory, postBranch, postTag } from '../api.js'

function notifyDataChanged() {
  window.dispatchEvent(new CustomEvent('minigit-updated'))
}

const inputCls = `w-full bg-white border border-purple-200 rounded-xl px-4 py-2.5 text-slate-800
  placeholder-slate-400 focus:border-purple-500 focus:ring-2 focus:ring-purple-100 transition-all text-sm shadow-sm`

const selectCls = `${inputCls} cursor-pointer`

function SectionCard({ title, icon, children }) {
  return (
    <div className="bg-white border border-purple-100 rounded-2xl p-6 space-y-4 shadow-sm">
      <h2 className="text-base font-bold text-purple-900 flex items-center gap-2">
        <span>{icon}</span>{title}
      </h2>
      {children}
    </div>
  )
}

function StatusMsg({ msg, onClear }) {
  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => onClear?.(), 3000)
    return () => clearTimeout(t)
  }, [msg, onClear])
  if (!msg) return null
  const isErr = msg.toLowerCase().startsWith('error') || msg.toLowerCase().includes('fail')
  return (
    <p className={`text-sm px-3 py-2 rounded-xl border font-medium animate-fade-in ${
      isErr ? 'bg-red-50 border-red-200 text-red-700' : 'bg-emerald-50 border-emerald-200 text-emerald-700'}`}>
      {isErr ? '❌ ' : '✅ '}{msg}
    </p>
  )
}

const btnPrimary = `flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm
  bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-md shadow-purple-200
  hover:-translate-y-0.5 hover:shadow-purple-300 disabled:opacity-40 disabled:cursor-not-allowed disabled:transform-none transition-all`

const btnSecondary = `flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm
  bg-purple-50 border border-purple-200 text-purple-700 hover:bg-purple-100
  disabled:opacity-40 disabled:cursor-not-allowed transition-all`

const btnDanger = `flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm
  bg-red-50 border border-red-200 text-red-600 hover:bg-red-100
  disabled:opacity-40 disabled:cursor-not-allowed transition-all`

export default function BranchPage() {
  const [history, setHistory]             = useState({ commits: [], branches: [], tags: {}, currentBranch: 'main' })
  const [loading, setLoading]             = useState(true)
  const [error, setError]                 = useState('')
  const [newBranch, setNewBranch]         = useState('')
  const [createMsg, setCreateMsg]         = useState('')
  const [checkoutTarget, setCheckoutTarget] = useState('')
  const [checkoutMsg, setCheckoutMsg]     = useState('')
  const [mergeSource, setMergeSource]     = useState('')
  const [mergeMsg, setMergeMsg]           = useState('')
  const [tagName, setTagName]             = useState('')
  const [tagCommitId, setTagCommitId]     = useState('')
  const [tagCreateMsg, setTagCreateMsg]   = useState('')
  const [deleteTagName, setDeleteTagName] = useState('')
  const [tagDeleteMsg, setTagDeleteMsg]   = useState('')

  const load = useCallback(async () => {
    try {
      const data = await getHistory()
      setHistory(data); setError('')
    } catch (e) { setError(e.message) } finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    const h = () => load()
    window.addEventListener('minigit-updated', h)
    return () => window.removeEventListener('minigit-updated', h)
  }, [load])

  const handleCreate = async () => {
    if (!newBranch.trim()) return setCreateMsg('ERROR: branch name required')
    try {
      const d = await postBranch('create', newBranch.trim())
      setCreateMsg(d.message || d.error)
      if (d.success) { await load(); notifyDataChanged(); setNewBranch('') }
    } catch (e) { setCreateMsg('ERROR: ' + e.message) }
  }

  const handleCheckout = async () => {
    if (!checkoutTarget) return setCheckoutMsg('ERROR: select a branch')
    try {
      const d = await postBranch('checkout', checkoutTarget)
      setCheckoutMsg(d.message || d.error)
      if (d.success) { await load(); notifyDataChanged() }
    } catch (e) { setCheckoutMsg('ERROR: ' + e.message) }
  }

  const handleMerge = async () => {
    if (!mergeSource) return setMergeMsg('ERROR: select source branch')
    try {
      const d = await postBranch('merge', mergeSource)
      setMergeMsg(d.message || d.error)
      if (d.success) { await load(); notifyDataChanged() }
    } catch (e) { setMergeMsg('ERROR: ' + e.message) }
  }

  const handleTagCreate = async () => {
    if (!tagName.trim() || !tagCommitId.trim()) return setTagCreateMsg('ERROR: tag name and commit required')
    try {
      const d = await postTag('create', tagName.trim(), tagCommitId.trim())
      setTagCreateMsg(d.message || d.error)
      if (d.success) { await load(); notifyDataChanged(); setTagName('') }
    } catch (e) { setTagCreateMsg('ERROR: ' + e.message) }
  }

  const handleTagDelete = async () => {
    if (!deleteTagName) return setTagDeleteMsg('ERROR: select a tag')
    try {
      const d = await postTag('delete', deleteTagName)
      setTagDeleteMsg(d.message || d.error)
      if (d.success) { await load(); notifyDataChanged() }
    } catch (e) { setTagDeleteMsg('ERROR: ' + e.message) }
  }

  const otherBranches = history.branches.filter(b => b !== history.currentBranch)
  const tagNames      = Object.keys(history.tags || {})

  if (loading) return <div className="flex items-center justify-center h-64 text-purple-400 animate-pulse">Loading…</div>

  return (
    <div className="mx-auto max-w-4xl px-6 py-8 animate-fade-in space-y-6">
      <div className="mb-2">
        <h1 className="text-2xl font-black text-purple-950 mb-1">Branches &amp; Tags</h1>
        <p className="text-slate-500 text-sm">Manage branches and tags in your repository.</p>
      </div>

      {/* Current branch banner */}
      <div className="flex items-center gap-4 bg-gradient-to-r from-purple-600 to-indigo-600 rounded-2xl px-6 py-4 text-white shadow-lg shadow-purple-200">
        <span className="text-3xl">🌿</span>
        <div>
          <p className="text-xs opacity-75 uppercase tracking-widest mb-0.5">Current Branch</p>
          <p className="text-2xl font-black font-mono">{history.currentBranch}</p>
        </div>
        <div className="ml-auto text-right text-sm opacity-80">
          <p className="text-xs opacity-75 mb-0.5">All branches</p>
          <p className="font-mono">{history.branches.join(', ')}</p>
        </div>
      </div>

      {error && <div className="text-red-600 text-sm bg-red-50 border border-red-200 rounded-xl px-4 py-3">⚠ {error}</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <SectionCard title="Create Branch" icon="✨">
          <input id="bp-new-branch" className={inputCls} value={newBranch}
            onChange={e => setNewBranch(e.target.value)} placeholder="feature/my-feature" />
          <button id="bp-create-btn" className={btnPrimary} onClick={handleCreate}>➕ Create Branch</button>
          <StatusMsg msg={createMsg} onClear={() => setCreateMsg('')} />
        </SectionCard>

        <SectionCard title="Checkout Branch" icon="🔀">
          <select id="bp-checkout-select" className={selectCls} value={checkoutTarget} onChange={e => setCheckoutTarget(e.target.value)}>
            <option value="">— Select branch —</option>
            {history.branches.map(b => <option key={b} value={b}>{b}{b === history.currentBranch ? ' (current)' : ''}</option>)}
          </select>
          <button id="bp-checkout-btn" className={btnSecondary} onClick={handleCheckout}>⚡ Checkout</button>
          <StatusMsg msg={checkoutMsg} onClear={() => setCheckoutMsg('')} />
        </SectionCard>

        <SectionCard title="Merge Branch" icon="🔗">
          <p className="text-xs text-slate-500">Merge into: <span className="text-purple-700 font-mono font-semibold">{history.currentBranch}</span></p>
          <select id="bp-merge-select" className={selectCls} value={mergeSource} onChange={e => setMergeSource(e.target.value)}>
            <option value="">— Select source branch —</option>
            {otherBranches.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
          <button id="bp-merge-btn"
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm bg-blue-600 text-white shadow-md shadow-blue-200 hover:-translate-y-0.5 transition-all"
            onClick={handleMerge}>
            🔗 Merge into {history.currentBranch}
          </button>
          <StatusMsg msg={mergeMsg} onClear={() => setMergeMsg('')} />
        </SectionCard>

        <SectionCard title="Tags" icon="🏷️">
          <div className="space-y-3">
            <input id="bp-tag-name" className={inputCls} value={tagName} onChange={e => setTagName(e.target.value)} placeholder="v1.0.0" />
            <select id="bp-tag-commit" className={selectCls} value={tagCommitId} onChange={e => setTagCommitId(e.target.value)}>
              <option value="">— Select commit —</option>
              {history.commits.map(c => <option key={c.id} value={c.id}>[{c.id.slice(0,6)}] {c.message.slice(0,28)}</option>)}
            </select>
            <button id="bp-tag-create-btn" className={btnPrimary} onClick={handleTagCreate}>🏷️ Create Tag</button>
            <StatusMsg msg={tagCreateMsg} onClear={() => setTagCreateMsg('')} />
          </div>
          {tagNames.length > 0 && (
            <div className="pt-3 border-t border-purple-100 space-y-2">
              <p className="text-xs text-slate-400">Delete tag</p>
              <select id="bp-tag-delete-select" className={selectCls} value={deleteTagName} onChange={e => setDeleteTagName(e.target.value)}>
                <option value="">— Select tag —</option>
                {tagNames.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              <button id="bp-tag-delete-btn" className={btnDanger} onClick={handleTagDelete}>🗑️ Delete Tag</button>
              <StatusMsg msg={tagDeleteMsg} onClear={() => setTagDeleteMsg('')} />
            </div>
          )}
          {tagNames.length === 0 && <p className="text-xs text-slate-400">No tags yet.</p>}
        </SectionCard>
      </div>
    </div>
  )
}
