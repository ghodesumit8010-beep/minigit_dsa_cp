import { useState, useCallback, useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { postCommit } from '../api.js'

function notifyDataChanged() {
  window.dispatchEvent(new CustomEvent('minigit-updated'))
}

function Toast({ toast }) {
  if (!toast) return null
  const ok = toast.type !== 'error'
  return (
    <div className={`toast-anim fixed top-20 right-6 z-50 flex items-start gap-3 px-5 py-4 rounded-2xl shadow-xl border max-w-sm
      ${ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
      <span className="text-xl mt-0.5">{ok ? '✅' : '❌'}</span>
      <div>
        <p className="font-semibold text-sm">{ok ? 'Success' : 'Error'}</p>
        <p className="text-xs opacity-75 mt-0.5">{toast.message}</p>
      </div>
    </div>
  )
}

const inputCls = `w-full bg-white border border-purple-200 rounded-xl px-4 py-2.5 text-slate-800
  placeholder-slate-400 focus:border-purple-500 focus:ring-2 focus:ring-purple-100
  transition-all text-sm shadow-sm`

const btnPrimary = `flex items-center gap-2 px-6 py-2.5 rounded-xl font-semibold text-sm
  bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-md shadow-purple-200
  hover:shadow-purple-300 hover:-translate-y-0.5 disabled:opacity-40 disabled:cursor-not-allowed disabled:transform-none transition-all`

const btnDanger = `flex items-center gap-2 px-6 py-2.5 rounded-xl font-semibold text-sm
  bg-red-50 border border-red-200 text-red-600 hover:bg-red-100
  disabled:opacity-40 disabled:cursor-not-allowed transition-all`

export default function WorkspacePage() {
  const location = useLocation()
  const [filename, setFilename] = useState('main.cpp')
  const [content, setContent]   = useState('')
  const [message, setMessage]   = useState('')
  const [loading, setLoading]   = useState(false)
  const [toast, setToast]       = useState(null)
  const [restored, setRestored] = useState(false)

  useEffect(() => {
    if (location.state?.filename) {
      setFilename(location.state.filename)
      setContent(location.state.content ?? '')
      setMessage(`restore: ${location.state.filename}`)
      setRestored(true)
      setTimeout(() => setRestored(false), 3000)
      window.history.replaceState({}, '')
    }
  }, [location.state])

  const showToast = useCallback((msg, type = 'success') => {
    setToast({ message: msg, type })
    setTimeout(() => setToast(null), 2500)
  }, [])

  const handleCommit = async () => {
    if (!filename.trim()) return showToast('Filename is required.', 'error')
    if (!message.trim())  return showToast('Commit message is required.', 'error')
    setLoading(true)
    try {
      const data = await postCommit(filename.trim(), content, message.trim())
      if (data.success) {
        showToast(`Committed! ID: ${data.commitId}`)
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

  const handleDelete = async () => {
    if (!filename.trim()) return showToast('Filename is required.', 'error')
    setLoading(true)
    try {
      const data = await postCommit(filename.trim(), '', `deleted: ${filename.trim()}`)
      if (data.success) {
        showToast(`"${filename}" deleted. ID: ${data.commitId}`)
        setContent('')
        notifyDataChanged()
      } else {
        showToast(data.error || 'Delete failed.', 'error')
      }
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-6 py-8 animate-fade-in">
      <Toast toast={toast} />

      {restored && (
        <div className="toast-anim fixed top-20 right-6 z-50 flex items-center gap-3 px-5 py-3 rounded-2xl shadow-xl border max-w-sm bg-blue-50 border-blue-200 text-blue-800">
          <span className="text-xl">♻️</span>
          <div>
            <p className="font-semibold text-sm">File Restored</p>
            <p className="text-xs opacity-75">Editor pre-filled from history.</p>
          </div>
        </div>
      )}

      <div className="mb-8">
        <h1 className="text-2xl font-black text-purple-950 mb-1">Workspace</h1>
        <p className="text-slate-500 text-sm">Write or edit a file and commit it to the current branch.</p>
      </div>

      <div className="bg-white border border-purple-100 rounded-2xl p-6 space-y-5 shadow-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-purple-700 mb-1.5 uppercase tracking-widest">Filename</label>
            <input id="ws-filename" className={inputCls} value={filename}
              onChange={(e) => setFilename(e.target.value)} placeholder="main.cpp" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-purple-700 mb-1.5 uppercase tracking-widest">Commit Message</label>
            <input id="ws-commit-message" className={inputCls} value={message}
              onChange={(e) => setMessage(e.target.value)} placeholder="Add initial implementation" />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-purple-700 mb-1.5 uppercase tracking-widest">File Content</label>
          <textarea id="ws-content"
            className={`${inputCls} font-mono leading-relaxed resize-y`}
            style={{ minHeight: 340 }}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={`// Write your code here...\n#include <iostream>\n\nint main() {\n    std::cout << "Hello, MiniGit!" << std::endl;\n    return 0;\n}`}
            spellCheck={false}
          />
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-400 font-mono">
          <span>{content.split('\n').length} lines</span>
          <span>{new Blob([content]).size} bytes</span>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-purple-50">
          <button id="ws-commit-btn" className={btnPrimary} onClick={handleCommit} disabled={loading}>
            <span>{loading ? '⏳' : '💾'}</span>
            {loading ? 'Committing…' : 'Commit File'}
          </button>
          <button id="ws-delete-btn" className={btnDanger} onClick={handleDelete} disabled={loading}>
            <span>🗑️</span> Delete File
          </button>
          <button className="px-4 py-2.5 rounded-xl text-sm text-slate-500 hover:text-purple-700 hover:bg-purple-50 transition-all"
            onClick={() => { setContent(''); setMessage('') }}>
            Clear
          </button>
        </div>
      </div>

      <div className="mt-5 flex items-start gap-3 bg-purple-50 border border-purple-200 rounded-2xl px-5 py-4">
        <span className="text-lg mt-0.5">💡</span>
        <div className="text-sm">
          <p className="font-semibold text-purple-800 mb-0.5">Tip</p>
          <p className="text-slate-500">Each commit adds a new node to the <span className="text-purple-700 font-medium">DAG</span>. Switch to the <span className="text-purple-700 font-medium">Graph</span> page to watch it grow in real time.</p>
        </div>
      </div>
    </div>
  )
}
