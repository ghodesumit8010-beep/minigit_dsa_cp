import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import LandingPage    from './pages/LandingPage.jsx'
import WorkspacePage  from './pages/WorkspacePage.jsx'
import GraphPage      from './pages/GraphPage.jsx'
import BranchPage     from './pages/BranchPage.jsx'
import DiffPage       from './pages/DiffPage.jsx'
import HistoryPage    from './pages/HistoryPage.jsx'
import Navbar         from './components/Navbar.jsx'

function AppLayout() {
  return (
    <div className="min-h-screen bg-[#F5F3FF]">
      <Navbar />
      <main className="pt-16">
        <Routes>
          <Route path="/workspace" element={<WorkspacePage />} />
          <Route path="/graph"     element={<GraphPage />} />
          <Route path="/branches"  element={<BranchPage />} />
          <Route path="/diff"      element={<DiffPage />} />
          <Route path="/history"   element={<HistoryPage />} />
          <Route path="*"          element={<Navigate to="/workspace" replace />} />
        </Routes>
      </main>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/"   element={<LandingPage />} />
        <Route path="/*"  element={<AppLayout />} />
      </Routes>
    </BrowserRouter>
  )
}
