import { useState, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'

const inputCls = `w-full bg-white border border-purple-200 rounded-xl px-4 py-2.5 text-slate-800
  placeholder-slate-400 focus:border-purple-500 focus:ring-2 focus:ring-purple-100
  transition-all text-sm shadow-sm`

export default function AuthPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { user, signIn, signUp } = useAuth()

  const initialMode = searchParams.get('mode') === 'signup' ? 'signup' : 'signin'
  const [mode, setMode] = useState(initialMode)
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  useEffect(() => {
    const m = searchParams.get('mode')
    if (m === 'signup' || m === 'signin') {
      setMode(m)
      setError('')
      setInfo('')
    }
  }, [searchParams])

  useEffect(() => {
    if (user) {
      navigate('/repos', { replace: true })
    }
  }, [user, navigate])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setInfo('')

    if (mode === 'signup' && !username.trim()) {
      setError('Username is required.')
      return
    }
    if (!email.trim() || !password) {
      setError('Email and password are required.')
      return
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }

    setLoading(true)
    try {
      if (mode === 'signup') {
        const res = await signUp({
          username: username.trim(),
          email: email.trim(),
          password,
        })
        if (res?.session) {
          navigate('/repos', { replace: true })
        } else {
          setInfo('Account created! Please sign in with your email and password.')
          navigate('/auth?mode=signin', { replace: true })
        }
      } else {
        await signIn({ email: email.trim(), password })
        navigate('/repos', { replace: true })
      }
    } catch (err) {
      const msg = err.message || 'Authentication failed.'
      if (msg.toLowerCase().includes('already') && mode === 'signup') {
        setError('An account with this email already exists. Please Sign In instead.')
      } else {
        setError(msg)
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen hero-bg flex flex-col justify-center items-center px-4 py-12">
      <button
        onClick={() => navigate('/')}
        className="flex items-center gap-2.5 mb-8 group"
      >
        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-purple-600 to-indigo-600 flex items-center justify-center text-white font-bold text-base shadow-md group-hover:scale-105 transition-transform">
          M
        </div>
        <span className="font-black text-purple-950 text-xl">MiniGit Studio</span>
      </button>

      <div className="w-full max-w-md bg-white border border-purple-100 rounded-3xl shadow-xl shadow-purple-100/60 p-8 animate-fade-in">
        <div className="mb-6">
          <h1 className="text-2xl font-black text-purple-950">
            {mode === 'signin' ? 'Sign in to MiniGit' : 'Create your account'}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {mode === 'signin'
              ? 'Sign in to view your profile and repositories.'
              : 'Your repositories, branches, and files are saved safely in Supabase.'}
          </p>
        </div>

        {error && (
          <div className="mb-4 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
            ❌ {error}
          </div>
        )}
        {info && (
          <div className="mb-4 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
            ✅ {info}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-semibold text-purple-700 mb-1.5 uppercase tracking-widest">
                Username
              </label>
              <input
                id="auth-username"
                type="text"
                className={inputCls}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="balu"
                autoComplete="username"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-purple-700 mb-1.5 uppercase tracking-widest">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              className={inputCls}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-purple-700 mb-1.5 uppercase tracking-widest">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              className={inputCls}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            />
          </div>

          <button
            id="auth-submit-btn"
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl font-bold text-sm bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-lg shadow-purple-200 hover:shadow-purple-300 hover:-translate-y-0.5 disabled:opacity-50 disabled:transform-none transition-all mt-2"
          >
            {loading
              ? 'Please wait…'
              : mode === 'signin'
              ? 'Sign In →'
              : 'Create Account →'}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-purple-50 flex items-center justify-between text-xs text-slate-500">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="hover:text-purple-700 font-medium"
          >
            ← Back to Home
          </button>
          {mode === 'signin' ? (
            <button
              type="button"
              onClick={() => navigate('/auth?mode=signup')}
              className="text-purple-700 font-semibold hover:underline"
            >
              Need an account? Sign Up
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/auth?mode=signin')}
              className="text-purple-700 font-semibold hover:underline"
            >
              Already have an account? Sign In
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
