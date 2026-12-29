import { useState } from 'react'
import { Link } from 'react-router'
import { get } from '../api/client'
import { hasRole, useSession } from '../api/session'
import type { Invoice, Paged } from '../api/types'
import { LoadStatus } from '../components'
import { date, money } from '../lib/format'
import { useLoad } from '../lib/useLoad'

const PAGE_SIZE = 20

export const statusName: Record<Invoice['status'], string> = { Issued: 'Kesildi', Cancelled: 'İptal' }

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
        <h1>Faturalar</h1>
        {hasRole(user, 'Sales') && <Link className="primary" to="/fatura/yeni">Yeni fatura</Link>}
      </div>
      <div className="bar">
        <input type="search" aria-label="Fatura numarası ara" placeholder="Fatura numarası ara" maxLength={100}
          value={search} onChange={(e) => setQuery({ search: e.target.value, page: 1 })} />
      </div>
      <LoadStatus loads={[invoices]} />
      {invoices.data && (
        <section className="card pad">
          {invoices.data.items.length === 0 ? (
            <p className="empty">{search ? 'Bu numarayla fatura bulunamadı.' : 'Henüz fatura kesilmemiş.'}</p>
          ) : (
            <div className="scroll">
              <table>
                <thead>
                  <tr><th>Numara</th><th>Müşteri</th><th>Tarih</th><th>Durum</th><th className="right">Toplam (TL)</th></tr>
                </thead>
                <tbody>
                  {invoices.data.items.map((invoice) => (
                    <tr key={invoice.id} className={invoice.status === 'Cancelled' ? 'cancelled' : ''}>
                      <td><Link to={`/fatura/${invoice.id}`}>{invoice.number}</Link></td>
                      <td>{invoice.customerTitle}</td>
                      <td>{date(invoice.issuedAt)}</td>
                      <td>{statusName[invoice.status]}</td>
                      <td className="right"><b>{money(invoice.grandTotal)}</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
