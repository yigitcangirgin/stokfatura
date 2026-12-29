import { useState } from 'react'
import { Link } from 'react-router'
import { get } from '../api/client'
import { hasRole, useSession } from '../api/session'
import type { AuditEntry, Invoice, Paged, PurchaseStatus, Role, Unit, User } from '../api/types'
import { LoadStatus, Pager } from '../components'
import { plural, t, useLanguage, type Text } from '../language'
import { dateTime, money, percent, quantity, unitName } from '../lib/format'
import { useLoad } from '../lib/useLoad'
import { roleName } from '../roles'
import { Table } from '../table'
import { invoiceStatusName } from './invoices'
import { orderStatusName } from './orders'

const PAGE_SIZE = 20

/** What the API keeps a history of, with the screen that shows the record. */
const records: Record<string, { name: Text; path?: string }> = {
  Product: { name: ['Ürün', 'Product'], path: '/urun' },
  Customer: { name: ['Müşteri', 'Customer'], path: '/musteri' },
  Supplier: { name: ['Tedarikçi', 'Supplier'], path: '/tedarikci' },
  PurchaseOrder: { name: ['Sipariş', 'Order'], path: '/siparis' },
  PurchaseOrderLine: { name: ['Sipariş satırı', 'Order line'] },
  Invoice: { name: ['Fatura', 'Invoice'], path: '/fatura' },
  User: { name: ['Kullanıcı', 'User'], path: '/kullanici' },
}

const actions: Record<AuditEntry['action'], Text> = {
  Created: ['Eklendi', 'Added'],
  Updated: ['Değişti', 'Changed'],
  Deleted: ['Silindi', 'Deleted'],
}

const reference = (value: unknown) => `#${String(value)}`
const amount = (value: unknown) => `${money(Number(value))} TL`
const number = (value: unknown) => quantity(Number(value))
const time = (value: unknown) => dateTime(String(value))

/** A field without a format is shown as it is. */
const fields: Record<string, { name: Text; format?: (value: never) => string }> = {
  Sku: { name: ['Kod', 'Code'] },
  Name: { name: ['Ad', 'Name'] },
  Title: { name: ['Unvan', 'Title'] },
  FullName: { name: ['Ad soyad', 'Full name'] },
  Email: { name: ['E-posta', 'Email'] },
  TaxNumber: { name: ['Vergi no', 'Tax number'] },
  Address: { name: ['Adres', 'Address'] },
  Unit: { name: ['Birim', 'Unit'], format: (unit: Unit) => unitName(unit) },
  VatRate: { name: ['KDV', 'VAT'], format: (rate: number) => percent(rate) },
  SalesPrice: { name: ['Satış fiyatı', 'Sales price'], format: amount },
  CriticalStockLevel: { name: ['Stok çizgisi', 'Stock line'], format: number },
  IsActive: { name: ['Aktif', 'Active'], format: (active: boolean) => (active ? t('evet', 'yes') : t('hayır', 'no')) },
  Roles: { name: ['Roller', 'Roles'], format: (roles: Role[]) => roles.map((role) => t(...roleName[role])).join(', ') || '–' },
  Status: { name: ['Durum', 'Status'], format: (status: PurchaseStatus | Invoice['status']) => t(...{ ...orderStatusName, ...invoiceStatusName }[status]) },
  SupplierId: { name: ['Tedarikçi', 'Supplier'], format: reference },
  CustomerId: { name: ['Müşteri', 'Customer'], format: reference },
  ProductId: { name: ['Ürün', 'Product'], format: reference },
  PurchaseOrderId: { name: ['Sipariş', 'Order'], format: reference },
  CreatedByUserId: { name: ['Açan kullanıcı', 'Created by'], format: reference },
  ApprovedByUserId: { name: ['Onaylayan kullanıcı', 'Approved by'], format: reference },
  Quantity: { name: ['Miktar', 'Quantity'], format: number },
  ReceivedQuantity: { name: ['Gelen miktar', 'Received quantity'], format: number },
  UnitCost: { name: ['Birim fiyat', 'Unit price'], format: amount },
  Total: { name: ['Toplam', 'Total'], format: amount },
  Number: { name: ['Numara', 'Number'] },
  CustomerTitle: { name: ['Müşteri unvanı', 'Customer title'] },
  CustomerTaxNumber: { name: ['Müşteri vergi no', 'Customer tax number'] },
  CustomerAddress: { name: ['Müşteri adresi', 'Customer address'] },
  CreatedAt: { name: ['Açılış', 'Created'], format: time },
  IssuedAt: { name: ['Kesilme', 'Issued'], format: time },
  CancelledAt: { name: ['İptal zamanı', 'Cancelled on'], format: time },
  NetTotal: { name: ['Net toplam', 'Net total'], format: amount },
  VatTotal: { name: ['KDV toplamı', 'VAT total'], format: amount },
  GrandTotal: { name: ['Genel toplam', 'Grand total'], format: amount },
}

function show(field: string, value: unknown) {
  if (value === null || value === undefined || value === '') return '–'
  const format = fields[field]?.format as ((value: unknown) => string) | undefined
  return format ? format(value) : String(value)
}

/** Order lines name their order in every entry, the rest is what changed. */
function changesOf(entry: AuditEntry) {
  const all = JSON.parse(entry.changes) as Record<string, { old: unknown; new: unknown } | number | string>
  return Object.entries(all).flatMap(([field, change]) =>
    (field === 'Id' || typeof change !== 'object' || (change.old === null && change.new === null) ? [] : [{ field, ...change }]))
}

export function Audit() {
  useLanguage()
  return hasRole(useSession()!, 'Admin') ? <Log /> : (
    <><h1>{t('İşlem geçmişi', 'Change log')}</h1><p className="info">{t('İşlem geçmişini yalnızca yönetici görebilir.', 'Only an administrator can see the change log.')}</p></>
  )
}

function Log() {
  const [{ type, page }, setQuery] = useState({ type: '', page: 1 })
  const query = new URLSearchParams({ entityType: type, page: String(page), pageSize: String(PAGE_SIZE) }).toString()
  const entries = useLoad(() => get<Paged<AuditEntry>>(`/api/audit?${query}`), query)
  const users = useLoad(() => get<User[]>('/api/users'), 'users')
  const nameOf = (userId: number | null) =>
    userId === null ? t('Sistem', 'System') : users.data?.find((user) => user.id === userId)?.fullName ?? reference(userId)

  return (
    <>
      <title>{t('İşlem geçmişi | Restockline', 'Change log | Restockline')}</title>
      <p><Link className="back" to="/hesap">{t('Hesabım', 'My account')}</Link></p>
      <h1>{t('İşlem geçmişi', 'Change log')}</h1>
      {entries.data && <p className="subtitle">{t(`${entries.data.totalCount} kayıt, en yenisi üstte`, `${plural(entries.data.totalCount, 'entry', 'entries')}, newest first`)}</p>}
      <div className="bar">
        <select aria-label={t('Hangi kayıtlar', 'Which records')} value={type} onChange={(e) => setQuery({ type: e.target.value, page: 1 })}>
          <option value="">{t('Bütün kayıtlar', 'All records')}</option>
          {Object.entries(records).map(([key, { name }]) => <option key={key} value={key}>{t(...name)}</option>)}
        </select>
      </div>
      <LoadStatus loads={[entries, users]} bars={14} />
      {entries.data && users.data && (
        <section className="card pad">
          {entries.data.items.length === 0 ? <p className="empty">{t('Burada kayıt yok.', 'No records here.')}</p> : (
            <Table className="log" rows={entries.data.items} id={(entry) => entry.id} columns={[
              { header: t('Kayıt', 'Record'), heading: true, cell: (entry) => <RecordName of={entry} /> },
              { header: t('İşlem', 'Action'), cell: (entry) => t(...actions[entry.action]) },
              { header: t('Kim', 'Who'), cell: (entry) => nameOf(entry.userId) },
              { header: t('Zaman', 'Time'), cell: (entry) => <span className="nowrap">{dateTime(entry.timestamp)}</span> },
              { header: t('Ayrıntı', 'Details'), cell: (entry) => <Changes of={entry} /> },
            ]} />
          )}
          <Pager page={page} total={entries.data.totalCount} size={PAGE_SIZE} onTurn={(next) => setQuery({ type, page: next })} />
        </section>
      )}
    </>
  )
}

function RecordName({ of: { entityType, entityId } }: { of: AuditEntry }) {
  const record = records[entityType]
  const name = `${record ? t(...record.name) : entityType} #${entityId}`
  return record?.path ? <Link to={`${record.path}/${entityId}`}>{name}</Link> : name
}

function Changes({ of: entry }: { of: AuditEntry }) {
  const changes = changesOf(entry)
  if (changes.length === 0) return entry.changes.includes('"Password"') ? t('Şifre değişti', 'Password changed') : '–'
  const list = (
    <ul>
      {changes.map(({ field, old, new: now }) => (
        <li key={field}>
          <span className="mute">{fields[field] ? t(...fields[field].name) : field}:</span>{' '}
          {entry.action === 'Updated' ? <>{show(field, old)} <span aria-hidden="true">→</span><span className="hidden">{t('yerine', 'became')}</span> <b>{show(field, now)}</b></>
            : show(field, entry.action === 'Deleted' ? old : now)}
        </li>
      ))}
    </ul>
  )
  // A new record lists every field, which would push the changes people look for off the screen.
  return entry.action === 'Updated' ? list : (
    <details><summary>{t(`${changes.length} bilgi`, plural(changes.length, 'field'))}</summary>{list}</details>
  )
}
