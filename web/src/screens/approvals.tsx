import { useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ApiError, get, post } from '../api/client'
import { hasRole, useSession } from '../api/session'
import type { PurchaseOrder, StockRow } from '../api/types'
import { Done, LoadStatus, Problem } from '../components'
import { date, money, quantity, unitName } from '../lib/format'
import { describe } from '../lib/messages'
import { barHeight, distance, LINE } from '../lib/stock'
import { useLoad } from '../lib/useLoad'
import { usePendingOrders } from '../shell'
import { Table } from '../table'

const OWN_ORDER = 'Bu talebi sen açtın. Kendi talebini onaylayamazsın.'

export function Approvals() {
  const orders = usePendingOrders()
  const [params, setParams] = useSearchParams()
  const [message, setMessage] = useState<{ text: string; bad: boolean }>()
  const pending = orders.data ?? []
  const selected = pending.find((order) => order.id === Number(params.get('siparis'))) ?? pending[0]

  return (
    <>
      <title>Satın alma onayı | Restockline</title>
      <h1>
        {!orders.data ? 'Satın alma onayı'
          : pending.length > 0 ? `${pending.length} sipariş karar bekliyor`
          : 'Onay bekleyen sipariş yok'}
      </h1>
      {message && (message.bad ? <Problem>{message.text}</Problem> : <Done>{message.text}</Done>)}
      <LoadStatus loads={[orders]} bars={8} />
      {orders.data && pending.length === 0 && (
        <p className="empty">Onay sınırını aşan yeni bir talep açılınca burada görünür.</p>
      )}
      {pending.length > 1 && (
        <div className="orders" role="group" aria-label="Bekleyen siparişler">
          {pending.map((order) => (
            <button key={order.id} aria-pressed={order === selected}
              onClick={() => { setParams({ siparis: String(order.id) }, { replace: true }); setMessage(undefined) }}>
              <strong>#{order.id} {order.supplierTitle}</strong>
              <span>{money(order.total)} TL, {order.createdByName}</span>
            </button>
          ))}
        </div>
      )}
      {selected && (
        <Order key={selected.id} order={selected}
          onSettled={(text, bad) => { setMessage({ text, bad }); orders.reload() }} />
      )}
    </>
  )
}

function Order({ order, onSettled }: { order: PurchaseOrder; onSettled: (text: string, bad: boolean) => void }) {
  const user = useSession()!
  const sending = useRef(false)
  const [busy, setBusy] = useState(false)

  const decide = async (action: 'approve' | 'reject') => {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    try {
      await post(`/api/purchase-orders/${order.id}/${action}`)
      onSettled(action === 'approve'
        ? `Sipariş #${order.id} onaylandı. Satın almacı siparişi verebilir.`
        : `Sipariş #${order.id} reddedildi. Talep satın almacıya döndü.`, false)
    } catch (error) {
      onSettled(error instanceof ApiError && error.status === 409
        ? 'Bu sipariş değişmiş, liste yenilendi.'
        : describe(error), true)
      // Only a failed decision unlocks: a decided order stays locked until the new list drops it.
      sending.current = false
      setBusy(false)
    }
  }

  return (
    <div className={order.lines.length > 1 ? 'split several' : 'split'}>
      <section className="card pad">
        <p className="mute">Sipariş #{order.id}, {date(order.createdAt)}</p>
        <p className="big">{money(order.total)} TL</p>
        <p className="mute">KDV hariç. Onay sınırını aştığı için burada.</p>
        <dl>
          <dt>Tedarikçi</dt><dd>{order.supplierTitle}</dd>
          <dt>Talep eden</dt><dd>{order.createdByName}</dd>
        </dl>
        <Table rows={order.lines} id={(line) => line.productId} columns={[
          { header: 'Ürün', heading: true, cell: (line) => line.name },
          { header: 'Miktar', right: true, cell: (line) => `${quantity(line.quantity)} ${unitName[line.unit]}` },
          { header: 'Birim fiyat', right: true, cell: (line) => money(line.unitCost) },
          { header: 'Tutar', right: true, cell: (line) => <b>{money(line.quantity * line.unitCost)}</b> },
        ]} />
      </section>
      <StockEffect order={order} />
      <section className="card decide" aria-label="Karar">
        {!hasRole(user, 'Approver') ? <p>Kararı yalnızca onaylayan verebilir.</p>
          : order.createdByUserId === user.userId ? <p>{OWN_ORDER}</p>
          : (
            <>
              <p className="mute">Onaylarsan satın almacı siparişi verebilir. Reddedersen talep ona geri döner.</p>
              <div>
                <button className="ghost" disabled={busy} onClick={() => decide('reject')}>Reddet</button>
                <button className="primary" disabled={busy} onClick={() => decide('approve')}>Onayla</button>
              </div>
            </>
          )}
      </section>
    </div>
  )
}

function StockEffect({ order }: { order: PurchaseOrder }) {
  const stock = useLoad(() => get<StockRow[]>('/api/stock'), 'stock')
  return (
    <section className="card pad">
      <h2>Onaylarsan stok ne olur?</h2>
      <p className="mute">Çubuklarda çizginin üstünde ölçek sıkıştırılmıştır.</p>
      <LoadStatus loads={[stock]} bars={6} />
      {stock.data && order.lines.map((line) => {
        const row = stock.data!.find((r) => r.productId === line.productId)
        if (!row) return null
        const critical = row.criticalStockLevel
        const unit = unitName[line.unit]
        if (critical === 0) {
          return (
            <div key={line.productId} className="effect">
              <h3>{line.name}</h3>
              <p>Bugün {quantity(row.quantity)}, mal gelince {quantity(row.quantity + line.quantity)} {unit}. Bu ürünün stok çizgisi yok.</p>
            </div>
          )
        }
        return (
          <div key={line.productId} className="effect">
            <h3>{line.name}</h3>
            <p>
              <Position amount={row.quantity} critical={critical} label="Bugün" unit={unit} />{' '}
              <Position amount={row.quantity + line.quantity} critical={critical} label="Mal gelince" unit={unit} />
            </p>
            <div className="tanks">
              <Tank label="Bugün" amount={row.quantity} critical={critical} />
              <Tank label="Mal gelince" amount={row.quantity + line.quantity} from={row.quantity} critical={critical} />
            </div>
            <p className="mute">Turuncu çizgi: {quantity(critical)} {unit}.</p>
          </div>
        )
      })}
    </section>
  )
}

/** The same facts as the bars, in words: "Bugün çizginin 3 adet altında." */
function Position({ label, amount, critical, unit }: { label: string; amount: number; critical: number; unit: string }) {
  return (
    <span className={amount < critical ? 'gap low-text' : ''}>
      {label} {amount === critical ? 'tam çizgide' : `çizginin ${distance(amount, critical, unit)}`}.
    </span>
  )
}

/** With `from`, the bar grows from that amount, which shows what the order adds. */
function Tank({ label, amount, critical, from = amount }: { label: string; amount: number; critical: number; from?: number }) {
  const height = barHeight(amount, critical)
  const start = height > 0 ? barHeight(from, critical) / height : 1
  return (
    <div>
      <div className={amount < critical ? 'tank low' : 'tank'}>
        <b>{quantity(amount)}</b>
        <div className="tank-area">
          <i className={start < 1 ? 'grows' : ''} style={{ height: `${height * 100}%`, '--from': start }} />
          <div className="line" style={{ bottom: `${LINE * 100}%` }} />
        </div>
      </div>
      <p className="caption">{label}</p>
    </div>
  )
}
