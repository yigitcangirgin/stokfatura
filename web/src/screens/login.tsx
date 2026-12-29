import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import { ApiError, post } from '../api/client'
import { sessionHasExpired, signIn, useSession } from '../api/session'
import type { Session } from '../api/types'
import { Problem } from '../components'
import { LanguageButton, t, useLanguage, type Text } from '../language'
import { describe } from '../lib/messages'
import { ThemeButton } from '../theme'

/** Public accounts of the seeded demo database, also listed in the README. */
const demoUsers: { role: Text; does: Text; name: string; email: string }[] = [
  { role: ['Satın almacı', 'Purchaser'], does: ['Satın alma talebi açar', 'Requests purchases'], name: 'Ayşe Yıldız', email: 'satinalma@ornek-toptan.example' },
  { role: ['Onaylayan', 'Approver'], does: ['Siparişe karar verir', 'Decides on orders'], name: 'Hakan Öztürk', email: 'onay@ornek-toptan.example' },
  { role: ['Depocu', 'Warehouse'], does: ['Gelen malı kaydeder', 'Records deliveries'], name: 'Emre Çelik', email: 'depo@ornek-toptan.example' },
  { role: ['Satışçı', 'Sales'], does: ['Fatura keser', 'Issues invoices'], name: 'Selin Aydın', email: 'satis@ornek-toptan.example' },
  { role: ['Yönetici', 'Administrator'], does: ['Kullanıcıları ve ürünleri yönetir', 'Manages users and products'], name: 'Deniz Arslan', email: 'yonetici@ornek-toptan.example' },
]
const demoPassword = 'Demo-Passw0rd!'

const bars = [180, 140, 96, 200, 38, 150, 110, 24, 170]

export function Login() {
  useLanguage()
  const session = useSession()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Text>()
  if (session) return <Navigate to="/" replace />

  const submit = async (email: string, password: string) => {
    setBusy(true)
    setError(undefined)
    try {
      signIn(await post<Session>('/api/auth/login', { email, password }))
    } catch (e) {
      setError(e instanceof ApiError && e.status === 401 ? ['E-posta ya da şifre hatalı.', 'The email or password is wrong.'] : describe(e))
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
      <title>{t('Giriş | Restockline', 'Sign in | Restockline')}</title>
      <section className="login-story" aria-label="Restockline">
        <span className="logo">Restockline</span>
        <div>
          <h1>{t('Stok çizginin altına inmeden haberin olsun.', 'Know before stock falls below the line.')}</h1>
          <p>{t('Stok, satın alma onayı ve fatura tek yerde.', 'Stock, purchase approval and invoices in one place.')}</p>
        </div>
        <div className="bars" aria-hidden="true">
          {bars.map((height, i) => <i key={i} className={height < 62 ? 'low' : ''} style={{ '--share': height / 200, '--i': i }} />)}
        </div>
      </section>
      <main className="login-panel">
        <div className="login-box">
          <div className="heading"><h2>{t('Giriş yap', 'Sign in')}</h2><div className="switches"><LanguageButton /><ThemeButton /></div></div>
          {sessionHasExpired() && <p className="info" role="status">{t('Oturumun doldu, yeniden giriş yap.', 'Your session has expired. Sign in again.')}</p>}
          <form onSubmit={onSubmit}>
            <label>{t('E-posta', 'Email')}<input name="email" type="email" autoComplete="username" required /></label>
            <label>{t('Şifre', 'Password')}<input name="password" type="password" autoComplete="current-password" required /></label>
            {error && <Problem>{t(...error)}</Problem>}
            <button className="primary" disabled={busy}>{busy ? t('Giriş yapılıyor…', 'Signing in…') : t('Giriş yap', 'Sign in')}</button>
          </form>
          {(import.meta.env.DEV || import.meta.env.VITE_DEMO === 'true') && (
            <div>
              <h3>{t('Ya da demo hesabıyla dene', 'Or try a demo account')}</h3>
              <div className="roles">
                {demoUsers.map((user) => (
                  <button key={user.email} disabled={busy} onClick={() => submit(user.email, demoPassword)}>
                    <strong>{t(...user.role)}</strong>
                    <span>{t(...user.does)}</span>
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
