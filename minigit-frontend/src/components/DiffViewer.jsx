function DiffBar({ additions = 0, deletions = 0 }) {
  const total = additions + deletions
  const slots = 5
  if (total === 0) {
    return (
      <div className="flex items-center gap-0.5" title="0 changed lines">
        {Array.from({ length: slots }, (_, i) => (
          <span key={i} className="w-2 h-2 rounded-[2px] bg-slate-200 inline-block" />
        ))}
      </div>
    )
  }

  const greenCount = Math.round((additions / total) * slots)
  const redCount = deletions > 0 ? Math.max(1, slots - greenCount) : 0
  const adjustedGreen = greenCount + redCount > slots ? slots - redCount : greenCount
  const neutralCount = Math.max(0, slots - adjustedGreen - redCount)

  return (
    <div className="flex items-center gap-0.5" title={`+${additions} / -${deletions}`}>
      {Array.from({ length: adjustedGreen }, (_, i) => (
        <span key={`g-${i}`} className="w-2 h-2 rounded-[2px] bg-emerald-500 inline-block" />
      ))}
      {Array.from({ length: redCount }, (_, i) => (
        <span key={`r-${i}`} className="w-2 h-2 rounded-[2px] bg-red-500 inline-block" />
      ))}
      {Array.from({ length: neutralCount }, (_, i) => (
        <span key={`n-${i}`} className="w-2 h-2 rounded-[2px] bg-slate-200 inline-block" />
      ))}
    </div>
  )
}

function StatusBadge({ status }) {
  if (status === 'added') {
    return (
      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200">
        Added
      </span>
    )
  }
  if (status === 'deleted') {
    return (
      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-200">
        Deleted
      </span>
    )
  }
  return (
    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 border border-amber-200">
      Modified
    </span>
  )
}

export default function DiffViewer({ summary }) {
  if (!summary) {
    return (
      <div className="flex items-center justify-center h-40 rounded-2xl border border-purple-100 bg-purple-50/40 text-slate-400 text-sm">
        Select Commit A and Commit B, then click Compare to see changed files.
      </div>
    )
  }

  const files = summary.files || []
  const totalFiles = summary.totalFiles ?? files.length
  const totalAdditions = summary.totalAdditions ?? 0
  const totalDeletions = summary.totalDeletions ?? 0

  if (files.length === 0) {
    return (
      <div className="flex items-center justify-center h-40 rounded-2xl border border-purple-100 bg-white text-slate-500 text-sm shadow-sm">
        No file differences between Commit A and Commit B.
      </div>
    )
  }

  return (
    <div className="rounded-2xl border border-purple-100 overflow-hidden bg-white shadow-sm">
      {/* GitHub-style Summary Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-purple-50/70 border-b border-purple-100 text-xs sm:text-sm">
        <span className="text-slate-700 font-medium">
          Showing{' '}
          <span className="font-bold text-purple-950">
            {totalFiles} changed {totalFiles === 1 ? 'file' : 'files'}
          </span>{' '}
          with{' '}
          <span className="font-bold text-emerald-700">
            {totalAdditions} {totalAdditions === 1 ? 'addition' : 'additions'}
          </span>{' '}
          and{' '}
          <span className="font-bold text-red-600">
            {totalDeletions} {totalDeletions === 1 ? 'deletion' : 'deletions'}
          </span>
        </span>
        <div className="flex items-center gap-2 font-mono text-xs">
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold">
            +{totalAdditions}
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-red-100 text-red-700 font-bold">
            -{totalDeletions}
          </span>
        </div>
      </div>

      {/* Changed Files List */}
      <div className="divide-y divide-purple-50">
        {files.map((file) => (
          <div
            key={file.filename}
            className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-purple-50/30 transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <StatusBadge status={file.status} />
              <span className="font-mono text-xs sm:text-sm text-slate-800 truncate">
                {file.filename}
              </span>
            </div>

            <div className="flex items-center gap-3 shrink-0 ml-auto">
              <span className="font-mono text-xs font-bold text-emerald-600">
                +{file.additions}
              </span>
              <span className="font-mono text-xs font-bold text-red-500">
                -{file.deletions}
              </span>
              <DiffBar additions={file.additions} deletions={file.deletions} />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
