import { useState } from 'react'
import { Link } from 'react-router'
import { get } from '../api/client'
import { hasRole, useSession } from '../api/session'
import type { Invoice, Paged } from '../api/types'
import { LoadStatus } from '../components'
import { date, money } from '../lib/format'
import { useLoad } from '../lib/useLoad'
import { Table } from '../table'

const PAGE_SIZE = 20

const statusName: Record<Invoice['status'], string> = { Issued: 'Kesildi', Cancelled: 'İptal' }

/** Nearly every invoice is "Kesildi", so only the exception is drawn to stand out. */
export const Status = ({ of }: { of: Invoice }) => (
  <span className={of.status === 'Cancelled' ? 'chip' : 'mute'}>{statusName[of.status]}</span>
)

export function Invoices() {
  const user = useSession()!
  const [{ search, page }, setQuery] = useState({ search: '', page: 1 })
  const query = new URLSearchParams({ search, page: String(page), pageSize: String(PAGE_SIZE) }).toString()
  const invoices = useLoad(() => get<Paged<Invoice>>(`/api/invoices?${query}`), query)
  const pages = Math.max(1, Math.ceil((invoices.data?.totalCount ?? 0) / PAGE_SIZE))

  return (
    <>
      <title>Faturalar | Restockline</title>
      <div className="heading">
        <div>
          <h1>Faturalar</h1>
          {invoices.data && (
            <p className="subtitle">{invoices.data.totalCount} fatura{search && ' bulundu'}</p>
          )}
        </div>
        {hasRole(user, 'Sales') && <Link className="primary" to="/fatura/yeni">Yeni fatura</Link>}
      </div>
      <div className="bar">
        <input type="search" aria-label="Fatura numarası ara" placeholder="Fatura numarası ara" maxLength={100}
          value={search} onChange={(e) => setQuery({ search: e.target.value, page: 1 })} />
      </div>
      <LoadStatus loads={[invoices]} bars={14} />
      {invoices.data && (
        <section className="card pad">
          {invoices.data.items.length === 0 ? (
            <p className="empty">{search ? 'Bu numarayla fatura bulunamadı.' : 'Henüz fatura kesilmemiş.'}</p>
          ) : (
            <Table className="invoice-list" rows={invoices.data.items} id={(invoice) => invoice.id}
              rowClass={(invoice) => (invoice.status === 'Cancelled' ? 'cancelled' : '')}
              columns={[
                { header: 'Numara', heading: true, cell: (invoice) => <Link to={`/fatura/${invoice.id}`}>{invoice.number}</Link> },
                { header: 'Müşteri', cell: (invoice) => invoice.customerTitle },
                { header: 'Tarih', cell: (invoice) => <span className="nowrap">{date(invoice.issuedAt)}</span> },
                { header: 'Durum', cell: (invoice) => <Status of={invoice} /> },
                { header: 'Toplam (TL)', right: true, cell: (invoice) => <b>{money(invoice.grandTotal)}<span className="narrow"> TL</span></b> },
              ]} />
          )}
          {pages > 1 && (
            <div className="pager">
              <button className="ghost" disabled={page === 1} onClick={() => setQuery({ search, page: page - 1 })}>Önceki</button>
              <span>{page} / {pages}</span>
              <button className="ghost" disabled={page >= pages} onClick={() => setQuery({ search, page: page + 1 })}>Sonraki</button>
            </div>
          )}
        </section>
      )}
    </>
  )
}
