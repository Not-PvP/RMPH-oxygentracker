import { useState } from 'react'
import { api, setToken } from './api'

export default function Login({ onLogin }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (!password || busy) return
    setBusy(true); setError('')
    try {
      const { token } = await api.login(password)
      setToken(token); onLogin()
    } catch (err) {
      setError(err.message); setPassword('')
    } finally { setBusy(false) }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-4">
      <form onSubmit={submit} className="rounded-2xl bg-white p-6 shadow-sm">
        <img src="/logo.png" alt="Hospital logo" className="mx-auto h-20 w-20" />
        <h1 className="mt-3 text-center text-xl font-extrabold text-alert">RMPH Oxygen Tracker</h1>
        <p className="text-center text-sm text-ink/60">Enter the password to continue</p>
        <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} aria-label="Password"
          className="mt-5 block w-full rounded-xl border border-ink/20 px-3 py-3 text-lg" />
        {error && <p className="mt-2 text-sm font-medium text-alert">{error}</p>}
        <button disabled={!password || busy} className="mt-4 w-full rounded-xl bg-brand py-3 font-bold text-white disabled:opacity-40">
          {busy ? 'Checking…' : 'Open'}
        </button>
      </form>
    </div>
  )
}
