import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'

// ── Inline navbar for landing page ────────────────────────────────────────────
function LandingNav() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const scroll = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
  return (
    <nav className="fixed top-0 left-0 right-0 z-50 bg-white/80 backdrop-blur-md border-b border-purple-100">
      <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-purple-600 to-indigo-600 flex items-center justify-center text-white font-bold text-sm">M</div>
          <span className="font-bold text-purple-900 text-lg">MiniGit Studio</span>
        </div>
        <div className="hidden md:flex items-center gap-8">
          {[['About','about'],['How It Works','how'],['Data Structures','ds']].map(([label, id]) => (
            <button key={id} onClick={() => scroll(id)}
              className="text-sm font-medium text-slate-600 hover:text-purple-700 transition-colors">
              {label}
            </button>
          ))}
        </div>
        {user ? (
          <button onClick={() => navigate('/repos')}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-semibold text-sm shadow-lg shadow-purple-200 hover:shadow-purple-300 hover:-translate-y-0.5 transition-all">
            Open Studio →
          </button>
        ) : (
          <div className="flex items-center gap-2.5">
            <button onClick={() => navigate('/auth?mode=signin')}
              className="px-4 py-2 rounded-xl bg-white text-purple-700 border border-purple-200 font-semibold text-sm hover:border-purple-400 hover:bg-purple-50 transition-all">
              Sign In
            </button>
            <button onClick={() => navigate('/auth?mode=signup')}
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-semibold text-sm shadow-lg shadow-purple-200 hover:shadow-purple-300 hover:-translate-y-0.5 transition-all">
              Sign Up →
            </button>
          </div>
        )}
      </div>
    </nav>
  )
}

// ── Data Structures data ──────────────────────────────────────────────────────
const DS_CARDS = [
  {
    icon: '🔀',
    name: 'DAG',
    full: 'Directed Acyclic Graph',
    color: 'from-purple-500 to-indigo-600',
    bg: 'bg-purple-50',
    reason: 'Represents every repository\'s commit history. Each commit points to its parent commit(s) with monotonic sequence ordering and no cycles.',
    impl: 'Commit.parentIds + seq ordering',
  },
  {
    icon: '⚡',
    name: 'Hash Map',
    full: 'unordered_map',
    color: 'from-blue-500 to-cyan-500',
    bg: 'bg-blue-50',
    reason: 'Provides O(1) average-case lookup of commits, branch pointers, tags, file snapshots, and active repository engines by key.',
    impl: 'std::unordered_map<string, Commit>',
  },
  {
    icon: '🌐',
    name: 'BFS Traversal',
    full: 'Breadth-First Search',
    color: 'from-emerald-500 to-teal-500',
    bg: 'bg-emerald-50',
    reason: 'Traverses parent edges with a queue and visited set to collect reachable commits, highlight active branch ancestors, and compute Lowest Common Ancestors.',
    impl: 'std::queue<string> + unordered_set',
  },
  {
    icon: '📊',
    name: 'LCS DP',
    full: 'Longest Common Subsequence',
    color: 'from-orange-500 to-amber-500',
    bg: 'bg-orange-50',
    reason: 'Powers commit-to-commit Diff comparison. A 2D DP table aligns matching lines across every file to compute exact +additions and -deletions.',
    impl: 'vector<vector<int>> dp table',
  },
  {
    icon: '🔄',
    name: 'Stack',
    full: 'Undo / Redo Stack',
    color: 'from-pink-500 to-rose-500',
    bg: 'bg-pink-50',
    reason: 'Two LIFO stacks track commit-level HEAD moves per repository and sync with PostgreSQL so you can undo and redo commits anytime.',
    impl: 'std::vector<string> + repo_stacks',
  },
  {
    icon: '📂',
    name: 'N-ary Tree',
    full: 'Recursive Folder Hierarchy',
    color: 'from-violet-500 to-purple-600',
    bg: 'bg-violet-50',
    reason: 'Organizes nested folders and files in the Workspace IDE Explorer and powers recursive directory scanning and safe path normalization in C++.',
    impl: 'buildTree() + scanWorkspaceRecursive()',
  },
]

const HOW_STEPS = [
  { icon: '👤', step: '01', title: 'Accounts & Repositories', desc: 'Sign up or sign in to your account, view your profile dashboard, and create isolated repositories for each project.' },
  { icon: '📂', step: '02', title: 'Build in IDE Workspace', desc: 'Create nested folders and multiple files in the Explorer sidebar, edit across tabs, and save drafts with Ctrl+S.' },
  { icon: '🌿', step: '03', title: 'Branch & Commit', desc: 'Switch or create branches directly inside Workspace, then commit a single file or batch-commit all changed files at once.' },
  { icon: '🔀', step: '04', title: 'Explore Commit Graph', desc: 'Watch your DAG grow live on an interactive graph with branch heads, changed files per node, search, and filtering.' },
  { icon: '⚡', step: '05', title: 'Compare Commits (Diff)', desc: 'Pick any two commits to view a GitHub-style summary of added, modified, and deleted files with + / - line stats.' },
  { icon: '⏪', step: '06', title: 'Undo, Redo & Restore', desc: 'Travel backward or forward through commits on the Graph, browse the Reflog, and restore past files into Workspace.' },
]

export default function LandingPage() {
  const navigate = useNavigate()
  const { user } = useAuth()

  return (
    <div className="min-h-screen bg-white">
      <LandingNav />

      {/* ── HERO ─────────────────────────────────────────────────────────── */}
      <section className="hero-bg pt-32 pb-24 px-6 text-center">
        <div className="max-w-4xl mx-auto">
          <span className="inline-flex items-center gap-2 bg-white text-purple-700 border border-purple-200 text-xs font-semibold px-4 py-1.5 rounded-full shadow-sm mb-6">
            🎓 Data Structures &amp; Algorithms + Full-Stack Version Control
          </span>
          <h1 className="text-5xl md:text-6xl font-black text-purple-950 leading-tight mb-6">
            See how <span className="gradient-text">Git really works</span>
            <br />inside out
          </h1>
          <p className="text-lg text-slate-600 max-w-2xl mx-auto mb-10 leading-relaxed">
            MiniGit Studio is an interactive version control workspace with multi-repository accounts, nested folders, live DAG visualization, and commit diffs — powered by a C++17 engine and Supabase PostgreSQL.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            {user ? (
              <button onClick={() => navigate('/repos')}
                className="flex items-center gap-2.5 px-8 py-4 rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-bold text-base shadow-xl shadow-purple-200 hover:shadow-purple-300 hover:-translate-y-1 transition-all">
                🚀 Launch Studio
              </button>
            ) : (
              <>
                <button onClick={() => navigate('/auth?mode=signup')}
                  className="flex items-center gap-2.5 px-8 py-4 rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-bold text-base shadow-xl shadow-purple-200 hover:shadow-purple-300 hover:-translate-y-1 transition-all">
                  🚀 Sign Up Free
                </button>
                <button onClick={() => navigate('/auth?mode=signin')}
                  className="flex items-center gap-2 px-8 py-4 rounded-2xl bg-white text-purple-700 font-semibold text-base border border-purple-200 shadow-sm hover:border-purple-400 hover:-translate-y-0.5 transition-all">
                  Sign In →
                </button>
              </>
            )}
            <button onClick={() => document.getElementById('ds')?.scrollIntoView({ behavior: 'smooth' })}
              className="flex items-center gap-2 px-8 py-4 rounded-2xl bg-white text-purple-700 font-semibold text-base border border-purple-200 shadow-sm hover:border-purple-400 hover:-translate-y-0.5 transition-all">
              View Data Structures ↓
            </button>
          </div>

          {/* Stats strip */}
          <div className="mt-16 flex flex-wrap items-center justify-center gap-8">
            {[['6','DSA Structures','🧠'],['IDE','Folder & Tab Editor','💻'],['Supabase','Auth & PostgreSQL','🗄️'],['C++17','Backend Engine','⚙️']].map(([val,label,icon]) => (
              <div key={label} className="text-center">
                <p className="text-3xl font-black text-purple-700">{icon} {val}</p>
                <p className="text-sm text-slate-500 mt-0.5">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── ABOUT ────────────────────────────────────────────────────────── */}
      <section id="about" className="py-20 px-6 bg-white">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-14">
            <h2 className="text-4xl font-black text-purple-950 mb-4">About MiniGit Studio</h2>
            <p className="text-slate-500 max-w-xl mx-auto">A visual version control studio combining real C++ data structures with cloud-backed repositories.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              { icon: '🏗️', title: 'C++17 Engine + PostgreSQL', desc: 'The backend executes real DAG, BFS, and LCS algorithms in C++17 and persists every repo, commit, branch, and file in Supabase.' },
              { icon: '💻', title: 'IDE File & Folder Workspace', desc: 'Organize multi-file projects with nested folders, tabbed editing, inline branch switching, and batch commits.' },
              { icon: '📊', title: 'Visual DAG & Commit Diffs', desc: 'Inspect commit history on a live vis-network graph with Undo/Redo and compare any two commits for changed files and line counts.' },
            ].map(c => (
              <div key={c.title} className="card-lift bg-white border border-purple-100 rounded-2xl p-8 shadow-sm">
                <div className="text-4xl mb-4">{c.icon}</div>
                <h3 className="text-lg font-bold text-purple-900 mb-2">{c.title}</h3>
                <p className="text-slate-500 text-sm leading-relaxed">{c.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── HOW IT WORKS ─────────────────────────────────────────────────── */}
      <section id="how" className="py-20 px-6 bg-purple-50/60">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-14">
            <h2 className="text-4xl font-black text-purple-950 mb-4">How It Works</h2>
            <p className="text-slate-500 max-w-xl mx-auto">Six steps from creating a repository to inspecting diffs and history — powered by real algorithms.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {HOW_STEPS.map(s => (
              <div key={s.step} className="card-lift bg-white border border-purple-100 rounded-2xl p-6 shadow-sm">
                <div className="flex items-center gap-3 mb-4">
                  <span className="text-2xl">{s.icon}</span>
                  <span className="text-xs font-bold text-purple-400 tracking-widest">STEP {s.step}</span>
                </div>
                <h3 className="font-bold text-purple-900 mb-2">{s.title}</h3>
                <p className="text-slate-500 text-sm leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── DATA STRUCTURES ──────────────────────────────────────────────── */}
      <section id="ds" className="py-20 px-6 bg-white">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-14">
            <h2 className="text-4xl font-black text-purple-950 mb-4">Data Structures Used</h2>
            <p className="text-slate-500 max-w-xl mx-auto">Every DSA concept has a direct, measurable purpose in the system — no gratuitous complexity.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {DS_CARDS.map(d => (
              <div key={d.name} className="card-lift border border-purple-100 rounded-2xl p-6 shadow-sm bg-white">
                <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-white text-sm font-semibold bg-gradient-to-r ${d.color} mb-4`}>
                  <span>{d.icon}</span>{d.name}
                </div>
                <p className="text-xs font-semibold text-purple-400 mb-2 uppercase tracking-widest">{d.full}</p>
                <p className="text-slate-600 text-sm leading-relaxed mb-4">{d.reason}</p>
                <div className="bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
                  <code className="text-xs font-mono text-purple-700">{d.impl}</code>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ──────────────────────────────────────────────────────────── */}
      <section className="py-20 px-6 hero-bg text-center">
        <div className="max-w-2xl mx-auto">
          <h2 className="text-4xl font-black text-purple-950 mb-4">Ready to explore?</h2>
          <p className="text-slate-600 mb-8">Create an account, organize your repositories, and explore version control internals powered by C++17 and Supabase.</p>
          {user ? (
            <button onClick={() => navigate('/repos')}
              className="inline-flex items-center gap-2.5 px-10 py-4 rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-bold text-base shadow-xl shadow-purple-200 hover:shadow-purple-300 hover:-translate-y-1 transition-all">
              🚀 Open Studio
            </button>
          ) : (
            <div className="flex flex-wrap items-center justify-center gap-4">
              <button onClick={() => navigate('/auth?mode=signup')}
                className="inline-flex items-center gap-2.5 px-10 py-4 rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-bold text-base shadow-xl shadow-purple-200 hover:shadow-purple-300 hover:-translate-y-1 transition-all">
                🚀 Create Account
              </button>
              <button onClick={() => navigate('/auth?mode=signin')}
                className="inline-flex items-center gap-2 px-8 py-4 rounded-2xl bg-white text-purple-700 font-semibold text-base border border-purple-200 shadow-sm hover:border-purple-400 hover:-translate-y-0.5 transition-all">
                Sign In →
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Footer */}
      <footer className="py-8 px-6 bg-white border-t border-purple-100 text-center text-sm text-slate-400">
        MiniGit Studio · C++17 Engine · React &amp; Tailwind · Supabase PostgreSQL
      </footer>
    </div>
  )
}
