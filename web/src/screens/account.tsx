import { useState } from 'react'
import { Link } from 'react-router'
import { ApiError, post } from '../api/client'
import { hasRole, signIn, useSession } from '../api/session'
import type { Session } from '../api/types'
import { Done, Problem } from '../components'
import { t, useLanguage } from '../language'
import { describe, isUnanswered } from '../lib/messages'
import { useSave } from '../lib/useSave'
import { isPassword, NewPassword } from '../password-field'
import { roleName } from '../roles'

export function Account() {
  useLanguage()
  const user = useSession()!
  return (
    <div className="document">
      <title>{t('Hesabım | Restockline', 'My account | Restockline')}</title>
      <h1>{t('Hesabım', 'My account')}</h1>
      <p className="subtitle">{user.fullName}, {user.roles.map((role) => t(...roleName[role])).join(', ')}</p>
      {hasRole(user, 'Admin') && (
        <section className="card decide still" aria-label={t('Yönetim', 'Administration')}>
          <p className="mute">{t('Hesapları ve ürünleri yönet, kimin neyi değiştirdiğine bak.', 'Manage accounts and products, and see who changed what.')}</p>
          <div>
            <Link className="ghost" to="/kullanici">{t('Kullanıcılar', 'Users')}</Link>
            <Link className="ghost" to="/urun">{t('Ürünler', 'Products')}</Link>
            <Link className="ghost" to="/gecmis">{t('İşlem geçmişi', 'Change log')}</Link>
          </div>
        </section>
      )}
      <PasswordForm />
    </div>
  )
}

function PasswordForm() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [done, setDone] = useState(false)
  const { save, busy, error } = useSave((e) =>
    e instanceof ApiError && e.status === 422 ? ['Şifren değişmedi. Şu anki şifren hatalı.', 'Your password was not changed. The current password is wrong.']
    : isUnanswered(e) ? ['Yanıt gelmedi, şifren değişmiş olabilir. Yeniden giriş yapman istenirse önce yeni şifreni dene.', 'No answer came, so your password may have changed. If you have to sign in again, try the new one first.']
    : describe(e), true)
  const missing =
    current === '' ? t('Önce şu anki şifreni yaz.', 'Enter your current password first.')
    : !isPassword(next) ? t('Yeni şifre en az 8 karakter olmalı.', 'The new password needs at least 8 characters.')
    : null

  const send = () => {
    setDone(false)
    return save(async () => {
      // The old token has ended with the old password. This one keeps the user signed in here.
      signIn(await post<Session>('/api/auth/password', { currentPassword: current, newPassword: next }))
      setCurrent('')
      setNext('')
      setDone(true)
    })
  }

  return (
    <form className="card pad" onSubmit={(e) => { e.preventDefault(); if (!missing) void send() }}>
      <h2>{t('Şifre değiştir', 'Change password')}</h2>
      <p className="mute">{t('Değişince diğer cihazlardaki oturumların kapanır.', 'Your sessions on other devices end when it changes.')}</p>
      <fieldset disabled={busy}>
        <label className="field">{t('Şu anki şifre', 'Current password')}<input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></label>
        <NewPassword label={t('Yeni şifre', 'New password')} value={next} onChange={setNext} />
      </fieldset>
      <div className="actions" aria-live="polite">
        {error && <Problem>{t(...error)}</Problem>}
        <button className="primary" disabled={missing !== null || busy} aria-describedby="save-hint">{busy ? t('Kaydediliyor…', 'Saving…') : t('Şifreyi değiştir', 'Change password')}</button>
        <p className="mute" id="save-hint">{!done && missing}</p>
      </div>
      {done && <Done>{t('Şifren değişti.', 'Your password was changed.')}</Done>}
    </form>
  )
}
