import { useState, useEffect } from 'react'

const OBJECTIVES = [
  {
    key:   'first_commit',
    label: 'Make your first commit',
    desc:  'Go to Workspace, write some code, and hit Commit.',
    icon:  '💾',
    page:  '/workspace',
  },
  {
    key:   'create_branch',
    label: 'Create a new branch',
    desc:  'Go to Branches → Create Branch and name a new branch.',
    icon:  '🌿',
    page:  '/branches',
  },
  {
    key:   'checkout_branch',
    label: 'Checkout a different branch',
    desc:  'Switch to a branch using the Checkout section.',
    icon:  '🔀',
    page:  '/branches',
  },
  {
    key:   'merge',
    label: 'Perform a merge',
    desc:  'Merge one branch into another using BFS-based LCA.',
    icon:  '🔗',
    page:  '/branches',
  },
  {
    key:   'view_diff',
    label: 'View a diff between two commits',
    desc:  'Go to Diff Viewer and compare two commit snapshots.',
    icon:  '⚡',
    page:  '/diff',
  },
  {
    key:   'create_tag',
    label: 'Create a tag',
    desc:  'Tag a specific commit from the Branches page.',
    icon:  '🏷️',
    page:  '/branches',
  },
  {
    key:   'restore',
    label: 'Restore a file from history',
    desc:  'Select a commit in History, pick a file, and restore.',
    icon:  '♻️',
    page:  '/history',
  },
  {
    key:   'undo_redo',
    label: 'Use Undo / Redo',
    desc:  'Click Undo or Redo on the Graph page.',
    icon:  '⏪',
    page:  '/graph',
  },
]

export default function ObjectivesPage() {
  const [done, setDone] = useState({})

  useEffect(() => {
    const stored = JSON.parse(localStorage.getItem('mg_objectives') || '{}')
    setDone(stored)
  }, [])

  const toggle = (key) => {
    const next = { ...done, [key]: !done[key] }
    setDone(next)
    localStorage.setItem('mg_objectives', JSON.stringify(next))
  }

  const resetAll = () => {
    setDone({})
    localStorage.removeItem('mg_objectives')
  }

  const completed = OBJECTIVES.filter(o => done[o.key]).length
  const total     = OBJECTIVES.length
  const pct       = Math.round((completed / total) * 100)

  return (
    <div className="mx-auto max-w-3xl px-6 py-8 animate-fade-in">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-white mb-1">Learning Objectives</h1>
        <p className="text-[#8b8fa8] text-sm">
          Complete each task to master the core concepts behind Git internals.
        </p>
      </div>

      {/* Progress bar */}
      <div className="bg-[#1a1d27] border border-[#2a2d3e] rounded-2xl p-6 mb-6 shadow-xl">
        <div className="flex items-end justify-between mb-3">
          <div>
            <p className="text-4xl font-bold text-white">{pct}%</p>
            <p className="text-sm text-[#8b8fa8] mt-0.5">{completed} of {total} objectives complete</p>
          </div>
          {pct === 100 && (
            <div className="text-right">
              <p className="text-2xl">🎉</p>
              <p className="text-sm text-emerald-400 font-semibold">All done!</p>
            </div>
          )}
        </div>

        {/* Bar */}
        <div className="h-3 bg-[#0f1117] rounded-full overflow-hidden border border-[#2a2d3e]">
          <div
            className="h-full rounded-full transition-all duration-700"
            style={{
              width: `${pct}%`,
              background: 'linear-gradient(90deg, #7c3aed, #3b82f6)',
              boxShadow: '0 0 12px #7c3aed88',
            }}
          />
        </div>

        <div className="flex justify-between mt-2 text-xs text-[#4b5563]">
          <span>0%</span>
          <span>50%</span>
          <span>100%</span>
        </div>
      </div>

      {/* Objective cards */}
      <div className="space-y-3">
        {OBJECTIVES.map((obj) => {
          const isDone = !!done[obj.key]
          return (
            <div
              key={obj.key}
              onClick={() => toggle(obj.key)}
              className={`flex items-start gap-4 p-5 rounded-2xl border cursor-pointer transition-all duration-200 group
                ${isDone
                  ? 'bg-emerald-950/30 border-emerald-700/40 hover:border-emerald-500/60'
                  : 'bg-[#1a1d27] border-[#2a2d3e] hover:border-[#7c3aed]/50'}`}
            >
              {/* Checkbox */}
              <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 border-2 transition-all
                ${isDone
                  ? 'bg-emerald-500 border-emerald-500 text-white shadow-lg shadow-emerald-500/30'
                  : 'border-[#3a3d50] group-hover:border-[#7c3aed]'}`}>
                {isDone && <span className="text-xs">✓</span>}
              </div>

              {/* Icon + label */}
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-0.5">
                  <span>{obj.icon}</span>
                  <p className={`font-semibold text-sm ${isDone ? 'text-emerald-300 line-through opacity-70' : 'text-white'}`}>
                    {obj.label}
                  </p>
                </div>
                <p className="text-xs text-[#8b8fa8]">{obj.desc}</p>
              </div>

              {/* Page link */}
              <a
                href={obj.page}
                onClick={e => e.stopPropagation()}
                className="shrink-0 text-xs text-[#7c3aed] hover:text-[#a78bfa] font-medium px-3 py-1 bg-[#7c3aed]/10 rounded-lg border border-[#7c3aed]/20 hover:border-[#7c3aed]/40 transition-all mt-0.5"
              >
                Go →
              </a>
            </div>
          )
        })}
      </div>

      {/* Reset */}
      <div className="mt-8 flex justify-center">
        <button
          onClick={resetAll}
          className="text-xs text-[#4b5563] hover:text-red-400 px-4 py-2 rounded-lg border border-[#2a2d3e] hover:border-red-700/40 transition-all"
        >
          Reset all objectives
        </button>
      </div>

      {/* Algorithm legend */}
      <div className="mt-6 grid grid-cols-2 gap-4">
        {[
          { title: 'DAG', desc: 'Directed Acyclic Graph stores commit history', color: '#7c3aed' },
          { title: 'Hash Map', desc: 'O(1) commit lookup via std::unordered_map', color: '#3b82f6' },
          { title: 'BFS LCA', desc: 'Merge finds common ancestor via breadth-first search', color: '#10b981' },
          { title: 'LCS DP', desc: 'File diffs via Longest Common Subsequence', color: '#f59e0b' },
        ].map(({ title, desc, color }) => (
          <div key={title} className="bg-[#1a1d27] border border-[#2a2d3e] rounded-xl p-4">
            <p className="font-bold text-sm mb-1" style={{ color }}>{title}</p>
            <p className="text-xs text-[#8b8fa8]">{desc}</p>
          </div>
        ))}
      </div>
    </div>
  )
}
