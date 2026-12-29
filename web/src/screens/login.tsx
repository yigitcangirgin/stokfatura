import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import { ApiError, post } from '../api/client'
import { sessionHasExpired, signIn, useSession } from '../api/session'
import type { Session } from '../api/types'
import { Problem } from '../components'
import { describe } from '../lib/messages'
import { ThemeButton } from '../theme'

/** Public accounts of the seeded demo database, also listed in the README. */
const demoUsers = [
  { role: 'Satın almacı', does: 'Siparişleri izler', name: 'Ayşe Yıldız', email: 'satinalma@ornek-toptan.example' },
  { role: 'Onaylayan', does: 'Siparişe karar verir', name: 'Hakan Öztürk', email: 'onay@ornek-toptan.example' },
  { role: 'Depocu', does: 'Stoğu izler', name: 'Emre Çelik', email: 'depo@ornek-toptan.example' },
  { role: 'Satışçı', does: 'Fatura keser', name: 'Selin Aydın', email: 'satis@ornek-toptan.example' },
]
const demoPassword = 'Demo-Passw0rd!'

const bars = [180, 140, 96, 200, 38, 150, 110, 24, 170]

export function Login() {
  const session = useSession()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (session) return <Navigate to="/" replace />

  const submit = async (email: string, password: string) => {
    setBusy(true)
    setError('')
    try {
      signIn(await post<Session>('/api/auth/login', { email, password }))
    } catch (e) {
      setError(e instanceof ApiError && e.status === 401 ? 'E-posta ya da şifre hatalı.' : describe(e))
      setBusy(false)
    }
  }
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void submit(String(form.get('email')), String(form.get('password')))
  }

  return (
    <div className="login">
      <title>Giriş | Restockline</title>
      <section className="login-story" aria-label="Restockline">
        <span className="logo">Restockline</span>
        <div>
          <h1>Stok çizginin altına inmeden haberin olsun.</h1>
          <p>Stok, satın alma onayı ve fatura tek yerde.</p>
        </div>
        <div className="bars" aria-hidden="true">
          {bars.map((height, i) => <i key={i} className={height < 62 ? 'low' : ''} style={{ '--share': height / 200, '--i': i }} />)}
        </div>
      </section>
      <main className="login-panel">
        <div className="login-box">
          <div className="heading"><h2>Giriş yap</h2><ThemeButton /></div>
          {sessionHasExpired() && <p className="info" role="status">Oturumun doldu, yeniden giriş yap.</p>}
          <form onSubmit={onSubmit}>
            <label>E-posta<input name="email" type="email" autoComplete="username" required /></label>
            <label>Şifre<input name="password" type="password" autoComplete="current-password" required /></label>
            {error && <Problem>{error}</Problem>}
            <button className="primary" disabled={busy}>{busy ? 'Giriş yapılıyor…' : 'Giriş yap'}</button>
          </form>
          {(import.meta.env.DEV || import.meta.env.VITE_DEMO === 'true') && (
            <div>
              <h3>Ya da demo hesabıyla dene</h3>
              <div className="roles">
                {demoUsers.map((user) => (
                  <button key={user.email} disabled={busy} onClick={() => submit(user.email, demoPassword)}>
                    <strong>{user.role}</strong>
                    <span>{user.does}</span>
                    <span>{user.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
