import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import LandingPage      from './pages/LandingPage.jsx'
import AuthPage         from './pages/AuthPage.jsx'
import RepositoriesPage from './pages/RepositoriesPage.jsx'
import WorkspacePage    from './pages/WorkspacePage.jsx'
import GraphPage        from './pages/GraphPage.jsx'
import BranchPage       from './pages/BranchPage.jsx'
import DiffPage         from './pages/DiffPage.jsx'
import HistoryPage      from './pages/HistoryPage.jsx'
import Navbar           from './components/Navbar.jsx'
import { AuthProvider, useAuth } from './context/AuthContext.jsx'

function RequireRepo({ children }) {
  const { activeRepoId } = useAuth()
  if (!activeRepoId) {
    return <Navigate to="/repos" replace />
  }
  return children
}

function ProtectedLayout() {
  const { user, authLoading, reposLoading, repoError, refreshRepos, signOut } = useAuth()

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F5F3FF] flex items-center justify-center text-purple-600 text-sm font-medium animate-pulse">
        Checking session…
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/" replace />
  }

  if (repoError) {
    return (
      <div className="min-h-screen bg-[#F5F3FF] flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white border border-red-200 rounded-2xl p-6 shadow-lg space-y-4">
          <h2 className="text-lg font-bold text-red-700">Could not load your account</h2>
          <p className="text-xs font-mono text-slate-600 bg-red-50 border border-red-100 rounded-xl p-3 break-words">
            {repoError}
          </p>
          <p className="text-xs text-slate-500 leading-relaxed">
            Make sure the C++ backend is running on port <code className="font-mono">8080</code> and you have executed{' '}
            <code className="font-mono text-purple-700">supabase_schema.sql</code> in your Supabase Dashboard SQL Editor.
          </p>
          <div className="flex items-center gap-3">
            <button
              onClick={refreshRepos}
              className="px-4 py-2 rounded-xl bg-purple-600 text-white text-xs font-semibold hover:bg-purple-700"
            >
              ↻ Retry
            </button>
            <button
              onClick={signOut}
              className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (reposLoading) {
    return (
      <div className="min-h-screen bg-[#F5F3FF] flex items-center justify-center text-purple-600 text-sm font-medium animate-pulse">
        Loading your profile &amp; repositories…
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#F5F3FF]">
      <Navbar />
      <main className="pt-16">
        <Routes>
          <Route path="/repos"     element={<RepositoriesPage />} />
          <Route path="/workspace" element={<RequireRepo><WorkspacePage /></RequireRepo>} />
          <Route path="/graph"     element={<RequireRepo><GraphPage /></RequireRepo>} />
          <Route path="/branches"  element={<RequireRepo><BranchPage /></RequireRepo>} />
          <Route path="/diff"      element={<RequireRepo><DiffPage /></RequireRepo>} />
          <Route path="/history"   element={<RequireRepo><HistoryPage /></RequireRepo>} />
          <Route path="*"          element={<Navigate to="/repos" replace />} />
        </Routes>
      </main>
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/"     element={<LandingPage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/*"    element={<ProtectedLayout />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
