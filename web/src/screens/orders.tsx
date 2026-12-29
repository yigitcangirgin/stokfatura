import { useState } from 'react'
import { Link } from 'react-router'
import { get } from '../api/client'
import { hasRole, useSession } from '../api/session'
import type { Paged, PurchaseOrder, PurchaseStatus } from '../api/types'
import { Choice } from '../choice'
import { LoadStatus, Pager } from '../components'
import { plural, t, useLanguage, type Text } from '../language'
import { date, money } from '../lib/format'
import { useLoad } from '../lib/useLoad'
import { Table } from '../table'

const PAGE_SIZE = 20

export const orderStatusName: Record<PurchaseStatus, Text> = {
  Draft: ['Taslak', 'Draft'],
  PendingApproval: ['Onay bekliyor', 'Waiting for approval'],
  Approved: ['Onaylandı', 'Approved'],
  Rejected: ['Reddedildi', 'Rejected'],
  Ordered: ['Sipariş verildi', 'Ordered'],
  PartiallyReceived: ['Kısmen geldi', 'Partly received'],
  Received: ['Tamamı geldi', 'Received'],
  Closed: ['Kapatıldı', 'Closed'],
  Cancelled: ['İptal', 'Cancelled'],
}

const waiting: PurchaseStatus[] = ['Ordered', 'PartiallyReceived']
const open: PurchaseStatus[] = ['Draft', 'PendingApproval', 'Approved', 'Rejected', ...waiting]

/** Orders that still need someone stand out, finished ones step back. */
export const OrderStatus = ({ of }: { of: PurchaseOrder }) => (
  <span className={open.includes(of.status) ? 'chip' : 'mute'}>{t(...orderStatusName[of.status])}</span>
)

const filters: Record<'open' | 'waiting' | 'all', Text> = {
  open: ['Devam eden', 'Open'],
  waiting: ['Mal bekleyen', 'Awaiting goods'],
  all: ['Tümü', 'All'],
}
const statuses = { open, waiting, all: [] }

export function Orders() {
  useLanguage()
  const user = useSession()!
  const buys = hasRole(user, 'Purchasing')
  const [{ filter, search, page }, setQuery] = useState<{ filter: keyof typeof filters; search: string; page: number }>(
    () => ({ filter: !buys && hasRole(user, 'Warehouse') ? 'waiting' : 'open', search: '', page: 1 }))
  const query = new URLSearchParams([
    ...statuses[filter].map((status) => ['status', status]), ...(search.trim() ? [['search', search.trim()]] : []), ['page', String(page)], ['pageSize', String(PAGE_SIZE)],
  ]).toString()
  const orders = useLoad(() => get<Paged<PurchaseOrder>>(`/api/purchase-orders?${query}`), query)

  return (
    <>
      <title>{t('Siparişler | Restockline', 'Orders | Restockline')}</title>
      <div className="heading">
        <div>
          <h1>{t('Satın alma siparişleri', 'Purchase orders')}</h1>
          {orders.data && <p className="subtitle">{t(`${orders.data.totalCount} sipariş`, plural(orders.data.totalCount, 'order'))}</p>}
        </div>
        {buys && (
          <div className="links">
            <Link className="ghost" to="/tedarikci">{t('Tedarikçiler', 'Suppliers')}</Link>
            <Link className="primary" to="/siparis/yeni">{t('Yeni talep', 'New request')}</Link>
          </div>
        )}
      </div>
      <div className="bar">
        <input type="search" aria-label={t('Sipariş ara', 'Search orders')} placeholder={t('Sipariş no ya da tedarikçi ara', 'Search by number or supplier')} maxLength={100}
          value={search} onChange={(e) => setQuery({ filter, search: e.target.value, page: 1 })} />
        <Choice label={t('Hangi siparişler', 'Which orders')} options={filters} value={filter} onChange={(next) => setQuery({ filter: next, search, page: 1 })} />
      </div>
      <LoadStatus loads={[orders]} bars={8} />
      {orders.data && (
        <section className={orders.loading ? 'card pad stale' : 'card pad'}>
          {orders.data.items.length === 0 ? (
            <p className="empty">{search.trim() ? t('Aramana uyan sipariş yok. “Tümü” seçeneğinde biten siparişler de aranır.', 'No matching orders. Choose “All” to search finished orders too.') : filter === 'waiting' ? t('Gelmesi beklenen mal yok.', 'No goods are on their way.') : t('Burada sipariş yok.', 'No orders here.')}</p>
          ) : (
            <Table className="invoice-list" rows={orders.data.items} id={(order) => order.id} columns={[
              { header: t('Sipariş', 'Order'), heading: true, cell: (order) => <Link to={`/siparis/${order.id}`}>#{order.id}</Link> },
              { header: t('Tedarikçi', 'Supplier'), cell: (order) => order.supplierTitle },
              { header: t('Tarih', 'Date'), cell: (order) => <span className="nowrap">{date(order.createdAt)}</span> },
              { header: t('Durum', 'Status'), cell: (order) => <OrderStatus of={order} /> },
              { header: t('Toplam (TL)', 'Total (TL)'), right: true, cell: (order) => <b>{money(order.total)}<span className="narrow"> TL</span></b> },
            ]} />
          )}
          <Pager page={page} total={orders.data.totalCount} size={PAGE_SIZE} onTurn={(next) => setQuery({ filter, search, page: next })} />
        </section>
      )}
    </>
  )
}
