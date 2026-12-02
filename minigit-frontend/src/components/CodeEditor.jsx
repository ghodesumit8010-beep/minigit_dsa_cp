import { useRef, useState } from 'react'

export function getLanguageLabel(filename = '') {
  const ext = filename.includes('.') ? filename.split('.').pop().toLowerCase() : ''
  const map = {
    cpp: 'C++', cc: 'C++', cxx: 'C++', c: 'C', h: 'C/C++ Header', hpp: 'C++ Header',
    js: 'JavaScript', mjs: 'JavaScript', jsx: 'React JSX',
    ts: 'TypeScript', tsx: 'React TSX',
    py: 'Python', html: 'HTML', css: 'CSS', json: 'JSON', md: 'Markdown', txt: 'Plain Text',
  }
  return map[ext] || 'Plain Text'
}

export default function CodeEditor({
  filename,
  content,
  onChange,
  onSave,
}) {
  const textareaRef = useRef(null)
  const gutterRef = useRef(null)
  const [cursor, setCursor] = useState({ line: 1, col: 1 })

  const lines = content.split('\n')
  const lineCount = Math.max(1, lines.length)

  const syncScroll = () => {
    if (gutterRef.current && textareaRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop
    }
  }

  const updateCursor = () => {
    const el = textareaRef.current
    if (!el) return
    const pos = el.selectionStart || 0
    const before = content.slice(0, pos)
    const split = before.split('\n')
    setCursor({ line: split.length, col: split[split.length - 1].length + 1 })
  }

  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault()
      onSave?.()
      return
    }
    if (e.key === 'Tab') {
      e.preventDefault()
      const el = textareaRef.current
      if (!el) return
      const start = el.selectionStart
      const end = el.selectionEnd
      const next = content.slice(0, start) + '  ' + content.slice(end)
      onChange(next)
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = start + 2
          textareaRef.current.selectionEnd = start + 2
        }
      })
    }
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="relative flex flex-1 min-h-[380px] bg-white overflow-hidden">
        {/* Line number gutter */}
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-12 shrink-0 bg-slate-50 border-r border-purple-100 py-3 px-2 text-right font-mono text-xs leading-6 text-slate-400 select-none overflow-hidden"
        >
          {Array.from({ length: lineCount }, (_, idx) => (
            <div key={idx} className={cursor.line === idx + 1 ? 'text-purple-600 font-semibold' : ''}>
              {idx + 1}
            </div>
          ))}
        </div>

        {/* Textarea editor */}
        <textarea
          ref={textareaRef}
          id="ws-content"
          value={content}
          onChange={(e) => {
            onChange(e.target.value)
            updateCursor()
          }}
          onScroll={syncScroll}
          onClick={updateCursor}
          onKeyUp={updateCursor}
          onKeyDown={handleKeyDown}
          spellCheck={false}
          placeholder={`// Editing ${filename}\n// Press Tab to indent, Ctrl+S to save draft to workspace`}
          className="flex-1 w-full py-3 px-4 font-mono text-xs sm:text-sm leading-6 text-slate-800 bg-white resize-none focus:outline-none overflow-auto"
        />
      </div>

      {/* Editor Status Bar */}
      <div className="px-4 py-1.5 bg-purple-50/70 border-t border-purple-100 flex flex-wrap items-center gap-4 text-[11px] font-mono text-slate-500">
        <span>Ln {cursor.line}, Col {cursor.col}</span>
        <span>{lineCount} lines</span>
        <span>{new Blob([content]).size} bytes</span>
        <span className="ml-auto text-purple-700 font-semibold">{getLanguageLabel(filename)}</span>
        <span className="text-slate-400 hidden sm:inline">Tab: 2 spaces · Ctrl+S: Save draft</span>
      </div>
    </div>
  )
}
