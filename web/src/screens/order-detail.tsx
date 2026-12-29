import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { get } from '../api/client'
import { hasRole, useSession } from '../api/session'
import type { PurchaseOrder } from '../api/types'
import { Confirm, Done, LoadStatus, Problem } from '../components'
import { t, useLanguage, type Text } from '../language'
import { date, money, quantity, typed, unitName } from '../lib/format'
import { parseDecimal } from '../lib/invoice'
import { useChange } from '../lib/useChange'
import { useLoad } from '../lib/useLoad'
import { usePendingOrders } from '../shell'
import { Table } from '../table'
import { OrderStatus } from './orders'

export function OrderDetail() {
  useLanguage()
  const { id = '' } = useParams()
  return <Order key={id} id={id} />
}

const SAVED: Text = ['Taslak kaydedildi, henüz gönderilmedi.', 'Draft saved, not sent yet.']

const outstanding = (line: PurchaseOrder['lines'][number]) => Math.round((line.quantity - line.receivedQuantity) * 1000) / 1000

function Order({ id }: { id: string }) {
  const pending = usePendingOrders()
  const saved = useLocation().state === 'saved'
  const load = useLoad(() => get<PurchaseOrder>(`/api/purchase-orders/${encodeURIComponent(id)}`), id)
  const { change, message, locked } = useChange(load, saved ? SAVED : undefined)
  const order = load.data
  const title = t(`Sipariş #${id}`, `Order #${id}`)

  const act = async (action: string, done: (order: PurchaseOrder) => Text, body?: unknown) => {
    await change(`/api/purchase-orders/${id}/${action}`, done, body)
    // The menu counts the orders that wait for approval.
    pending.reload()
  }

  return (
    <div className="document">
      <title>{`${title} | Restockline`}</title>
      <p><Link className="back" to="/siparis">{t('Siparişler', 'Orders')}</Link></p>
      <h1>{order ? title : t('Sipariş', 'Order')}</h1>
      {message && (message.bad ? <Problem>{t(...message.text)}</Problem> : <Done>{t(...message.text)}</Done>)}
      <LoadStatus loads={[load]} bars={10} />
      {order && (
        <>
          <article className="card sheet" aria-label={title}>
            <dl className="parties">
              <div><dt>{t('Tedarikçi', 'Supplier')}</dt><dd>{order.supplierTitle}</dd></div>
              <div><dt>{t('Talep eden', 'Requested by')}</dt><dd>{order.createdByName}</dd></div>
              <div><dt>{t('Tarih', 'Date')}</dt><dd>{date(order.createdAt)}</dd></div>
              <div><dt>{t('Durum', 'Status')}</dt><dd><OrderStatus of={order} /></dd></div>
              {order.approvedByName && <div><dt>{t('Onaylayan', 'Approver')}</dt><dd>{order.approvedByName}</dd></div>}
            </dl>
            <Table label={t('Siparişteki ürünler', 'Products on the order')} rows={order.lines} id={(line) => line.productId} columns={[
              { header: t('Ürün', 'Product'), heading: true, cell: (line) => line.name },
              { header: t('Miktar', 'Quantity'), right: true, cell: (line) => `${quantity(line.quantity)} ${unitName(line.unit)}` },
              { header: t('Gelen', 'Received'), right: true, cell: (line) => (line.receivedQuantity > 0 ? quantity(line.receivedQuantity) : <span className="mute">–</span>) },
              { header: t('Birim fiyat', 'Unit price'), right: true, cell: (line) => money(line.unitCost) },
              { header: t('Tutar', 'Amount'), right: true, cell: (line) => <b>{money(line.quantity * line.unitCost)}</b> },
            ]} />
            <section className="totals">
              <p className="sum grand"><span>{t('Toplam, KDV hariç', 'Total, excluding VAT')}</span><b>{money(order.total)} TL</b></p>
            </section>
          </article>
          <Receipt key={order.lines.map((line) => line.receivedQuantity).join()} order={order} locked={locked}
            onReceive={(lines) => act('receipts', ({ status }) => (status === 'Received'
              ? ['Mal kabul kaydedildi, stok arttı. Siparişin tamamı geldi.', 'Receipt recorded and stock increased. The whole order has arrived.']
              : ['Mal kabul kaydedildi, stok arttı. Kalan ürünler bekleniyor.', 'Receipt recorded and stock increased. The rest is still expected.']), { lines, version: order.version })} />
          <Steps order={order} locked={locked} act={act} />
        </>
      )}
    </div>
  )
}

/** Goods receipt. It starts with everything that is still expected, because most deliveries are complete. */
function Receipt({ order, locked, onReceive }: {
  order: PurchaseOrder
  locked: boolean
  onReceive: (lines: { productId: number; quantity: number }[]) => void
}) {
  const user = useSession()!
  const expected = order.lines.filter((line) => outstanding(line) > 0)
  // Only what was typed is kept, so the suggested amounts follow the language's decimal mark.
  const [amounts, setAmounts] = useState<Record<number, string>>({})
  if (!hasRole(user, 'Warehouse') || (order.status !== 'Ordered' && order.status !== 'PartiallyReceived')) return null

  const rows = expected.map((line) => {
    const text = amounts[line.productId] ?? typed(outstanding(line))
    const amount = text.trim() === '' ? 0 : parseDecimal(text, 3)
    const problem =
      amount === null ? t('Miktarı sayı olarak yaz. Ondalık için virgül kullan.', 'Enter the quantity as a number. Use a dot for decimals.')
      : amount > outstanding(line) ? t(`En çok ${quantity(outstanding(line))} ${unitName(line.unit)} girilebilir.`, `At most ${quantity(outstanding(line))} ${unitName(line.unit)} can be entered.`)
      : null
    return { line, text, amount, problem }
  })
  const arrived = rows.filter((row) => row.amount)
  const missing =
    rows.some((row) => row.problem) ? t('Uyarı olan satırı düzelt.', 'Fix the line with the warning.')
    : arrived.length === 0 ? t('Gelen en az bir ürünün miktarını yaz.', 'Enter the quantity of at least one product that arrived.')
    : null

  return (
    <section className="card pad entry" aria-labelledby="receipt-title">
      <h2 id="receipt-title">{t('Mal kabul', 'Goods receipt')}</h2>
      <p className="mute">{t('Gelen miktarı yaz, gelmeyen ürünü boş bırak. Kaydedince stok artar.', 'Enter what arrived and leave the rest empty. Stock goes up when you save.')}</p>
      <fieldset disabled={locked}>
        <Table label={t('Gelen ürünler', 'Arrived products')} rows={rows} id={({ line }) => line.productId} columns={[
          {
            header: t('Ürün', 'Product'), heading: true,
            cell: ({ line, problem }) => (
              <>
                {line.name}
                <small className={problem ? 'problem' : ''} id={`hint-${line.productId}`}>
                  {problem ?? t(`${quantity(outstanding(line))} ${unitName(line.unit)} bekleniyor`, `${quantity(outstanding(line))} ${unitName(line.unit)} expected`)}
                </small>
              </>
            ),
          },
          {
            header: t('Şimdi gelen', 'Arrived now'), right: true,
            cell: ({ line, text, problem }) => (
              <input className="number" inputMode="decimal" value={text} aria-label={t(`Gelen ${line.name} miktarı`, `Arrived quantity of ${line.name}`)}
                aria-describedby={`hint-${line.productId}`} aria-invalid={problem !== null} onFocus={(e) => e.target.select()}
                onChange={(e) => setAmounts({ ...amounts, [line.productId]: e.target.value })} />
            ),
          },
        ]} />
        <div className="actions">
          <button className="primary" disabled={missing !== null} aria-describedby="receipt-hint"
            onClick={() => onReceive(arrived.map(({ line, amount }) => ({ productId: line.productId, quantity: amount! })))}>
            {t('Mal kabulü kaydet', 'Record receipt')}
          </button>
          <p className="mute" id="receipt-hint" aria-live="polite">{missing}</p>
        </div>
      </fieldset>
    </section>
  )
}

/** What can happen to the order next, and only what this user may do. The API checks both again. */
function Steps({ order, locked, act }: {
  order: PurchaseOrder
  locked: boolean
  act: (action: string, done: (order: PurchaseOrder) => Text) => Promise<void>
}) {
  const user = useSession()!
  const [asking, setAsking] = useState<'cancel' | 'close'>()
  const { status } = order
  const mine = order.createdByUserId === user.userId

  if (!hasRole(user, 'Purchasing')) {
    return status === 'PendingApproval' && hasRole(user, 'Approver') ? (
      <section className="card decide" aria-label={t('Sıradaki adım', 'Next step')}>
        <p className="mute">{t('Bu sipariş onay bekliyor.', 'This order is waiting for approval.')}</p>
        <Link className="primary" to={`/onay?siparis=${order.id}`}>{t('Karar ekranını aç', 'Open the decision screen')}</Link>
      </section>
    ) : null
  }

  const texts: Partial<Record<typeof status, Text>> = {
    Draft: ['Gönderince onay sınırının altındaysa hemen onaylanır, üstündeyse onaylayana gider.', 'Once sent, it is approved at once below the approval limit and goes to an approver above it.'],
    PendingApproval: ['Onaylayanın kararı bekleniyor.', 'Waiting for the approver to decide.'],
    Approved: ['Siparişi tedarikçiye ilettikten sonra işaretle. Uygulama tedarikçiye bir şey göndermez.', 'Mark it after you have placed the order with the supplier. The app sends nothing to the supplier.'],
    Rejected: mine ? ['Reddedildi. Taslağa çevirip düzelttikten sonra yeniden gönderebilirsin.', 'Rejected. You can turn it back into a draft, correct it and send it again.']
      : ['Reddedildi. Yalnızca talebi açan kişi yeniden düzenleyebilir.', 'Rejected. Only the person who made the request can edit it again.'],
    Ordered: ['Mal gelince depocu kabul eder.', 'The warehouse records the goods when they arrive.'],
    PartiallyReceived: ['Kalan ürünler gelmeyecekse siparişi kapat.', 'Close the order if the rest will not arrive.'],
  }
  const text = texts[status]
  if (!text) return null

  return (
    <>
      <section className="card decide" aria-label={t('Sıradaki adım', 'Next step')}>
        <p className="mute">{t(...text)}</p>
        <div>
          {status === 'PartiallyReceived'
            ? <button className="ghost" disabled={locked} onClick={() => setAsking('close')}>{t('Siparişi kapat', 'Close order')}</button>
            : <button className="ghost" disabled={locked} onClick={() => setAsking('cancel')}>{t('İptal et', 'Cancel order')}</button>}
          {status === 'Draft' && mine && <Link className="ghost" to={`/siparis/${order.id}/duzenle`}>{t('Düzenle', 'Edit')}</Link>}
          {status === 'Draft' && (
            <button className="primary" disabled={locked} onClick={() => act('submit', (sent) => (sent.status === 'Approved'
              ? ['Talep onay sınırının altında olduğu için hemen onaylandı.', 'The request is below the approval limit, so it was approved at once.']
              : ['Talep onaya gönderildi.', 'The request was sent for approval.']))}>{t('Gönder', 'Send')}</button>
          )}
          {status === 'Rejected' && mine && (
            <button className="primary" disabled={locked} onClick={() => act('reopen', () => ['Sipariş yeniden taslak oldu, artık düzenleyebilirsin.', 'The order is a draft again, so you can edit it.'])}>{t('Taslağa çevir', 'Back to draft')}</button>
          )}
          {status === 'Approved' && (
            <button className="primary" disabled={locked} onClick={() => act('order', () => ['Sipariş verildi olarak işaretlendi.', 'Marked as ordered.'])}>{t('Sipariş verildi', 'Mark as ordered')}</button>
          )}
        </div>
      </section>
      {asking === 'cancel' && (
        <Confirm title={t(`Sipariş #${order.id} iptal edilsin mi?`, `Cancel order #${order.id}?`)} text={t('Bu geri alınamaz.', 'This cannot be undone.')}
          stay={t('Vazgeç', 'Keep it')} go={t('Evet, iptal et', 'Yes, cancel it')} onStay={() => setAsking(undefined)}
          onGo={() => { setAsking(undefined); void act('cancel', () => ['Sipariş iptal edildi.', 'The order was cancelled.']) }} />
      )}
      {asking === 'close' && (
        <Confirm title={t(`Sipariş #${order.id} kapatılsın mı?`, `Close order #${order.id}?`)} text={t('Kalan ürünler artık beklenmez. Bu geri alınamaz.', 'The rest is no longer expected. This cannot be undone.')}
          stay={t('Vazgeç', 'Keep it')} go={t('Evet, kapat', 'Yes, close it')} onStay={() => setAsking(undefined)}
          onGo={() => { setAsking(undefined); void act('close', () => ['Sipariş kapatıldı.', 'The order was closed.']) }} />
      )}
    </>
  )
}
