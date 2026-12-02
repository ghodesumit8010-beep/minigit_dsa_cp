import { useEffect, useRef } from 'react'
import { Network } from 'vis-network'
import { DataSet } from 'vis-data'

const BRANCH_COLORS = [
  '#7c3aed', '#3b82f6', '#10b981', '#f59e0b',
  '#ec4899', '#06b6d4', '#f97316', '#84cc16',
]

// Opaque pastel fills so vis-network edges drawn to node centers never bleed through boxes
const BRANCH_TINTS = [
  '#EDE9FE', '#DBEAFE', '#D1FAE5', '#FEF3C7',
  '#FCE7F3', '#CFFAFE', '#FFEDD5', '#ECFCCB',
]

const BRANCH_TINTS_SOFT = [
  '#F5F3FF', '#EFF6FF', '#ECFDF5', '#FFFBEB',
  '#FDF2F8', '#ECFEFF', '#FFF7ED', '#F7FEE7',
]

function getBranchStyle(branchName, branchList) {
  const idx = Math.max(0, branchList.indexOf(branchName)) % BRANCH_COLORS.length
  return {
    color: BRANCH_COLORS[idx],
    tint: BRANCH_TINTS[idx],
    soft: BRANCH_TINTS_SOFT[idx],
  }
}

export default function CommitGraph({
  commits = [],
  edges = [],
  branches = [],
  tags = {},
  branchHeads = {},
  activePath = [],        // ← commit IDs that are ancestors of current branch HEAD
  currentBranch = 'main',
  onNodeClick,
  highlightBranch = null,
  searchQuery = '',
}) {
  const containerRef = useRef(null)
  const networkRef   = useRef(null)

  useEffect(() => {
    if (!containerRef.current) return

    // ── Build lookup sets ────────────────────────────────────────────────────
    const activeSet = new Set(activePath)          // current branch ancestors

    // tag reverse: commitId → [tagName]
    const tagsByCommit = {}
    for (const [t, cid] of Object.entries(tags)) {
      if (!tagsByCommit[cid]) tagsByCommit[cid] = []
      tagsByCommit[cid].push(t)
    }

    // branch-head reverse: commitId → [branchName]
    const headBranches = {}
    for (const [b, cid] of Object.entries(branchHeads)) {
      if (!cid) continue
      if (!headBranches[cid]) headBranches[cid] = []
      headBranches[cid].push(b)
    }

    // ── Build nodes ──────────────────────────────────────────────────────────
    const nodeList = commits.map((c) => {
      const { color: branchColor, tint: branchTint, soft: branchSoft } = getBranchStyle(c.branch, branches)
      const commitTags  = tagsByCommit[c.id]  || []
      const headsHere   = headBranches[c.id]  || []
      const isCurrentHead = headsHere.includes(currentBranch)
      const isAnyHead     = headsHere.length > 0

      // A commit is "undone" if it was on the current branch but is no longer
      // in the active ancestor chain AND is not a HEAD of any branch.
      // These commits stay in the graph (reachable via merge history) but are dimmed.
      const isUndone = !activeSet.has(c.id) && !isAnyHead

      // Search / branch-filter dimming
      const matchesSearch = searchQuery.length > 0 &&
        (c.id.includes(searchQuery) ||
         c.message.toLowerCase().includes(searchQuery.toLowerCase()) ||
         c.branch.toLowerCase().includes(searchQuery.toLowerCase()))
      const matchesBranchFilter = !highlightBranch || c.branch === highlightBranch
      const filterDimmed = (highlightBranch && !matchesBranchFilter) ||
                           (searchQuery && !matchesSearch)

      // ── Label ──────────────────────────────────────────────────────────────
      const shortId  = c.id.slice(0, 6)
      const shortMsg = c.message.length > 22 ? c.message.slice(0, 20) + '…' : c.message
      const tagLabel  = commitTags.length ? `\n🏷 ${commitTags.join(', ')}` : ''
      const headLabel = headsHere.length
        ? '\n' + headsHere.map(b => (b === currentBranch ? '◉ ' : '○ ') + b).join('\n')
        : ''
      const undoneLabel = isUndone ? '\n⚠ undone' : ''
      // Show only CHANGED files per commit (not full snapshot)
      const changed = c.changedFiles || c.files || []
      const fileLabel = changed.length > 0
        ? '\n' + changed.slice(0, 2).map(f => '📄 ' + f).join('\n') +
          (changed.length > 2 ? `\n+${changed.length - 2} more` : '')
        : ''

      const label = `${shortId}\n${shortMsg}${headLabel}${fileLabel}${tagLabel}${undoneLabel}`

      // ── Color + style (100% opaque backgrounds so edges never bleed through) ─
      let bgColor, hoverBg, borderColor, borderWidth, shadow, fontColor, dashStyle

      if (filterDimmed) {
        bgColor = '#F8FAFC'; hoverBg = '#F1F5F9'; borderColor = '#CBD5E1'; borderWidth = 1
        shadow = false; fontColor = '#94A3B8'; dashStyle = false

      } else if (isUndone) {
        // ★ UNDONE: red dim with dashed border
        bgColor = '#FEF2F2'; hoverBg = '#FEE2E2'; borderColor = '#EF4444'; borderWidth = 2
        shadow = { enabled: true, color: '#EF444444', size: 8, x: 0, y: 0 }
        fontColor = '#94A3B8'; dashStyle = true

      } else if (isCurrentHead) {
        // ★ Current branch HEAD — glowing opaque tint
        bgColor = branchTint; hoverBg = branchTint; borderColor = branchColor; borderWidth = 3.5
        shadow = { enabled: true, color: branchColor + '88', size: 16, x: 0, y: 0 }
        fontColor = '#1E1B4B'; dashStyle = false

      } else if (isAnyHead) {
        bgColor = branchSoft; hoverBg = branchTint; borderColor = branchColor; borderWidth = 2.5
        shadow = { enabled: true, color: branchColor + '44', size: 10, x: 0, y: 0 }
        fontColor = '#1E1B4B'; dashStyle = false

      } else {
        // Normal ancestor commit (solid opaque white/soft tint)
        bgColor = '#FFFFFF'; hoverBg = branchSoft; borderColor = branchColor; borderWidth = 1.5
        shadow = { enabled: true, color: 'rgba(109,40,217,0.08)', size: 6, x: 0, y: 2 }
        fontColor = '#334155'; dashStyle = false
      }

      return {
        id: c.id,
        label,
        title: `${c.id}\n${c.message}\n${c.timestamp}\nBranch: ${c.branch}${isUndone ? '\nUNDONE — HEAD moved back' : ''}${headsHere.length ? '\nHEAD of: ' + headsHere.join(', ') : ''}`,
        color: {
          background: bgColor,
          border:     borderColor,
          highlight:  { background: branchTint, border: branchColor },
          hover:      { background: hoverBg, border: borderColor },
        },
        font: { color: fontColor, size: 12, face: 'JetBrains Mono, monospace', multi: false, align: 'center' },
        borderWidth,
        borderWidthSelected: borderWidth + 1.5,
        borderDashes: dashStyle ? [6, 3] : false,
        shape:  'box',
        shapeProperties: { borderRadius: 10 },
        margin: { top: 10, right: 16, bottom: 10, left: 16 },
        shadow,
      }
    })

    const edgeList = edges.map((e, i) => ({
      id:    `e-${i}`,
      from:  e.from,
      to:    e.to,
      arrows: { to: { enabled: true, scaleFactor: 0.85, type: 'arrow' } },
      color:  { color: '#64748B', highlight: '#7c3aed', hover: '#7c3aed' },
      width:  2,
      smooth: { enabled: true, type: 'cubicBezier', forceDirection: 'vertical', roundness: 0.35 },
    }))

    const nodes   = new DataSet(nodeList)
    const edgesDS = new DataSet(edgeList)

    const options = {
      layout: {
        hierarchical: {
          enabled: true, direction: 'UD', sortMethod: 'directed',
          levelSeparation: 165, nodeSpacing: 230, treeSpacing: 260,
          blockShifting: true, edgeMinimization: true, parentCentralization: true,
        },
      },
      physics: { enabled: false },
      interaction: {
        hover: true, tooltipDelay: 150,
        zoomView: true, dragView: true, dragNodes: false,
        navigationButtons: true, keyboard: { enabled: true, bindToWindow: false },
      },
      autoResize: true,
    }

    if (networkRef.current) { networkRef.current.destroy(); networkRef.current = null }

    const network = new Network(containerRef.current, { nodes, edges: edgesDS }, options)
    networkRef.current = network

    network.on('click', (params) => {
      if (params.nodes.length > 0 && onNodeClick) {
        const nodeId = params.nodes[0]
        const commit = commits.find((c) => c.id === nodeId)
        if (commit) onNodeClick(commit)
      }
    })

    network.once('stabilized', () => {
      network.fit({ animation: { duration: 600, easingFunction: 'easeInOutQuad' } })
    })

    return () => {
      if (networkRef.current) { networkRef.current.destroy(); networkRef.current = null }
    }
  }, [commits, edges, branches, tags, branchHeads, activePath, currentBranch,
      highlightBranch, searchQuery, onNodeClick])

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <div ref={containerRef} className="w-full rounded-2xl border border-purple-100 bg-white shadow-sm"
        style={{ height: '640px' }} />
      <div className="flex items-center gap-5 mt-3 text-xs text-slate-400 justify-center flex-wrap select-none">
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm border-2 border-purple-600 bg-purple-100 inline-block" style={{ boxShadow: '0 0 6px #7c3aed88' }} />
          Current HEAD (glowing)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm border-2 border-dashed border-red-500 bg-red-50 inline-block" />
          Undone commit
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm border border-purple-200 bg-slate-50 inline-block" />
          Past commit
        </span>
        <span className="text-slate-300">Scroll to zoom · Drag to pan · Click to inspect</span>
      </div>
    </div>
  )
}
