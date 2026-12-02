import { useState, useMemo, useRef, useEffect } from 'react'

function getFileBadge(name) {
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : ''
  switch (ext) {
    case 'cpp':
    case 'cc':
    case 'cxx':
    case 'c':
      return { text: 'C+', cls: 'bg-blue-100 text-blue-700' }
    case 'h':
    case 'hpp':
      return { text: 'H', cls: 'bg-indigo-100 text-indigo-700' }
    case 'js':
    case 'mjs':
      return { text: 'JS', cls: 'bg-amber-100 text-amber-700' }
    case 'jsx':
      return { text: 'JX', cls: 'bg-cyan-100 text-cyan-700' }
    case 'ts':
    case 'tsx':
      return { text: 'TS', cls: 'bg-sky-100 text-sky-700' }
    case 'py':
      return { text: 'PY', cls: 'bg-emerald-100 text-emerald-700' }
    case 'html':
      return { text: '<>', cls: 'bg-orange-100 text-orange-700' }
    case 'css':
      return { text: '#', cls: 'bg-purple-100 text-purple-700' }
    case 'json':
      return { text: '{}', cls: 'bg-yellow-100 text-yellow-700' }
    case 'md':
      return { text: 'MD', cls: 'bg-slate-200 text-slate-700' }
    default:
      return { text: '•', cls: 'bg-slate-100 text-slate-500' }
  }
}

function buildTree(files, folders) {
  const root = { name: '', path: '', type: 'folder', children: {} }

  const ensureFolder = (folderPath) => {
    if (!folderPath) return root
    const parts = folderPath.split('/').filter(Boolean)
    let cur = root
    let acc = ''
    for (const part of parts) {
      acc = acc ? `${acc}/${part}` : part
      if (!cur.children[part]) {
        cur.children[part] = { name: part, path: acc, type: 'folder', children: {} }
      }
      cur = cur.children[part]
    }
    return cur
  }

  for (const f of folders) {
    ensureFolder(f)
  }

  for (const file of files) {
    const parts = file.path.split('/').filter(Boolean)
    const fileName = parts.pop()
    const parent = ensureFolder(parts.join('/'))
    parent.children[fileName] = {
      name: fileName,
      path: file.path,
      type: 'file',
      status: file.status,
    }
  }

  const sortNode = (node) => {
    const entries = Object.values(node.children)
    entries.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1
      return a.name.localeCompare(b.name)
    })
    return entries.map((child) =>
      child.type === 'folder'
        ? { ...child, sortedChildren: sortNode(child) }
        : child
    )
  }

  return sortNode(root)
}

function InlineInput({ initialValue = '', placeholder, onSubmit, onCancel }) {
  const [val, setVal] = useState(initialValue)
  const inputRef = useRef(null)
  const doneRef = useRef(false)

  useEffect(() => {
    inputRef.current?.focus()
    if (initialValue) inputRef.current?.select()
  }, [initialValue])

  const cancel = () => {
    if (doneRef.current) return
    doneRef.current = true
    onCancel()
  }

  const submit = () => {
    if (doneRef.current) return
    doneRef.current = true
    const trimmed = val.trim()
    if (!trimmed) {
      onCancel()
      return
    }
    onSubmit(trimmed)
  }

  return (
    <input
      ref={inputRef}
      value={val}
      placeholder={placeholder}
      onChange={(e) => setVal(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          submit()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          cancel()
        }
      }}
      onBlur={submit}
      className="w-full bg-white border border-purple-400 rounded-md px-2 py-0.5 text-xs font-mono text-slate-800 focus:ring-2 focus:ring-purple-200"
    />
  )
}

export default function FileExplorer({
  files = [],
  folders = [],
  deletedFromHead = [],
  dirtyMap = {},
  activeFile = '',
  currentBranch = 'main',
  onSelectFile,
  onCreateFile,
  onCreateFolder,
  onRenameEntry,
  onDeleteEntry,
  onRefresh,
}) {
  const [expanded, setExpanded] = useState({})
  const [creating, setCreating] = useState(null) // { type: 'file'|'folder', parentPath: '' }
  const [renamingPath, setRenamingPath] = useState('')
  const [confirmDeletePath, setConfirmDeletePath] = useState('')
  const [selectedFolder, setSelectedFolder] = useState('')

  const tree = useMemo(() => buildTree(files, folders), [files, folders])

  // Auto-expand any newly created folders
  useEffect(() => {
    if (folders.length === 0) return
    setExpanded((prev) => {
      const next = { ...prev }
      for (const f of folders) {
        if (next[f] === undefined) next[f] = true
      }
      return next
    })
  }, [folders])

  const toggleFolder = (path) => {
    setSelectedFolder(path)
    setExpanded((prev) => ({ ...prev, [path]: prev[path] === false ? true : !prev[path] }))
  }

  const startCreate = (type, parentPath = '') => {
    if (parentPath) {
      setExpanded((prev) => ({ ...prev, [parentPath]: true }))
    }
    setRenamingPath('')
    setConfirmDeletePath('')
    setCreating({ type, parentPath })
  }

  const handleCreateSubmit = async (rawName) => {
    if (!creating) return
    const clean = rawName.replace(/^\/+|\/+$/g, '')
    if (!clean) {
      setCreating(null)
      return
    }
    const fullPath = creating.parentPath ? `${creating.parentPath}/${clean}` : clean
    const mode = creating.type
    setCreating(null)
    if (mode === 'file') {
      await onCreateFile(fullPath)
    } else {
      await onCreateFolder(fullPath)
    }
  }

  const collapseAll = () => {
    const next = {}
    for (const f of folders) next[f] = false
    setExpanded(next)
  }

  const pendingItems = useMemo(() => {
    const items = []
    for (const f of files) {
      const isDirty = !!dirtyMap[f.path]
      if (f.status === 'untracked' || f.status === 'modified' || isDirty) {
        items.push({
          path: f.path,
          badge: f.status === 'untracked' ? 'U' : 'M',
          type: f.status === 'untracked' ? 'untracked' : 'modified',
        })
      }
    }
    for (const d of deletedFromHead) {
      items.push({ path: d, badge: 'D', type: 'deleted' })
    }
    return items
  }, [files, deletedFromHead, dirtyMap])

  const renderCreatingRow = (depth) => {
    if (!creating) return null
    return (
      <div
        className="flex items-center gap-1.5 py-1 pr-2"
        style={{ paddingLeft: `${depth * 14 + 10}px` }}
      >
        <span className="text-xs shrink-0">
          {creating.type === 'folder' ? '📁' : '📄'}
        </span>
        <InlineInput
          placeholder={creating.type === 'folder' ? 'folder/subfolder' : 'filename.cpp'}
          onSubmit={handleCreateSubmit}
          onCancel={() => setCreating(null)}
        />
      </div>
    )
  }

  const renderNodes = (nodes, depth = 0) => {
    return nodes.map((node) => {
      if (node.type === 'folder') {
        const isOpen = expanded[node.path] !== false
        const isRenaming = renamingPath === node.path
        const isConfirmDel = confirmDeletePath === node.path
        const isCreatingHere = creating && creating.parentPath === node.path

        return (
          <div key={node.path}>
            <div
              onClick={() => toggleFolder(node.path)}
              className={`group flex items-center gap-1.5 py-1 pr-2 cursor-pointer select-none rounded-lg mx-1 transition-colors ${
                selectedFolder === node.path
                  ? 'bg-purple-50 text-purple-900'
                  : 'text-slate-700 hover:bg-purple-50/70'
              }`}
              style={{ paddingLeft: `${depth * 14 + 8}px` }}
            >
              <span className="text-[10px] text-slate-400 w-3 text-center shrink-0">
                {isOpen ? '▾' : '▸'}
              </span>
              <span className="text-sm shrink-0">{isOpen ? '📂' : '📁'}</span>

              {isRenaming ? (
                <InlineInput
                  initialValue={node.name}
                  onSubmit={async (newName) => {
                    setRenamingPath('')
                    const parent = node.path.includes('/')
                      ? node.path.slice(0, node.path.lastIndexOf('/'))
                      : ''
                    const nextPath = parent ? `${parent}/${newName}` : newName
                    if (nextPath !== node.path) {
                      await onRenameEntry(node.path, nextPath, true)
                    }
                  }}
                  onCancel={() => setRenamingPath('')}
                />
              ) : (
                <span className="text-xs font-medium truncate flex-1">{node.name}</span>
              )}

              {isConfirmDel ? (
                <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button
                    title="Confirm delete folder"
                    onClick={() => {
                      setConfirmDeletePath('')
                      onDeleteEntry(node.path, true)
                    }}
                    className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-600 text-white hover:bg-red-700"
                  >
                    Del
                  </button>
                  <button
                    title="Cancel"
                    onClick={() => setConfirmDeletePath('')}
                    className="text-[10px] px-1 py-0.5 rounded bg-slate-200 text-slate-600 hover:bg-slate-300"
                  >
                    ✕
                  </button>
                </div>
              ) : !isRenaming && (
                <div
                  className="hidden group-hover:flex items-center gap-0.5 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    title="New file in folder"
                    onClick={() => startCreate('file', node.path)}
                    className="p-0.5 rounded hover:bg-purple-200/70 text-[11px] text-slate-500 hover:text-purple-800"
                  >
                    📄+
                  </button>
                  <button
                    title="New subfolder"
                    onClick={() => startCreate('folder', node.path)}
                    className="p-0.5 rounded hover:bg-purple-200/70 text-[11px] text-slate-500 hover:text-purple-800"
                  >
                    📁+
                  </button>
                  <button
                    title="Rename folder"
                    onClick={() => setRenamingPath(node.path)}
                    className="p-0.5 rounded hover:bg-purple-200/70 text-[11px] text-slate-500 hover:text-purple-800"
                  >
                    ✏️
                  </button>
                  <button
                    title="Delete folder"
                    onClick={() => setConfirmDeletePath(node.path)}
                    className="p-0.5 rounded hover:bg-red-100 text-[11px] text-slate-500 hover:text-red-600"
                  >
                    🗑️
                  </button>
                </div>
              )}
            </div>

            {isOpen && (
              <div>
                {isCreatingHere && renderCreatingRow(depth + 1)}
                {renderNodes(node.sortedChildren || [], depth + 1)}
              </div>
            )}
          </div>
        )
      }

      // File node
      const badge = getFileBadge(node.name)
      const isActive = activeFile === node.path
      const isDirty = !!dirtyMap[node.path]
      const isRenaming = renamingPath === node.path
      const isConfirmDel = confirmDeletePath === node.path

      const statusChar = isDirty
        ? '●'
        : node.status === 'untracked'
        ? 'U'
        : node.status === 'modified'
        ? 'M'
        : ''
      const statusCls = isDirty
        ? 'text-purple-600'
        : node.status === 'untracked'
        ? 'text-emerald-600'
        : node.status === 'modified'
        ? 'text-amber-600'
        : ''

      return (
        <div
          key={node.path}
          onClick={() => {
            const parent = node.path.includes('/')
              ? node.path.slice(0, node.path.lastIndexOf('/'))
              : ''
            setSelectedFolder(parent)
            onSelectFile(node.path)
          }}
          className={`group flex items-center gap-1.5 py-1 pr-2 cursor-pointer select-none rounded-lg mx-1 transition-colors ${
            isActive
              ? 'bg-purple-600 text-white shadow-sm'
              : 'text-slate-700 hover:bg-purple-50/80'
          }`}
          style={{ paddingLeft: `${depth * 14 + 20}px` }}
        >
          <span
            className={`text-[9px] font-bold px-1 py-0.5 rounded shrink-0 leading-none ${
              isActive ? 'bg-white/20 text-white' : badge.cls
            }`}
          >
            {badge.text}
          </span>

          {isRenaming ? (
            <InlineInput
              initialValue={node.name}
              onSubmit={async (newName) => {
                setRenamingPath('')
                const parent = node.path.includes('/')
                  ? node.path.slice(0, node.path.lastIndexOf('/'))
                  : ''
                const nextPath = parent ? `${parent}/${newName}` : newName
                if (nextPath !== node.path) {
                  await onRenameEntry(node.path, nextPath, false)
                }
              }}
              onCancel={() => setRenamingPath('')}
            />
          ) : (
            <span className="text-xs font-mono truncate flex-1">{node.name}</span>
          )}

          {isConfirmDel ? (
            <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
              <button
                title="Confirm delete file"
                onClick={() => {
                  setConfirmDeletePath('')
                  onDeleteEntry(node.path, false)
                }}
                className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-600 text-white hover:bg-red-700"
              >
                Del
              </button>
              <button
                title="Cancel"
                onClick={() => setConfirmDeletePath('')}
                className="text-[10px] px-1 py-0.5 rounded bg-slate-200 text-slate-700 hover:bg-slate-300"
              >
                ✕
              </button>
            </div>
          ) : !isRenaming && (
            <>
              <div
                className="hidden group-hover:flex items-center gap-0.5 shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  title="Rename file"
                  onClick={() => setRenamingPath(node.path)}
                  className={`p-0.5 rounded text-[11px] ${
                    isActive
                      ? 'hover:bg-white/20 text-white'
                      : 'hover:bg-purple-200/70 text-slate-500 hover:text-purple-800'
                  }`}
                >
                  ✏️
                </button>
                <button
                  title="Delete file"
                  onClick={() => setConfirmDeletePath(node.path)}
                  className={`p-0.5 rounded text-[11px] ${
                    isActive
                      ? 'hover:bg-red-500/80 text-white'
                      : 'hover:bg-red-100 text-slate-500 hover:text-red-600'
                  }`}
                >
                  🗑️
                </button>
              </div>
              {statusChar && (
                <span
                  className={`text-[10px] font-bold shrink-0 w-3 text-center ${
                    isActive ? 'text-white/90' : statusCls
                  }`}
                  title={
                    isDirty
                      ? 'Unsaved edits'
                      : node.status === 'untracked'
                      ? 'Untracked (new)'
                      : 'Modified'
                  }
                >
                  {statusChar}
                </span>
              )}
            </>
          )}
        </div>
      )
    })
  }

  return (
    <aside className="w-full lg:w-72 shrink-0 bg-white border border-purple-100 rounded-2xl shadow-sm flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-3.5 py-2.5 bg-purple-50/70 border-b border-purple-100 flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-widest text-purple-800">
          Explorer
        </span>
        <div className="flex items-center gap-1">
          <button
            id="explorer-new-file"
            title="New File"
            onClick={() => startCreate('file', selectedFolder)}
            className="px-1.5 py-1 rounded-lg text-xs text-purple-700 hover:bg-purple-200/60 transition-colors"
          >
            📄+
          </button>
          <button
            id="explorer-new-folder"
            title="New Folder"
            onClick={() => startCreate('folder', selectedFolder)}
            className="px-1.5 py-1 rounded-lg text-xs text-purple-700 hover:bg-purple-200/60 transition-colors"
          >
            📁+
          </button>
          <button
            title="Collapse All Folders"
            onClick={collapseAll}
            className="px-1.5 py-1 rounded-lg text-xs text-slate-500 hover:bg-purple-100 transition-colors"
          >
            ⊟
          </button>
          <button
            title="Refresh Explorer"
            onClick={onRefresh}
            className="px-1.5 py-1 rounded-lg text-xs text-slate-500 hover:bg-purple-100 transition-colors"
          >
            ↻
          </button>
        </div>
      </div>

      {/* Root Folder Bar */}
      <div
        onClick={() => setSelectedFolder('')}
        className={`px-3 py-2 border-b border-purple-50 flex items-center justify-between cursor-pointer text-xs font-semibold ${
          selectedFolder === '' ? 'bg-purple-50/40 text-purple-950' : 'text-slate-700 hover:bg-slate-50'
        }`}
      >
        <span className="flex items-center gap-1.5 truncate">
          <span>🗂️</span>
          <span className="uppercase tracking-wider text-[11px]">workspace</span>
        </span>
        <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-purple-100 text-purple-700">
          ⬡ {currentBranch}
        </span>
      </div>

      {/* Tree */}
      <div className="flex-1 overflow-y-auto py-2 min-h-[240px] max-h-[420px]">
        {creating && creating.parentPath === '' && renderCreatingRow(0)}

        {tree.length === 0 && !creating ? (
          <div className="px-4 py-8 text-center space-y-2.5">
            <p className="text-2xl">📂</p>
            <p className="text-xs text-slate-500 leading-relaxed">
              Your workspace is empty. Create files and folders to build your project.
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                onClick={() => startCreate('file', '')}
                className="px-2.5 py-1.5 rounded-lg bg-purple-600 text-white text-xs font-medium hover:bg-purple-700"
              >
                + New File
              </button>
              <button
                onClick={() => startCreate('folder', '')}
                className="px-2.5 py-1.5 rounded-lg bg-purple-50 border border-purple-200 text-purple-700 text-xs font-medium hover:bg-purple-100"
              >
                + New Folder
              </button>
            </div>
          </div>
        ) : (
          renderNodes(tree, 0)
        )}
      </div>

      {/* Pending Changes Summary */}
      <div className="border-t border-purple-100 bg-slate-50/70 px-3.5 py-2.5">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
            Changes vs HEAD
          </span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-purple-100 text-purple-700 font-semibold">
            {pendingItems.length}
          </span>
        </div>
        {pendingItems.length === 0 ? (
          <p className="text-[11px] text-slate-400">Working tree clean.</p>
        ) : (
          <div className="space-y-1 max-h-28 overflow-y-auto pr-1">
            {pendingItems.map((item) => (
              <div
                key={`${item.type}-${item.path}`}
                onClick={() => item.type !== 'deleted' && onSelectFile(item.path)}
                className={`flex items-center justify-between gap-2 text-[11px] font-mono px-2 py-0.5 rounded ${
                  item.type !== 'deleted'
                    ? 'cursor-pointer hover:bg-purple-100/60 text-slate-700'
                    : 'text-red-500 line-through'
                }`}
              >
                <span className="truncate">{item.path}</span>
                <span
                  className={`font-bold shrink-0 ${
                    item.badge === 'U'
                      ? 'text-emerald-600'
                      : item.badge === 'M'
                      ? 'text-amber-600'
                      : 'text-red-600'
                  }`}
                >
                  {item.badge}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  )
}
