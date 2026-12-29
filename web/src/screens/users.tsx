import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { ApiError, get, post, put } from '../api/client'
import { getSession, hasRole, signIn, useSession } from '../api/session'
import type { Role, User } from '../api/types'
import { Done, LoadStatus, Problem } from '../components'
import { plural, t, useLanguage, type Text } from '../language'
import { describe } from '../lib/messages'
import { useChange } from '../lib/useChange'
import { useLoad, type Load } from '../lib/useLoad'
import { useSave } from '../lib/useSave'
import { isPassword, NewPassword } from '../password-field'
import { roleName } from '../roles'
import { Table } from '../table'

const REFUSED: Text = ['Kullanıcıları yalnızca yönetici görebilir.', 'Only an administrator can see the users.']

const loadUsers = () => get<User[]>('/api/users')

export function Users() {
  useLanguage()
  return hasRole(useSession()!, 'Admin') ? <UserList /> : (
    <><h1>{t('Kullanıcılar', 'Users')}</h1><p className="info">{t(...REFUSED)}</p></>
  )
}

function UserList() {
  const done = useLocation().state as Text | null
  const users = useLoad(loadUsers, 'users')
  return (
    <>
      <title>{t('Kullanıcılar | Restockline', 'Users | Restockline')}</title>
      <p><Link className="back" to="/hesap">{t('Hesabım', 'My account')}</Link></p>
      <div className="heading">
        <div>
          <h1>{t('Kullanıcılar', 'Users')}</h1>
          {users.data && <p className="subtitle">{t(`${users.data.length} kullanıcı`, plural(users.data.length, 'user'))}</p>}
        </div>
        <Link className="primary" to="/kullanici/yeni">{t('Yeni kullanıcı', 'New user')}</Link>
      </div>
      {done && <Done>{t(...done)}</Done>}
      <LoadStatus loads={[users]} bars={7} />
      {users.data && (
        <section className="card pad">
          <Table className="invoice-list" rows={users.data} id={(user) => user.id} sortedBy={t('Ad', 'Name')} columns={[
            { header: t('Ad', 'Name'), heading: true, sort: (user) => user.fullName, cell: (user) => <Link to={`/kullanici/${user.id}`}>{user.fullName}</Link> },
            { header: t('E-posta', 'Email'), sort: (user) => user.email, cell: (user) => user.email },
            { header: t('Roller', 'Roles'), cell: (user) => user.roles.map((role) => t(...roleName[role])).join(', ') },
            { header: t('Durum', 'Status'), cell: (user) => <span className={user.isActive ? 'mute' : 'chip'}>{user.isActive ? t('Açık', 'Active') : t('Kapalı', 'Closed')}</span> },
          ]} />
        </section>
      )}
    </>
  )
}

export function UserEditor() {
  useLanguage()
  const { id } = useParams()
  const allowed = hasRole(useSession()!, 'Admin')
  // There are few users, and the API has them only as a list.
  const users = useLoad(async () => (id && allowed ? await loadUsers() : []), id ?? '')
  const user = users.data?.find((one) => String(one.id) === id)
  const title = id ? user?.fullName ?? t('Kullanıcı', 'User') : t('Yeni kullanıcı', 'New user')

  return (
    <div className="document">
      <title>{`${title} | Restockline`}</title>
      <p><Link className="back" to="/kullanici">{t('Kullanıcılar', 'Users')}</Link></p>
      <h1>{title}</h1>
      {!allowed ? <p className="info">{t(...REFUSED)}</p>
        : !id ? <UserForm />
        : user ? <Account user={user} users={users} />
        : users.data ? <Problem>{t('Aradığın kayıt bulunamadı.', 'This record was not found.')}</Problem>
        : <LoadStatus loads={[users]} bars={8} />}
    </div>
  )
}

/** What an administrator does to an account that exists. */
function Account({ user, users }: { user: User; users: Load<User[]> }) {
  const { change, message, locked } = useChange(users)
  const [password, setPassword] = useState('')
  const own = user.id === useSession()!.userId

  return (
    <>
      {message && (message.bad ? <Problem>{t(...message.text)}</Problem> : <Done>{t(...message.text)}</Done>)}
      <LoadStatus loads={[users]} />
      <UserForm user={user} own={own} />
      {own ? <p className="info">{t('Bu senin hesabın.', 'This is your account.')} <Link to="/hesap">{t('Şifreni hesabım sayfasında değiştir', 'Change your password on the account page')}</Link></p> : (
        <>
          <form className="card pad" onSubmit={(e) => {
            e.preventDefault()
            if (!isPassword(password)) return
            setPassword('')
            void change(`/api/users/${user.id}/password`, () => ['Yeni şifre kaydedildi, açık oturumları kapandı. Şifreyi kendisine sen ilet.', 'The new password was saved and open sessions ended. Pass the password on yourself.'], { password })
          }}>
            <h2>{t('Şifresini yenile', 'Reset password')}</h2>
            <p className="mute">{t('Şifresini unuttuysa buradan yenisini ver. Uygulama e-posta göndermez.', 'Give a new one here if it was forgotten. The app sends no email.')}</p>
            <fieldset disabled={locked}>
              <NewPassword label={t('Yeni şifre', 'New password')} value={password} onChange={setPassword} />
            </fieldset>
            <div className="actions">
              <button className="primary" disabled={locked || !isPassword(password)} aria-describedby="password-hint">{t('Şifreyi yenile', 'Reset password')}</button>
              <p className="mute" id="password-hint">{!isPassword(password) && t('En az 8 karakter yaz.', 'Enter at least 8 characters.')}</p>
            </div>
          </form>
          <section className="card decide still" aria-label={t('Hesap durumu', 'Account status')}>
            <p className="mute">{user.isActive
              ? t('Kapatılan hesapla giriş yapılamaz. Eski kayıtları kalır, hesap yeniden açılabilir.', 'Nobody can sign in to a closed account. Its records stay and it can be opened again.')
              : t('Bu hesap kapalı, giriş yapılamaz.', 'This account is closed, so nobody can sign in to it.')}</p>
            <div>
              <button className="ghost" disabled={locked} onClick={() => (user.isActive
                ? change(`/api/users/${user.id}/deactivate`, () => ['Hesap kapatıldı.', 'The account was closed.'])
                : change(`/api/users/${user.id}/activate`, () => ['Hesap yeniden açıldı.', 'The account is open again.']))}>
                {user.isActive ? t('Hesabı kapat', 'Close account') : t('Hesabı aç', 'Open account')}
              </button>
            </div>
          </section>
        </>
      )}
    </>
  )
}

const roleTasks: Record<Role, Text> = {
  Admin: ['bütün işlemleri yapar, kullanıcıları yönetir', 'does everything and manages the users'],
  Purchasing: ['talep açar, sipariş verir, ürünleri düzenler', 'requests, orders and edits products'],
  Approver: ['siparişleri onaylar ya da reddeder', 'approves or rejects orders'],
  Warehouse: ['gelen malı kaydeder', 'records deliveries'],
  Sales: ['fatura keser ve iptal eder', 'issues and cancels invoices'],
}

function UserForm({ user, own = false }: { user?: User; own?: boolean }) {
  const navigate = useNavigate()
  const [fullName, setFullName] = useState(user?.fullName ?? '')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [roles, setRoles] = useState<Role[]>(user?.roles ?? [])
  const { save, busy, error } = useSave((e) => (!user && e instanceof ApiError && e.status === 409
    ? ['Eklenmedi. Bu e-posta başka bir hesapta kullanılıyor.', 'Not added. Another account already uses this email.'] : describe(e)))

  const missing =
    fullName.trim() === '' ? t('Adını ve soyadını yaz.', 'Enter the full name.')
    : !user && !/^[^@\s]+@[^@\s]+$/.test(email.trim()) ? t('Geçerli bir e-posta yaz.', 'Enter a valid email.')
    : !user && !isPassword(password) ? t('Şifre en az 8 karakter olmalı.', 'The password needs at least 8 characters.')
    : roles.length === 0 ? t('En az bir rol seç.', 'Choose at least one role.')
    : null

  const send = () => save(async () => {
    const name = fullName.trim()
    if (user) {
      await put<User>(`/api/users/${user.id}`, { fullName: name, roles })
      if (own) signIn({ ...getSession()!, fullName: name })
    } else {
      await post<User>('/api/users', { fullName: name, email: email.trim(), password, roles })
    }
    const done: Text = user ? [`${name} kaydedildi.`, `${name} was saved.`]
      : [`${name} eklendi. E-postasını ve şifresini kendisine sen ilet.`, `${name} was added. Pass on the email and password yourself.`]
    await navigate('/kullanici', { state: done })
  })

  return (
    <form className="card pad" onSubmit={(e) => { e.preventDefault(); if (!missing) void send() }}>
      <fieldset disabled={busy}>
        <label className="field">{t('Ad soyad', 'Full name')}<input value={fullName} maxLength={100} autoComplete="off" onChange={(e) => setFullName(e.target.value)} /></label>
        {user ? <p className="customer">{user.email}</p> : (
          <>
            <label className="field">{t('E-posta', 'Email')}<input type="email" value={email} maxLength={200} autoComplete="off" onChange={(e) => setEmail(e.target.value)} /></label>
            <NewPassword label={t('İlk şifre', 'First password')} value={password} onChange={setPassword} />
          </>
        )}
      </fieldset>
      <fieldset className="checks" disabled={busy || own}>
        <legend>{t('Roller', 'Roles')}</legend>
        {(Object.keys(roleTasks) as Role[]).map((role) => (
          <label className="check" key={role}>
            <input type="checkbox" checked={roles.includes(role)}
              onChange={(e) => setRoles(e.target.checked ? [...roles, role] : roles.filter((other) => other !== role))} />
            <span><b>{t(...roleName[role])}</b> <span className="mute">{t(...roleTasks[role])}</span></span>
          </label>
        ))}
      </fieldset>
      {user && <p className="mute">{own ? t('Kendi rollerini değiştiremezsin.', 'You cannot change your own roles.') : t('Rolleri değişirse yeniden giriş yapması gerekir.', 'After a change of roles this person has to sign in again.')}</p>}
      <div className="actions" aria-live="polite">
        {error && <Problem>{t(...error)}</Problem>}
        <button className="primary" disabled={missing !== null || busy} aria-describedby="save-hint">
          {busy ? t('Kaydediliyor…', 'Saving…') : user ? t('Kaydet', 'Save') : t('Kullanıcıyı ekle', 'Add user')}
        </button>
        <p className="mute" id="save-hint">{missing}</p>
      </div>
    </form>
  )
}
