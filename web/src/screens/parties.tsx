import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { ApiError, get, getAll, post, put } from '../api/client'
import { hasRole, useSession } from '../api/session'
import type { Party, Role } from '../api/types'
import { Choice } from '../choice'
import { Done, LoadStatus, Problem } from '../components'
import { plural, t, useLanguage, type Text } from '../language'
import { describe } from '../lib/messages'
import { contains } from '../lib/stock'
import { isTaxNumber } from '../lib/tax-number'
import { useChange } from '../lib/useChange'
import { useLoad } from '../lib/useLoad'
import { useSave } from '../lib/useSave'
import { Table } from '../table'

/** Customers and suppliers hold the same details. They differ in who keeps them and in the wording. */
const kinds = {
  customer: {
    api: '/api/customers', path: '/musteri', role: 'Sales' as Role, back: '/fatura',
    from: ['Faturalar', 'Invoices'], one: ['Müşteri', 'Customer'], many: ['Müşteriler', 'Customers'],
    add: ['Yeni müşteri', 'New customer'], find: ['Müşteri ara', 'Search customers'],
    count: (n: number): Text => [`${n} müşteri`, plural(n, 'customer')],
    refused: ['Müşterileri yalnızca satışçı ve yönetici görebilir.', 'Only a salesperson or an administrator can see the customers.'],
    taken: ['Kaydedilmedi. Bu vergi numarası başka bir müşteride kayıtlı. Pasif müşterilere de bak.', 'Not saved. Another customer already has this tax number. Check the inactive ones too.'],
    records: ['Kesilmiş faturalar değişmez, yeni bilgiler sonraki faturalarda görünür.', 'Issued invoices do not change. The new details appear on later invoices.'],
    active: ['Pasif yapılan müşteriye yeni fatura kesilemez. Eski faturaları kalır.', 'An inactive customer cannot be invoiced. Old invoices stay.'],
    inactive: ['Bu müşteri pasif, yeni fatura kesilemez.', 'This customer is inactive, so it cannot be invoiced.'],
    closed: ['Müşteri pasif yapıldı.', 'The customer is now inactive.'], opened: ['Müşteri yeniden aktif.', 'The customer is active again.'],
  },
  supplier: {
    api: '/api/suppliers', path: '/tedarikci', role: 'Purchasing' as Role, back: '/siparis',
    from: ['Siparişler', 'Orders'], one: ['Tedarikçi', 'Supplier'], many: ['Tedarikçiler', 'Suppliers'],
    add: ['Yeni tedarikçi', 'New supplier'], find: ['Tedarikçi ara', 'Search suppliers'],
    count: (n: number): Text => [`${n} tedarikçi`, plural(n, 'supplier')],
    refused: ['Tedarikçileri yalnızca satın almacı ve yönetici görebilir.', 'Only a purchaser or an administrator can see the suppliers.'],
    taken: ['Kaydedilmedi. Bu vergi numarası başka bir tedarikçide kayıtlı. Pasif tedarikçilere de bak.', 'Not saved. Another supplier already has this tax number. Check the inactive ones too.'],
    records: ['Yeni unvan eski siparişlerde de görünür.', 'A new name also shows on earlier orders.'],
    active: ['Pasif yapılan tedarikçi için yeni talep açılamaz. Eski siparişleri kalır.', 'Nothing new can be requested from an inactive supplier. Old orders stay.'],
    inactive: ['Bu tedarikçi pasif, yeni talep açılamaz.', 'This supplier is inactive, so nothing new can be requested from it.'],
    closed: ['Tedarikçi pasif yapıldı.', 'The supplier is now inactive.'], opened: ['Tedarikçi yeniden aktif.', 'The supplier is active again.'],
  },
} satisfies Record<string, Record<string, string | Text | ((n: number) => Text)>>

type Kind = keyof typeof kinds

const filters: Record<'active' | 'inactive' | 'all', Text> = {
  active: ['Aktif', 'Active'],
  inactive: ['Pasif', 'Inactive'],
  all: ['Tümü', 'All'],
}

export function Parties({ kind }: { kind: Kind }) {
  useLanguage()
  const { role, many, refused } = kinds[kind]
  // Some tax numbers are the identity numbers of people, so only those who work with them see the list.
  return hasRole(useSession()!, role) ? <PartyList kind={kind} /> : (
    <><h1>{t(...many)}</h1><p className="info">{t(...refused)}</p></>
  )
}

function PartyList({ kind }: { kind: Kind }) {
  const { api, path, back, from, many, add, find, count } = kinds[kind]
  const done = useLocation().state as Text | null
  const parties = useLoad(() => getAll<Party>(api), kind)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<keyof typeof filters>('active')
  const rows = (parties.data ?? []).filter((party) =>
    (filter === 'all' || party.isActive === (filter === 'active')) && contains(`${party.title} ${party.taxNumber}`, search))

  return (
    <>
      <title>{`${t(...many)} | Restockline`}</title>
      <p><Link className="back" to={back}>{t(...from)}</Link></p>
      <div className="heading">
        <div>
          <h1>{t(...many)}</h1>
          {parties.data && <p className="subtitle">{t(...count(parties.data.length))}</p>}
        </div>
        <Link className="primary" to={`${path}/yeni`}>{t(...add)}</Link>
      </div>
      {done && <Done>{t(...done)}</Done>}
      <div className="bar">
        <input type="search" aria-label={t(...find)} placeholder={t('Unvan ya da vergi no ara', 'Search by name or tax number')}
          value={search} onChange={(e) => setSearch(e.target.value)} />
        <Choice label={t('Hangi kayıtlar', 'Which records')} options={filters} value={filter} onChange={setFilter} />
      </div>
      <LoadStatus loads={[parties]} bars={10} />
      {parties.data && (
        <section className="card pad">
          {rows.length === 0 ? <p className="empty">{t('Burada kayıt yok.', 'No records here.')}</p> : (
            <Table className="invoice-list" rows={rows} id={(party) => party.id} sortedBy={t('Unvan', 'Name')} columns={[
              { header: t('Unvan', 'Name'), heading: true, sort: (party) => party.title, cell: (party) => <Link to={`${path}/${party.id}`}>{party.title}</Link> },
              { header: t('Vergi no', 'Tax number'), sort: (party) => party.taxNumber, cell: (party) => party.taxNumber },
              { header: t('E-posta', 'Email'), sort: (party) => party.email ?? '', cell: (party) => party.email },
              { header: t('Durum', 'Status'), cell: (party) => <span className={party.isActive ? 'mute' : 'chip'}>{t(...filters[party.isActive ? 'active' : 'inactive'])}</span> },
            ]} />
          )}
        </section>
      )}
    </>
  )
}

export function PartyEditor({ kind }: { kind: Kind }) {
  useLanguage()
  const { api, path, role, one, many, add, refused, active, inactive, closed, opened } = kinds[kind]
  const { id } = useParams()
  const allowed = hasRole(useSession()!, role)
  const load = useLoad(async () => (id && allowed ? await get<Party>(`${api}/${encodeURIComponent(id)}`) : null), id ?? '')
  const { change, message, locked } = useChange(load)
  const party = load.data
  const title = id ? party?.title ?? t(...one) : t(...add)

  return (
    <div className="document">
      <title>{`${title} | Restockline`}</title>
      <p><Link className="back" to={path}>{t(...many)}</Link></p>
      <h1>{title}</h1>
      {!allowed ? <p className="info">{t(...refused)}</p> : (
        <>
          {message && (message.bad ? <Problem>{t(...message.text)}</Problem> : <Done>{t(...message.text)}</Done>)}
          <LoadStatus loads={[load]} bars={7} />
          {party !== undefined && <PartyForm key={party?.version} kind={kind} party={party} />}
          {party && (
            <section className="card decide still" aria-label={t('Kayıt durumu', 'Record status')}>
              <p className="mute">{t(...(party.isActive ? active : inactive))}</p>
              <div>
                <button className="ghost" disabled={locked} onClick={() => (party.isActive
                  ? change(`${api}/${party.id}/deactivate`, () => closed)
                  : change(`${api}/${party.id}/activate`, () => opened))}>
                  {party.isActive ? t('Pasif yap', 'Make inactive') : t('Yeniden aktif yap', 'Make active again')}
                </button>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}

function PartyForm({ kind, party }: { kind: Kind; party: Party | null }) {
  const { api, path, taken, records } = kinds[kind]
  const navigate = useNavigate()
  const [name, setName] = useState(party?.title ?? '')
  const [taxNumber, setTaxNumber] = useState(party?.taxNumber ?? '')
  const [address, setAddress] = useState(party?.address ?? '')
  const [email, setEmail] = useState(party?.email ?? '')
  const { save, busy, error } = useSave((e) => (e instanceof ApiError && e.status === 409 && e.code !== 'stale_version' ? taken : describe(e)))

  const complete = taxNumber.length >= 10
  const missing =
    name.trim() === '' ? t('Unvanı yaz.', 'Enter the name.')
    : !complete ? t('10 haneli vergi numarasını ya da 11 haneli TC kimlik numarasını yaz.', 'Enter the 10-digit tax number or the 11-digit identity number.')
    : !isTaxNumber(taxNumber) ? t('Bu numara geçerli değil, rakamları kontrol et.', 'This number is not valid. Check the digits.')
    : address.trim() === '' ? t('Adresi yaz.', 'Enter the address.')
    : email.trim() !== '' && !/^[^@\s]+@[^@\s]+$/.test(email.trim()) ? t('Geçerli bir e-posta yaz ya da boş bırak.', 'Enter a valid email or leave it empty.')
    : null

  const send = () => save(async () => {
    const body = { title: name.trim(), taxNumber, address: address.trim(), email: email.trim() || null, version: party?.version }
    const saved = await (party ? put<Party>(`${api}/${party.id}`, body) : post<Party>(api, body))
    const done: Text = party ? [`${saved.title} kaydedildi.`, `${saved.title} was saved.`] : [`${saved.title} eklendi.`, `${saved.title} was added.`]
    await navigate(path, { state: done })
  })

  return (
    <form className="card pad" onSubmit={(e) => { e.preventDefault(); if (!missing) void send() }}>
      <fieldset disabled={busy}>
        <label className="field">{t('Unvan ya da ad soyad', 'Company or full name')}<input value={name} maxLength={200} autoComplete="off" onChange={(e) => setName(e.target.value)} /></label>
        <label className="field">
          {t('Vergi ya da TC kimlik no', 'Tax or identity number')}
          <input inputMode="numeric" autoComplete="off" value={taxNumber} aria-invalid={complete && !isTaxNumber(taxNumber)}
            onChange={(e) => setTaxNumber(e.target.value.replace(/\s/g, ''))} />
        </label>
        <label className="field">{t('Adres', 'Address')}<input value={address} maxLength={500} autoComplete="off" onChange={(e) => setAddress(e.target.value)} /></label>
        <label className="field">{t('E-posta (isteğe bağlı)', 'Email (optional)')}<input type="email" value={email} maxLength={200} autoComplete="off" onChange={(e) => setEmail(e.target.value)} /></label>
      </fieldset>
      {party && <p className="mute">{t(...records)}</p>}
      <div className="actions" aria-live="polite">
        {error && <Problem>{t(...error)}</Problem>}
        <button className="primary" disabled={missing !== null || busy} aria-describedby="save-hint">{busy ? t('Kaydediliyor…', 'Saving…') : t('Kaydet', 'Save')}</button>
        <p className="mute" id="save-hint">{missing}</p>
      </div>
    </form>
  )
}
