import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import {
  getWorkspace,
  getHistory,
  postBranch,
  saveWorkspaceFile,
  createWorkspaceFolder,
  deleteWorkspaceEntry,
  renameWorkspaceEntry,
  postCommit,
  postCommitBatch,
} from '../api.js'
import FileExplorer from '../components/FileExplorer.jsx'
import CodeEditor from '../components/CodeEditor.jsx'
import { useAuth } from '../context/AuthContext.jsx'

function notifyDataChanged() {
  window.dispatchEvent(new CustomEvent('minigit-updated'))
}

function Toast({ toast }) {
  if (!toast) return null
  const ok = toast.type !== 'error'
  return (
    <div
      className={`toast-anim fixed top-20 right-6 z-50 flex items-start gap-3 px-5 py-4 rounded-2xl shadow-xl border max-w-sm ${
        ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'
      }`}
    >
      <span className="text-xl mt-0.5">{ok ? '✅' : '❌'}</span>
      <div>
        <p className="font-semibold text-sm">{ok ? 'Success' : 'Error'}</p>
        <p className="text-xs opacity-75 mt-0.5">{toast.message}</p>
      </div>
    </div>
  )
}

const inputCls = `w-full bg-white border border-purple-200 rounded-xl px-4 py-2 text-slate-800
  placeholder-slate-400 focus:border-purple-500 focus:ring-2 focus:ring-purple-100
  transition-all text-sm shadow-sm`

const btnPrimary = `flex items-center gap-1.5 px-4 py-2 rounded-xl font-semibold text-xs sm:text-sm
  bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-md shadow-purple-200
  hover:shadow-purple-300 hover:-translate-y-0.5 disabled:opacity-40 disabled:cursor-not-allowed disabled:transform-none transition-all`

const btnSecondary = `flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-semibold text-xs sm:text-sm
  bg-purple-50 border border-purple-200 text-purple-700 hover:bg-purple-100
  disabled:opacity-40 disabled:cursor-not-allowed transition-all`

const btnDanger = `flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-semibold text-xs sm:text-sm
  bg-red-50 border border-red-200 text-red-600 hover:bg-red-100
  disabled:opacity-40 disabled:cursor-not-allowed transition-all`

export default function WorkspacePage() {
  const location = useLocation()
  const { activeRepoId, activeRepo } = useAuth()

  const [wsFiles, setWsFiles] = useState([])        // [{ path, content, status }]
  const [wsFolders, setWsFolders] = useState([])    // ['src', 'src/utils']
  const [deletedFromHead, setDeletedFromHead] = useState([])
  const [currentBranch, setCurrentBranch] = useState('main')
  const [branches, setBranches] = useState(['main'])
  const [showNewBranch, setShowNewBranch] = useState(false)
  const [newBranchName, setNewBranchName] = useState('')
  const [branchBusy, setBranchBusy] = useState(false)

  const [openTabs, setOpenTabs] = useState([])      // ['src/main.cpp', ...]
  const [activeFile, setActiveFile] = useState('')
  const [drafts, setDrafts] = useState({})          // { path: unsavedText }

  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [wsLoading, setWsLoading] = useState(true)
  const [toast, setToast] = useState(null)
  const [restored, setRestored] = useState(false)

  // Quick-create modal/inline bar for empty workspace welcome buttons
  const [quickNewType, setQuickNewType] = useState(null) // 'file' | 'folder' | null
  const [quickNewName, setQuickNewName] = useState('')

  const showToast = useCallback((msg, type = 'success') => {
    setToast({ message: msg, type })
    setTimeout(() => setToast(null), 2600)
  }, [])

  const diskContentRef = useRef({})

  const diskContentMap = useMemo(() => {
    const map = {}
    for (const f of wsFiles) map[f.path] = f.content
    return map
  }, [wsFiles])

  const dirtyMap = useMemo(() => {
    const map = {}
    for (const [path, text] of Object.entries(drafts)) {
      if (diskContentMap[path] !== undefined && text !== diskContentMap[path]) {
        map[path] = true
      }
    }
    return map
  }, [drafts, diskContentMap])

  const loadWorkspace = useCallback(async () => {
    try {
      const [data, hist] = await Promise.all([getWorkspace(), getHistory()])
      const files = data.files || []
      const folders = data.folders || []
      const prevDisk = diskContentRef.current
      const nextDisk = {}
      for (const f of files) nextDisk[f.path] = f.content
      diskContentRef.current = nextDisk

      setWsFiles(files)
      setWsFolders(folders)
      setDeletedFromHead(data.deletedFromHead || [])
      setCurrentBranch(data.currentBranch || 'main')
      setBranches(hist?.branches?.length ? hist.branches : [data.currentBranch || 'main'])

      const existingSet = new Set(files.map((f) => f.path))
      setOpenTabs((prev) => prev.filter((p) => existingSet.has(p)))
      setActiveFile((prev) => (prev && existingSet.has(prev) ? prev : (files[0]?.path || '')))
      setDrafts((prev) => {
        const next = { ...prev }
        for (const f of files) {
          const wasDirty =
            prev[f.path] !== undefined &&
            prevDisk[f.path] !== undefined &&
            prev[f.path] !== prevDisk[f.path]
          if (!wasDirty) {
            next[f.path] = f.content
          }
        }
        for (const k of Object.keys(next)) {
          if (!existingSet.has(k)) delete next[k]
        }
        return next
      })
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setWsLoading(false)
    }
  }, [showToast])

  useEffect(() => {
    setOpenTabs([])
    setActiveFile('')
    setDrafts({})
    diskContentRef.current = {}
    setWsLoading(true)
    loadWorkspace()
  }, [activeRepoId, loadWorkspace])

  useEffect(() => {
    const h = () => loadWorkspace()
    window.addEventListener('minigit-updated', h)
    return () => window.removeEventListener('minigit-updated', h)
  }, [loadWorkspace])

  // Handle "Restore to Workspace" navigation from HistoryPage
  useEffect(() => {
    if (!location.state?.filename) return
    const targetPath = location.state.filename
    const restoredContent = location.state.content ?? ''
    window.history.replaceState({}, '')

    ;(async () => {
      try {
        await saveWorkspaceFile(targetPath, restoredContent)
        setDrafts((prev) => ({ ...prev, [targetPath]: restoredContent }))
        setOpenTabs((prev) => (prev.includes(targetPath) ? prev : [...prev, targetPath]))
        setActiveFile(targetPath)
        setMessage(`restore: ${targetPath}`)
        setRestored(true)
        setTimeout(() => setRestored(false), 3000)
        await loadWorkspace()
      } catch (err) {
        showToast(err.message, 'error')
      }
    })()
  }, [location.state, loadWorkspace, showToast])

  const openFile = (path) => {
    setOpenTabs((prev) => (prev.includes(path) ? prev : [...prev, path]))
    setActiveFile(path)
    setDrafts((prev) => {
      if (prev[path] !== undefined) return prev
      return { ...prev, [path]: diskContentMap[path] ?? '' }
    })
  }

  const closeTab = (path, e) => {
    e?.stopPropagation()
    setOpenTabs((prev) => {
      const next = prev.filter((p) => p !== path)
      if (activeFile === path) {
        setActiveFile(next[next.length - 1] || '')
      }
      return next
    })
  }

  const handleCreateFile = async (path) => {
    try {
      const res = await saveWorkspaceFile(path, '')
      if (!res.success) return showToast(res.error || 'Could not create file', 'error')
      setDrafts((prev) => ({ ...prev, [path]: '' }))
      setOpenTabs((prev) => (prev.includes(path) ? prev : [...prev, path]))
      setActiveFile(path)
      await loadWorkspace()
      showToast(`Created ${path}`)
    } catch (err) {
      showToast(err.message, 'error')
    }
  }

  const handleCreateFolder = async (path) => {
    try {
      const res = await createWorkspaceFolder(path)
      if (!res.success) return showToast(res.error || 'Could not create folder', 'error')
      await loadWorkspace()
      showToast(`Created folder ${path}`)
    } catch (err) {
      showToast(err.message, 'error')
    }
  }

  const handleRenameEntry = async (oldPath, newPath, isFolder) => {
    try {
      const res = await renameWorkspaceEntry(oldPath, newPath)
      if (!res.success) return showToast(res.error || 'Rename failed', 'error')

      const remap = (p) => {
        if (p === oldPath) return newPath
        if (isFolder && p.startsWith(`${oldPath}/`)) {
          return `${newPath}/${p.slice(oldPath.length + 1)}`
        }
        return p
      }

      setOpenTabs((prev) => prev.map(remap))
      setActiveFile((prev) => (prev ? remap(prev) : ''))
      setDrafts((prev) => {
        const next = {}
        for (const [k, v] of Object.entries(prev)) next[remap(k)] = v
        return next
      })

      await loadWorkspace()
      showToast(`Renamed to ${newPath}`)
    } catch (err) {
      showToast(err.message, 'error')
    }
  }

  const handleDeleteEntry = async (path, isFolder) => {
    try {
      const res = await deleteWorkspaceEntry(path, isFolder)
      if (!res.success) return showToast(res.error || 'Delete failed', 'error')

      const matches = (p) => p === path || (isFolder && p.startsWith(`${path}/`))
      setOpenTabs((prev) => {
        const next = prev.filter((p) => !matches(p))
        if (matches(activeFile)) setActiveFile(next[next.length - 1] || '')
        return next
      })
      setDrafts((prev) => {
        const next = { ...prev }
        for (const k of Object.keys(next)) {
          if (matches(k)) delete next[k]
        }
        return next
      })

      await loadWorkspace()
      showToast(`Deleted ${path}`)
    } catch (err) {
      showToast(err.message, 'error')
    }
  }

  const handleSaveDraft = async (targetPath = activeFile) => {
    if (!targetPath) return
    const content = drafts[targetPath] ?? diskContentMap[targetPath] ?? ''
    try {
      await saveWorkspaceFile(targetPath, content)
      await loadWorkspace()
      showToast(`Saved ${targetPath}`)
    } catch (err) {
      showToast(err.message, 'error')
    }
  }

  // Persist all dirty editor buffers to workspace disk before committing
  const flushDirtyBuffers = async () => {
    const dirtyPaths = Object.keys(dirtyMap)
    for (const p of dirtyPaths) {
      await saveWorkspaceFile(p, drafts[p] ?? '')
    }
  }

  const pendingChangesCount = useMemo(() => {
    const changed = wsFiles.filter(
      (f) => f.status === 'untracked' || f.status === 'modified' || dirtyMap[f.path]
    ).length
    return changed + deletedFromHead.length
  }, [wsFiles, dirtyMap, deletedFromHead])

  const handleCommitActive = async () => {
    if (!activeFile) return showToast('Select or create a file first.', 'error')
    if (!message.trim()) return showToast('Commit message is required.', 'error')

    const content = drafts[activeFile] ?? diskContentMap[activeFile] ?? ''
    setLoading(true)
    try {
      await saveWorkspaceFile(activeFile, content)
      const data = await postCommit(activeFile, content, message.trim(), false)
      if (data.success) {
        showToast(`Committed ${activeFile} to ${currentBranch}! ID: ${data.commitId}`)
        setMessage('')
        await loadWorkspace()
        notifyDataChanged()
      } else {
        showToast(data.error || 'Commit failed.', 'error')
      }
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setLoading(false)
    }
  }

  const handleBranchSwitch = async (targetBranch) => {
    if (!targetBranch || targetBranch === currentBranch) return
    setBranchBusy(true)
    try {
      await flushDirtyBuffers()
      const d = await postBranch('checkout', targetBranch)
      if (d.success) {
        await loadWorkspace()
        notifyDataChanged()
        showToast(`Switched to branch '${targetBranch}'`)
      } else {
        showToast(d.error || d.message || 'Could not switch branch', 'error')
      }
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setBranchBusy(false)
    }
  }

  const handleCreateAndSwitchBranch = async (e) => {
    e.preventDefault()
    const name = newBranchName.trim()
    if (!name) return showToast('Branch name is required.', 'error')
    setBranchBusy(true)
    try {
      await flushDirtyBuffers()
      const c = await postBranch('create', name)
      if (!c.success) {
        setBranchBusy(false)
        return showToast(c.error || c.message || 'Could not create branch', 'error')
      }
      const sw = await postBranch('checkout', name)
      setNewBranchName('')
      setShowNewBranch(false)
      await loadWorkspace()
      notifyDataChanged()
      if (sw.success) {
        showToast(`Created & switched to branch '${name}'`)
      } else {
        showToast(`Created branch '${name}'`)
      }
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setBranchBusy(false)
    }
  }

  const handleCommitAll = async () => {
    if (!message.trim()) return showToast('Commit message is required.', 'error')
    setLoading(true)
    try {
      await flushDirtyBuffers()
      const fresh = await getWorkspace()
      const changes = []
      for (const f of fresh.files || []) {
        if (f.status === 'untracked' || f.status === 'modified') {
          changes.push({ filename: f.path, content: f.content, deleted: false })
        }
      }
      for (const d of fresh.deletedFromHead || []) {
        changes.push({ filename: d, content: '', deleted: true })
      }
      if (changes.length === 0) {
        setLoading(false)
        return showToast('No pending changes to commit.', 'error')
      }

      const data = await postCommitBatch(changes, message.trim())
      if (data.success) {
        showToast(`Committed ${changes.length} file(s)! ID: ${data.commitId}`)
        setMessage('')
        await loadWorkspace()
        notifyDataChanged()
      } else {
        showToast(data.error || 'Commit failed.', 'error')
      }
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setLoading(false)
    }
  }

  const activeContent = activeFile ? (drafts[activeFile] ?? diskContentMap[activeFile] ?? '') : ''

  return (
    <div className="mx-auto max-w-screen-xl px-4 sm:px-6 py-6 animate-fade-in">
      <Toast toast={toast} />

      {restored && (
        <div className="toast-anim fixed top-20 right-6 z-50 flex items-center gap-3 px-5 py-3 rounded-2xl shadow-xl border max-w-sm bg-blue-50 border-blue-200 text-blue-800">
          <span className="text-xl">♻️</span>
          <div>
            <p className="font-semibold text-sm">File Restored</p>
            <p className="text-xs opacity-75">Loaded into workspace from history.</p>
          </div>
        </div>
      )}

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-purple-950 flex items-center gap-2.5">
            Workspace IDE
            {activeRepo && (
              <span className="text-xs font-mono font-semibold bg-purple-100 text-purple-700 px-2.5 py-1 rounded-full">
                📦 {activeRepo.name}
              </span>
            )}
          </h1>
          <p className="text-slate-500 text-sm">
            Create folders &amp; files in the Explorer, pick or create a branch, and commit changes.
          </p>
        </div>

        {/* Inline Branch Switcher + New Branch Creator */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-white border border-purple-200 rounded-xl px-2.5 py-1.5 shadow-sm">
            <span className="text-purple-500 text-xs">⬡</span>
            <select
              id="ws-branch-select"
              value={currentBranch}
              disabled={branchBusy}
              onChange={(e) => handleBranchSwitch(e.target.value)}
              className="bg-transparent text-xs font-mono font-semibold text-purple-900 cursor-pointer focus:outline-none"
              title="Switch active branch"
            >
              {branches.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </div>

          {showNewBranch ? (
            <form onSubmit={handleCreateAndSwitchBranch} className="flex items-center gap-1.5">
              <input
                id="ws-new-branch-input"
                autoFocus
                value={newBranchName}
                onChange={(e) => setNewBranchName(e.target.value)}
                placeholder="feature/new-branch"
                className="bg-white border border-purple-300 rounded-xl px-3 py-1.5 text-xs font-mono text-slate-800 w-40 focus:border-purple-500 shadow-sm"
              />
              <button
                id="ws-new-branch-submit"
                type="submit"
                disabled={branchBusy || !newBranchName.trim()}
                className="px-3 py-1.5 rounded-xl bg-purple-600 text-white text-xs font-semibold hover:bg-purple-700 disabled:opacity-40"
              >
                {branchBusy ? '…' : 'Create'}
              </button>
              <button
                type="button"
                onClick={() => { setShowNewBranch(false); setNewBranchName('') }}
                className="px-2 py-1.5 text-xs text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </form>
          ) : (
            <button
              id="ws-new-branch-btn"
              onClick={() => setShowNewBranch(true)}
              className={btnSecondary}
              title="Create a new branch and switch to it"
            >
              🌿+ New Branch
            </button>
          )}
        </div>
      </div>

      {/* IDE Layout: Sidebar Explorer + Code Editor */}
      <div className="flex flex-col lg:flex-row gap-4 items-stretch">
        <FileExplorer
          files={wsFiles}
          folders={wsFolders}
          deletedFromHead={deletedFromHead}
          dirtyMap={dirtyMap}
          activeFile={activeFile}
          currentBranch={currentBranch}
          onSelectFile={openFile}
          onCreateFile={handleCreateFile}
          onCreateFolder={handleCreateFolder}
          onRenameEntry={handleRenameEntry}
          onDeleteEntry={handleDeleteEntry}
          onRefresh={loadWorkspace}
        />

        {/* Right Editor Pane */}
        <div className="flex-1 min-w-0 bg-white border border-purple-100 rounded-2xl shadow-sm flex flex-col overflow-hidden">
          {/* Open Tabs Bar */}
          <div className="flex items-center bg-purple-50/50 border-b border-purple-100 overflow-x-auto min-h-[40px]">
            {openTabs.length === 0 ? (
              <span className="px-4 text-xs text-slate-400">No open files</span>
            ) : (
              openTabs.map((tabPath) => {
                const name = tabPath.includes('/') ? tabPath.split('/').pop() : tabPath
                const isActive = tabPath === activeFile
                const isDirty = !!dirtyMap[tabPath]
                return (
                  <div
                    key={tabPath}
                    onClick={() => setActiveFile(tabPath)}
                    title={tabPath}
                    className={`group flex items-center gap-2 px-3.5 py-2 border-r border-purple-100 text-xs font-mono cursor-pointer shrink-0 transition-colors ${
                      isActive
                        ? 'bg-white text-purple-900 font-semibold border-t-2 border-t-purple-600'
                        : 'text-slate-500 hover:bg-white/70 hover:text-slate-800'
                    }`}
                  >
                    <span className="truncate max-w-[140px]">{name}</span>
                    {isDirty && <span className="text-purple-600 text-[10px]" title="Unsaved changes">●</span>}
                    <button
                      onClick={(e) => closeTab(tabPath, e)}
                      className="text-slate-400 hover:text-red-500 rounded px-0.5 leading-none"
                      title="Close tab"
                    >
                      ×
                    </button>
                  </div>
                )
              })
            )}
          </div>

          {/* Breadcrumb + Save Draft */}
          {activeFile && (
            <div className="px-4 py-2 bg-white border-b border-purple-50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-mono text-slate-500 truncate">
                <span className="text-purple-500">workspace</span>
                {activeFile.split('/').map((seg, i, arr) => (
                  <span key={i} className="flex items-center gap-1.5">
                    <span className="text-slate-300">/</span>
                    <span className={i === arr.length - 1 ? 'text-purple-900 font-semibold' : ''}>
                      {seg}
                    </span>
                  </span>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  id="ws-save-btn"
                  onClick={() => handleSaveDraft(activeFile)}
                  disabled={!dirtyMap[activeFile]}
                  className={btnSecondary}
                >
                  💾 Save Draft
                </button>
                <button
                  id="ws-delete-btn"
                  onClick={() => handleDeleteEntry(activeFile, false)}
                  className={btnDanger}
                >
                  🗑️ Delete
                </button>
              </div>
            </div>
          )}

          {/* Editor or Welcome Screen */}
          {wsLoading ? (
            <div className="flex-1 min-h-[380px] flex items-center justify-center text-purple-400 text-sm animate-pulse">
              Loading workspace…
            </div>
          ) : activeFile ? (
            <CodeEditor
              filename={activeFile}
              content={activeContent}
              onChange={(val) => setDrafts((prev) => ({ ...prev, [activeFile]: val }))}
              onSave={() => handleSaveDraft(activeFile)}
            />
          ) : (
            <div className="flex-1 min-h-[380px] flex flex-col items-center justify-center p-8 text-center">
              <div className="w-14 h-14 rounded-2xl bg-purple-50 border border-purple-100 flex items-center justify-center text-2xl mb-4">
                🧑‍💻
              </div>
              <h2 className="text-base font-bold text-purple-950 mb-1">
                Start building your project
              </h2>
              <p className="text-xs text-slate-500 max-w-sm mb-5 leading-relaxed">
                Use the Explorer sidebar on the left to create folders and multiple files (like{' '}
                <code className="font-mono text-purple-700">src/main.cpp</code> or{' '}
                <code className="font-mono text-purple-700">utils/helper.h</code>), edit them in tabs, and commit them together.
              </p>

              {quickNewType ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault()
                    const clean = quickNewName.trim().replace(/^\/+|\/+$/g, '')
                    if (!clean) return
                    const mode = quickNewType
                    setQuickNewType(null)
                    setQuickNewName('')
                    if (mode === 'file') await handleCreateFile(clean)
                    else await handleCreateFolder(clean)
                  }}
                  className="flex items-center gap-2 w-full max-w-xs"
                >
                  <input
                    autoFocus
                    className={inputCls}
                    value={quickNewName}
                    onChange={(e) => setQuickNewName(e.target.value)}
                    placeholder={quickNewType === 'file' ? 'e.g. src/main.cpp' : 'e.g. src/components'}
                  />
                  <button type="submit" className={btnPrimary}>
                    Create
                  </button>
                  <button
                    type="button"
                    onClick={() => { setQuickNewType(null); setQuickNewName('') }}
                    className="text-xs text-slate-400 hover:text-slate-600 px-2"
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button onClick={() => setQuickNewType('file')} className={btnPrimary}>
                    📄+ New File
                  </button>
                  <button onClick={() => setQuickNewType('folder')} className={btnSecondary}>
                    📁+ New Folder
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Commit Bar */}
          <div className="p-4 bg-purple-50/40 border-t border-purple-100 space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <input
                id="ws-commit-message"
                className={inputCls}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault()
                    handleCommitAll()
                  }
                }}
                placeholder="Commit message (e.g. Add project structure and main logic)"
              />
              <div className="flex items-center gap-2 shrink-0">
                <button
                  id="ws-commit-btn"
                  className={btnSecondary}
                  onClick={handleCommitActive}
                  disabled={loading || !activeFile}
                  title="Commit only the currently open file"
                >
                  💾 Commit File
                </button>
                <button
                  id="ws-commit-all-btn"
                  className={btnPrimary}
                  onClick={handleCommitAll}
                  disabled={loading || pendingChangesCount === 0}
                  title="Commit all new, modified, and deleted files in workspace"
                >
                  <span>{loading ? '⏳' : '🚀'}</span>
                  {loading ? 'Committing…' : `Commit All (${pendingChangesCount})`}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tip */}
      <div className="mt-4 flex items-start gap-3 bg-purple-50 border border-purple-200 rounded-2xl px-5 py-3.5">
        <span className="text-lg mt-0.5">💡</span>
        <div className="text-xs sm:text-sm">
          <span className="font-semibold text-purple-800">Tip: </span>
          <span className="text-slate-500">
            Create nested files directly like <code className="font-mono text-purple-700">src/app.cpp</code> or use{' '}
            <span className="font-medium text-purple-700">📁+ New Folder</span>. Use{' '}
            <span className="font-medium text-purple-700">Commit All</span> to snapshot multiple changed files in a single DAG node.
          </span>
        </div>
      </div>
    </div>
  )
}
