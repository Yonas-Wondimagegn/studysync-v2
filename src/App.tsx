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

  // Keep "session" in step with Supabase (sign in, sign out, page reload)
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  async function submit(mode: 'signIn' | 'signUp') {
    setBusy(true)
    setMessage('')
    const { data, error } =
      mode === 'signIn'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password })

    if (error) setMessage(error.message)
    else if (mode === 'signUp' && !data.session)
      setMessage('Check your email to confirm your account.')
    setBusy(false)
  }

  if (session) {
    return (
      <main>
        <h1>StudySync</h1>
        <p>Signed in as {session.user.email}</p>
        <Courses />
        <button onClick={() => supabase.auth.signOut()}>Sign out</button>
      </main>
    )
  }

  return (
    <main>
      <h1>StudySync</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit('signIn')
        }}
      >
        <input
          type="email"
          placeholder="Email"
          aria-label="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <input
          type="password"
          placeholder="Password (6+ characters)"
          aria-label="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={6}
          required
        />
        <button type="submit" disabled={busy}>Sign in</button>
        <button type="button" disabled={busy} onClick={() => submit('signUp')}>
          Create account
        </button>
      </form>
      <p role="status">{message}</p>
    </main>
  )
}
