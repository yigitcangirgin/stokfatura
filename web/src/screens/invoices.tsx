import { useState } from 'react'
import { Link } from 'react-router'
import { get } from '../api/client'
import { hasRole, useSession } from '../api/session'
import type { Invoice, Paged } from '../api/types'
import { LoadStatus } from '../components'
import { plural, t, useLanguage, type Text } from '../language'
import { date, money } from '../lib/format'
import { useLoad } from '../lib/useLoad'
import { Table } from '../table'

const PAGE_SIZE = 20

const statusName: Record<Invoice['status'], Text> = { Issued: ['Kesildi', 'Issued'], Cancelled: ['İptal', 'Cancelled'] }

/** Nearly every invoice is "Kesildi", so only the exception is drawn to stand out. */
export const Status = ({ of }: { of: Invoice }) => (
  <span className={of.status === 'Cancelled' ? 'chip' : 'mute'}>{t(...statusName[of.status])}</span>
)

const invoiceCount = (count: number) => t(`${count} fatura`, plural(count, 'invoice'))

export function Invoices() {
  useLanguage()
  const user = useSession()!
  const [{ search, page }, setQuery] = useState({ search: '', page: 1 })
  const query = new URLSearchParams({ search, page: String(page), pageSize: String(PAGE_SIZE) }).toString()
  const invoices = useLoad(() => get<Paged<Invoice>>(`/api/invoices?${query}`), query)
  const pages = Math.max(1, Math.ceil((invoices.data?.totalCount ?? 0) / PAGE_SIZE))

  return (
    <>
      <title>{t('Faturalar | Restockline', 'Invoices | Restockline')}</title>
      <div className="heading">
        <div>
          <h1>{t('Faturalar', 'Invoices')}</h1>
          {invoices.data && (
            <p className="subtitle">{invoiceCount(invoices.data.totalCount)}{search && t(' bulundu', ' found')}</p>
          )}
        </div>
        {hasRole(user, 'Sales') && <Link className="primary" to="/fatura/yeni">{t('Yeni fatura', 'New invoice')}</Link>}
      </div>
      <div className="bar">
        <input type="search" aria-label={t('Fatura numarası ara', 'Search by invoice number')} placeholder={t('Fatura numarası ara', 'Search by invoice number')} maxLength={100}
          value={search} onChange={(e) => setQuery({ search: e.target.value, page: 1 })} />
      </div>
      <LoadStatus loads={[invoices]} bars={14} />
      {invoices.data && (
        <section className="card pad">
          {invoices.data.items.length === 0 ? (
            <p className="empty">{search ? t('Bu numarayla fatura bulunamadı.', 'No invoice has this number.') : t('Henüz fatura kesilmemiş.', 'No invoices yet.')}</p>
          ) : (
            <Table className="invoice-list" rows={invoices.data.items} id={(invoice) => invoice.id}
              rowClass={(invoice) => (invoice.status === 'Cancelled' ? 'cancelled' : '')}
              columns={[
                { header: t('Numara', 'Number'), heading: true, cell: (invoice) => <Link to={`/fatura/${invoice.id}`}>{invoice.number}</Link> },
                { header: t('Müşteri', 'Customer'), cell: (invoice) => invoice.customerTitle },
                { header: t('Tarih', 'Date'), cell: (invoice) => <span className="nowrap">{date(invoice.issuedAt)}</span> },
                { header: t('Durum', 'Status'), cell: (invoice) => <Status of={invoice} /> },
                { header: t('Toplam (TL)', 'Total (TL)'), right: true, cell: (invoice) => <b>{money(invoice.grandTotal)}<span className="narrow"> TL</span></b> },
              ]} />
          )}
          {pages > 1 && (
            <div className="pager">
              <button className="ghost" disabled={page === 1} onClick={() => setQuery({ search, page: page - 1 })}>{t('Önceki', 'Previous')}</button>
              <span>{page} / {pages}</span>
              <button className="ghost" disabled={page >= pages} onClick={() => setQuery({ search, page: page + 1 })}>{t('Sonraki', 'Next')}</button>
            </div>
          )}
        </section>
      )}
    </>
  )
}
