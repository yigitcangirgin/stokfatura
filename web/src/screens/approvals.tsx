import { useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ApiError, get, post } from '../api/client'
import { hasRole, useSession } from '../api/session'
import type { PurchaseOrder, StockRow } from '../api/types'
import { LoadStatus } from '../components'
import { date, money, quantity, unitName } from '../lib/format'
import { describe } from '../lib/messages'
import { barHeight, LINE } from '../lib/stock'
import { useLoad } from '../lib/useLoad'
import { usePendingOrders } from '../shell'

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
      <div aria-live="polite">
        {message && <p className={message.bad ? 'note' : 'done'}>{message.text}</p>}
      </div>
      <LoadStatus loads={[orders]} />
      {orders.data && pending.length === 0 && (
        <p className="empty">Onay sınırını aşan yeni bir talep açılınca burada görünür.</p>
      )}
      {pending.length > 1 && (
        <div className="orders" role="group" aria-label="Bekleyen siparişler">
          {pending.map((order) => (
            <button key={order.id} aria-pressed={order === selected}
              onClick={() => { setParams({ siparis: String(order.id) }, { replace: true }); setMessage(undefined) }}>
              <strong>#{order.id} {order.supplierTitle}</strong>
              <span>{money(order.total)} TL</span>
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
    <div className="split">
      <section className="card pad">
        <p>Sipariş #{order.id}, {date(order.createdAt)}</p>
        <p className="big">{money(order.total)} TL</p>
        <p className="mute">KDV hariç. Onay sınırını aştığı için burada.</p>
        <dl>
          <dt>Tedarikçi</dt><dd>{order.supplierTitle}</dd>
          <dt>Talep eden</dt><dd>{order.createdByName}</dd>
        </dl>
        <div className="scroll">
          <table>
            <thead>
              <tr><th>Ürün</th><th className="right">Miktar</th><th className="right">Birim fiyat</th><th className="right">Tutar</th></tr>
            </thead>
            <tbody>
              {order.lines.map((line) => (
                <tr key={line.productId}>
                  <td>{line.name}</td>
                  <td className="right">{quantity(line.quantity)} {unitName[line.unit]}</td>
                  <td className="right">{money(line.unitCost)}</td>
                  <td className="right"><b>{money(line.quantity * line.unitCost)}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="actions">
          {!hasRole(user, 'Approver') ? <p className="info">Kararı yalnızca onaylayan verebilir.</p>
            : order.createdByUserId === user.userId ? <p className="info">{OWN_ORDER}</p>
            : (
              <>
                <button className="primary" disabled={busy} onClick={() => decide('approve')}>Onayla</button>
                <button className="ghost" disabled={busy} onClick={() => decide('reject')}>Reddet</button>
              </>
            )}
        </div>
      </section>
      <StockEffect order={order} />
    </div>
  )
}

function StockEffect({ order }: { order: PurchaseOrder }) {
  const stock = useLoad(() => get<StockRow[]>('/api/stock'), 'stock')
  return (
    <section className="card pad">
      <h2>Onaylarsan stok ne olur?</h2>
      <LoadStatus loads={[stock]} />
      {stock.data && order.lines.map((line) => {
        const row = stock.data!.find((r) => r.productId === line.productId)
        if (!row) return null
        const critical = row.criticalStockLevel
        return (
          <div key={line.productId} className="effect">
            <h3>{line.name}</h3>
            <div className="tanks">
              <Tank label="Bugün" amount={row.quantity} critical={critical} />
              <Tank label="Mal gelince" amount={row.quantity + line.quantity} critical={critical} />
            </div>
            <p className="mute">
              {critical > 0 ? `Turuncu çizgi: ${quantity(critical)} ${unitName[line.unit]}.` : 'Bu ürünün stok çizgisi yok.'}
            </p>
          </div>
        )
      })}
    </section>
  )
}

function Tank({ label, amount, critical }: { label: string; amount: number; critical: number }) {
  const height = critical > 0 ? barHeight(amount, critical) : 0
  return (
    <div>
      <div className={amount < critical ? 'tank low' : 'tank'}>
        <b>{quantity(amount)}</b>
        <div className="tank-area">
          <i style={{ height: `${height * 100}%` }} />
          {critical > 0 && <div className="line" style={{ bottom: `${LINE * 100}%` }} />}
        </div>
      </div>
      <p className="caption">{label}</p>
    </div>
  )
}
