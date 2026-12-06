import { useState } from 'react'
import { motion } from 'framer-motion'
import { supabase } from '../lib/supabase'
import { GlowButton, Logo } from '../components/ui'

export default function Login() {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    const res =
      mode === 'in'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } })
    setBusy(false)
    if (res.error) setMsg(res.error.message)
    else if (mode === 'up' && !res.data.session) setMsg('Check your email to confirm, then sign in here.')
  }

  return (
    <div className="pt-safe mx-auto flex min-h-svh max-w-sm flex-col justify-center px-6">
      <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.8 }} className="mb-10 flex flex-col items-center gap-5">
        <Logo className="h-24" />
        <div className="text-center">
          <h1 className="font-display text-2xl font-bold tracking-[0.2em] glow-text">COACHED BY CURBS</h1>
          <p className="mt-1 text-xs uppercase tracking-[0.3em] text-dim">self-coached · est. 2026</p>
        </div>
      </motion.div>
      <form onSubmit={submit} className="card space-y-3 p-5">
        <input className="w-full rounded-xl border border-line bg-ink/70 px-3 py-3 outline-none focus:border-white/50" type="email" autoComplete="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input
          className="w-full rounded-xl border border-line bg-ink/70 px-3 py-3 outline-none focus:border-white/50"
          type="password"
          autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
          placeholder="Password"
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        {msg && <p className="text-sm text-warn">{msg}</p>}
        <div className="flex items-center justify-between pt-1">
          <button type="button" className="text-sm text-dim" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
            {mode === 'in' ? 'First time? Create account' : 'Have an account? Sign in'}
          </button>
          <GlowButton type="submit" disabled={busy}>
            {busy ? '…' : mode === 'in' ? 'Enter' : 'Create'}
          </GlowButton>
        </div>
      </form>
    </div>
  )
}
