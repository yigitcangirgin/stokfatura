import { useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ApiError, get, post } from '../api/client'
import { hasRole, useSession } from '../api/session'
import type { PurchaseOrder, StockRow } from '../api/types'
import { Done, LoadStatus, Problem } from '../components'
import { plural, t, useLanguage, type Text } from '../language'
import { date, money, quantity, unitName } from '../lib/format'
import { describe } from '../lib/messages'
import { barHeight, distance, LINE } from '../lib/stock'
import { useLoad } from '../lib/useLoad'
import { usePendingOrders } from '../shell'
import { Table } from '../table'

const OWN_ORDER: Text = ['Bu talebi sen açtın. Kendi talebini onaylayamazsın.', 'You made this request. You cannot approve your own.']

export function Approvals() {
  useLanguage()
  const orders = usePendingOrders()
  const [params, setParams] = useSearchParams()
  const [message, setMessage] = useState<{ text: Text; bad: boolean }>()
  const pending = orders.data ?? []
  const selected = pending.find((order) => order.id === Number(params.get('siparis'))) ?? pending[0]

  return (
    <>
      <title>{t('Satın alma onayı | Restockline', 'Purchase approval | Restockline')}</title>
      <h1>
        {!orders.data ? t('Satın alma onayı', 'Purchase approval')
          : pending.length > 0 ? t(`${pending.length} sipariş karar bekliyor`, `${plural(pending.length, 'order')} waiting for a decision`)
          : t('Onay bekleyen sipariş yok', 'No orders waiting for approval')}
      </h1>
      {message && (message.bad ? <Problem>{t(...message.text)}</Problem> : <Done>{t(...message.text)}</Done>)}
      <LoadStatus loads={[orders]} bars={8} />
      {orders.data && pending.length === 0 && (
        <p className="empty">{t('Onay sınırını aşan yeni bir talep açılınca burada görünür.', 'New requests above the approval limit appear here.')}</p>
      )}
      {pending.length > 1 && (
        <div className="orders" role="group" aria-label={t('Bekleyen siparişler', 'Waiting orders')}>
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

function Order({ order, onSettled }: { order: PurchaseOrder; onSettled: (text: Text, bad: boolean) => void }) {
  const user = useSession()!
  const sending = useRef(false)
  const [busy, setBusy] = useState(false)

  const decide = async (action: 'approve' | 'reject') => {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    try {
      // The decision is about what is on the screen, so the API refuses it if the order has changed since.
      await post(`/api/purchase-orders/${order.id}/${action}?version=${encodeURIComponent(order.version)}`)
      onSettled(action === 'approve'
        ? [`Sipariş #${order.id} onaylandı. Satın almacı siparişi verebilir.`, `Order #${order.id} approved. The purchaser can now place it.`]
        : [`Sipariş #${order.id} reddedildi. Talep satın almacıya döndü.`, `Order #${order.id} rejected. The request went back to the purchaser.`], false)
    } catch (error) {
      onSettled(error instanceof ApiError && error.status === 409
        ? ['Bu sipariş değişmiş, liste yenilendi.', 'This order has changed, so the list was refreshed.']
        : describe(error), true)
      // Only a failed decision unlocks: a decided order stays locked until the new list drops it.
      sending.current = false
      setBusy(false)
    }
  }

  return (
    <div className={order.lines.length > 1 ? 'split several' : 'split'}>
      <section className="card pad">
        <p className="mute">{t('Sipariş', 'Order')} #{order.id}, {date(order.createdAt)}</p>
        <p className="big">{money(order.total)} TL</p>
        <p className="mute">{t('KDV hariç. Onay sınırını aştığı için burada.', 'Excluding VAT. It is here because it is above the approval limit.')}</p>
        <dl>
          <dt>{t('Tedarikçi', 'Supplier')}</dt><dd>{order.supplierTitle}</dd>
          <dt>{t('Talep eden', 'Requested by')}</dt><dd>{order.createdByName}</dd>
        </dl>
        <Table rows={order.lines} id={(line) => line.productId} columns={[
          { header: t('Ürün', 'Product'), heading: true, cell: (line) => line.name },
          { header: t('Miktar', 'Quantity'), right: true, cell: (line) => `${quantity(line.quantity)} ${unitName(line.unit)}` },
          { header: t('Birim fiyat', 'Unit price'), right: true, cell: (line) => money(line.unitCost) },
          { header: t('Tutar', 'Amount'), right: true, cell: (line) => <b>{money(line.quantity * line.unitCost)}</b> },
        ]} />
      </section>
      <StockEffect order={order} />
      <section className="card decide" aria-label={t('Karar', 'Decision')}>
        {!hasRole(user, 'Approver') ? <p>{t('Kararı yalnızca onaylayan verebilir.', 'Only an approver can decide.')}</p>
          : order.createdByUserId === user.userId ? <p>{t(...OWN_ORDER)}</p>
          : (
            <>
              <p className="mute">{t('Onaylarsan satın almacı siparişi verebilir. Reddedersen talep ona geri döner.', 'If you approve, the purchaser can place the order. If you reject, the request goes back to them.')}</p>
              <div>
                <button className="ghost" disabled={busy} onClick={() => decide('reject')}>{t('Reddet', 'Reject')}</button>
                <button className="primary" disabled={busy} onClick={() => decide('approve')}>{t('Onayla', 'Approve')}</button>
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
      <h2>{t('Onaylarsan stok ne olur?', 'What happens to stock if you approve?')}</h2>
      <p className="mute">{t('Çubuklarda çizginin üstünde ölçek sıkıştırılmıştır.', 'The scale of the bars is compressed above the line.')}</p>
      <LoadStatus loads={[stock]} bars={6} />
      {stock.data && order.lines.map((line) => {
        const row = stock.data!.find((r) => r.productId === line.productId)
        if (!row) return null
        const critical = row.criticalStockLevel
        const unit = unitName(line.unit)
        if (critical === 0) {
          return (
            <div key={line.productId} className="effect">
              <h3>{line.name}</h3>
              <p>{t('Bugün', 'Today')} {quantity(row.quantity)}, {t('mal gelince', 'after delivery')} {quantity(row.quantity + line.quantity)} {unit}. {t('Bu ürünün stok çizgisi yok.', 'This product has no stock line.')}</p>
            </div>
          )
        }
        return (
          <div key={line.productId} className="effect">
            <h3>{line.name}</h3>
            <p>
              <Position amount={row.quantity} critical={critical} label={t('Bugün', 'Today')} unit={unit} />{' '}
              <Position amount={row.quantity + line.quantity} critical={critical} label={t('Mal gelince', 'After delivery')} unit={unit} />
            </p>
            <div className="tanks">
              <Tank label={t('Bugün', 'Today')} amount={row.quantity} critical={critical} />
              <Tank label={t('Mal gelince', 'After delivery')} amount={row.quantity + line.quantity} from={row.quantity} critical={critical} />
            </div>
            <p className="mute">{t('Turuncu çizgi', 'Orange line')}: {quantity(critical)} {unit}.</p>
          </div>
        )
      })}
    </section>
  )
}

/** The same facts as the bars, in words: "Bugün çizginin 3 adet altında." or "Today 3 pcs below the line." */
function Position({ label, amount, critical, unit }: { label: string; amount: number; critical: number; unit: string }) {
  return (
    <span className={amount < critical ? 'gap low-text' : ''}>
      {label} {amount === critical ? t('tam çizgide', 'exactly on the line') : t(`çizginin ${distance(amount, critical, unit)}`, `${distance(amount, critical, unit)} the line`)}.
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
