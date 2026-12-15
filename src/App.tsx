import Courses from './Courses'
import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [authLoading, setAuthLoading] = useState(true)

  // Keep "session" in step with Supabase (sign in, sign out, page reload)
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
      setAuthLoading(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  async function submit(mode: 'signIn' | 'signUp') {
    setBusy(true)
    setMessage('')
    try {
      const { data, error } =
        mode === 'signIn'
          ? await supabase.auth.signInWithPassword({ email, password })
          : await supabase.auth.signUp({ email, password })

      if (error) setMessage(error.message)
      else if (mode === 'signUp' && !data.session)
        setMessage('Account created. Check your email to confirm your account.')
      else if (mode === 'signUp') setMessage('Account created and signed in.')
      else if (mode === 'signIn') setMessage('Signed in successfully.')
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Could not connect. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    setBusy(true)
    setMessage('')
    try {
      const { error } = await supabase.auth.signOut()
      if (error) setMessage(error.message)
      else setMessage('Signed out successfully.')
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Could not sign out. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  if (authLoading) {
    return <main><h1>StudySync</h1><p role="status">Checking your session…</p></main>
  }

  if (session) {
    return (
      <main>
        <h1>StudySync</h1>
        <p>Signed in as {session.user.email}</p>
        <Courses userId={session.user.id} />
        <button onClick={signOut} disabled={busy}>{busy ? 'Signing out…' : 'Sign out'}</button>
        <p role="status" aria-live="polite">{message}</p>
      </main>
    )
  }

  return (
    <main>
      <h1>StudySync</h1>
      <form
        className="auth-form"
        onSubmit={(e) => {
          e.preventDefault()
          submit('signIn')
        }}
      >
        <label htmlFor="auth-email">Email</label>
        <input
          id="auth-email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <label htmlFor="auth-password">Password</label>
        <input
          id="auth-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={6}
          required
        />
        <button type="submit" disabled={busy}>{busy ? 'Working…' : 'Sign in'}</button>
        <button type="button" disabled={busy} onClick={() => submit('signUp')}>
          Create account
        </button>
      </form>
      <p className="feedback" role="status" aria-live="polite">{message}</p>
    </main>
  )
}
