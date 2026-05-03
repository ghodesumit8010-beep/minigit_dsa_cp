export default function DiffViewer({ lines }) {
  if (!lines || lines.length === 0) {
    return (
      <div className="flex items-center justify-center h-40 rounded-2xl border border-purple-100 bg-purple-50/40 text-slate-400 text-sm">
        No diff to display. Select two commits and a file, then click Compare.
      </div>
    )
  }

  const bgFor = (type) => {
    if (type === 'added')   return 'bg-emerald-50 border-l-2 border-emerald-400'
    if (type === 'removed') return 'bg-red-50 border-l-2 border-red-400'
    return 'border-l-2 border-transparent'
  }

  const colorFor = (type) => {
    if (type === 'added')   return 'text-emerald-800'
    if (type === 'removed') return 'text-red-700 line-through opacity-70'
    return 'text-slate-700'
  }

  const prefixFor = (type) => {
    if (type === 'added')   return '+'
    if (type === 'removed') return '−'
    return ' '
  }

  const prefixColorFor = (type) => {
    if (type === 'added')   return 'text-emerald-500 font-bold select-none'
    if (type === 'removed') return 'text-red-500 font-bold select-none'
    return 'text-slate-300 select-none'
  }

  let lineNumA = 0, lineNumB = 0

  return (
    <div className="rounded-2xl border border-purple-100 overflow-hidden font-mono text-sm shadow-sm">
      {/* Header */}
      <div className="flex items-center gap-5 px-4 py-2.5 bg-purple-50 border-b border-purple-100 text-xs text-slate-500">
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-red-400 inline-block" /> Removed
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400 inline-block" /> Added
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-slate-200 inline-block" /> Unchanged
        </span>
        <span className="ml-auto text-slate-400">{lines.length} lines</span>
      </div>

      {/* Diff lines */}
      <div className="divide-y divide-purple-50 overflow-x-auto max-h-[600px] overflow-y-auto bg-white">
        {lines.map((line, idx) => {
          if (line.type !== 'added')   lineNumA++
          if (line.type !== 'removed') lineNumB++
          const dispA = line.type !== 'added'   ? String(lineNumA).padStart(4, ' ') : '    '
          const dispB = line.type !== 'removed' ? String(lineNumB).padStart(4, ' ') : '    '

          return (
            <div key={idx} className={`flex items-start min-w-0 ${bgFor(line.type)}`}>
              {/* Line numbers */}
              <span className="shrink-0 text-slate-300 text-xs px-2 py-1.5 select-none w-10 text-right bg-slate-50/80">
                {dispA}
              </span>
              <span className="shrink-0 text-slate-300 text-xs px-2 py-1.5 select-none w-10 text-right bg-slate-50/50">
                {dispB}
              </span>

              {/* Prefix */}
              <span className={`shrink-0 px-2 py-1.5 text-xs ${prefixColorFor(line.type)}`}>
                {prefixFor(line.type)}
              </span>

              {/* Content */}
              <span className={`flex-1 px-2 py-1.5 whitespace-pre break-all ${colorFor(line.type)}`}>
                {line.content || ' '}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
