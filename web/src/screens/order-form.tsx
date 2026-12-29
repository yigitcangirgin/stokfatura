import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ApiError, get, getAll, post, put } from '../api/client'
import { hasRole, useSession } from '../api/session'
import type { Party, Product, PurchaseOrder, StockRow, Unit } from '../api/types'
import { LoadStatus, Problem } from '../components'
import { t, useLanguage, type Text } from '../language'
import { money, quantity, typed, unitName } from '../lib/format'
import { lineAmounts, parseDecimal } from '../lib/invoice'
import { describe, isUnanswered } from '../lib/messages'
import { useLoad } from '../lib/useLoad'
import { ProductPicker } from '../product-picker'
import { Table } from '../table'

interface Line {
  productId: number
  name: string
  unit: Unit
  quantity: string
  cost: string
}

/** A new purchase request, or the draft in the address. */
export function OrderForm() {
  useLanguage()
  const { id } = useParams()
  const user = useSession()!
  const buys = hasRole(user, 'Purchasing')
  const draft = useLoad(async () => (id && buys ? await get<PurchaseOrder>(`/api/purchase-orders/${encodeURIComponent(id)}`) : null), id ?? '')
  const title = id ? t(`Sipariş #${id}, düzenle`, `Edit order #${id}`) : t('Yeni satın alma talebi', 'New purchase request')
  const order = draft.data
  const refusal: Text | undefined =
    !buys ? ['Satın alma talebini yalnızca satın almacı açabilir.', 'Only a purchaser can make a purchase request.']
    : order && order.createdByUserId !== user.userId ? ['Taslağı yalnızca açan kişi değiştirebilir.', 'Only the person who made the draft can change it.']
    : order && order.status !== 'Draft' ? ['Bu sipariş artık taslak değil, değiştirilemez.', 'This order is no longer a draft, so it cannot be changed.']
    : undefined

  return (
    <>
      <title>{`${title} | Restockline`}</title>
      <p><Link className="back" to={id ? `/siparis/${id}` : '/siparis'}>{id ? t('Siparişe dön', 'Back to the order') : t('Siparişler', 'Orders')}</Link></p>
      <h1>{title}</h1>
      {refusal ? <p className="info">{t(...refusal)}</p>
        : order === undefined ? <LoadStatus loads={[draft]} bars={7} />
        : <Form key={id} order={order} />}
    </>
  )
}

function Form({ order }: { order: PurchaseOrder | null }) {
  const navigate = useNavigate()
  const suppliers = useLoad(() => getAll<Party>('/api/suppliers'), 'suppliers')
  const products = useLoad(() => getAll<Product>('/api/products'), 'products')
  const stock = useLoad(() => get<StockRow[]>('/api/stock'), 'stock')
  const [supplierId, setSupplierId] = useState(order ? String(order.supplierId) : '')
  const [lines, setLines] = useState<Line[]>(() => (order?.lines ?? []).map((line) => (
    { productId: line.productId, name: line.name, unit: line.unit, quantity: typed(line.quantity), cost: typed(line.unitCost) })))
  const [added, setAdded] = useState<{ productId: number }>()
  const [error, setError] = useState<Text>()
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const searchField = useRef<HTMLInputElement>(null)
  const form = useRef<HTMLFieldSetElement>(null)

  // Right after a product comes how many of it.
  useEffect(() => {
    if (added) form.current?.querySelector<HTMLInputElement>(`#quantity-${added.productId}`)?.focus()
  }, [added])

  const rows = lines.map((line) => {
    const amount = parseDecimal(line.quantity, 3)
    const cost = parseDecimal(line.cost, 2)
    const problem =
      !amount ? t('Miktarı 0’dan büyük yaz. Ondalık için virgül kullan.', 'Enter a quantity above 0. Use a dot for decimals.')
      : line.cost.trim() === '' ? t('Birim fiyatı yaz.', 'Enter the unit price.')
      : cost === null ? t('Birim fiyatı en çok iki ondalıkla yaz. Ondalık için virgül kullan.', 'Enter the unit price with up to two decimals. Use a dot for decimals.')
      : null
    return { line, amount, cost, problem, net: amount && cost !== null ? lineAmounts(amount, cost, 0, 0).net : null }
  })
  const total = rows.reduce((sum, row) => sum + (row.net ?? 0), 0)
  const missing =
    supplierId === '' ? t('Önce tedarikçi seç.', 'Choose a supplier first.')
    : rows.length === 0 ? t('Talebe en az bir ürün ekle.', 'Add at least one product.')
    : rows.some((row) => row.problem) ? t('Uyarı olan satırı düzelt.', 'Fix the line with the warning.')
    : null

  const change = (productId: number, part: Partial<Line>) =>
    setLines((old) => old.map((line) => (line.productId === productId ? { ...line, ...part } : line)))
  const add = ({ id: productId, name, unit }: Product) => {
    if (!lines.some((line) => line.productId === productId)) setLines([...lines, { productId, name, unit, quantity: '1', cost: '' }])
    setAdded({ productId })
  }
  const remove = (line: Line) => {
    setLines(lines.filter((other) => other !== line))
    searchField.current?.focus()
  }

  const save = async () => {
    // A ref, because a double click arrives before the next render.
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setError(undefined)
    const body = {
      supplierId: Number(supplierId),
      lines: rows.map(({ line, amount, cost }) => ({ productId: line.productId, quantity: amount!, unitCost: cost! })),
    }
    try {
      const saved = await (order ? put<PurchaseOrder>(`/api/purchase-orders/${order.id}`, body) : post<PurchaseOrder>('/api/purchase-orders', body))
      await navigate(`/siparis/${saved.id}`, { state: 'saved', replace: true })
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 409 ? ['Talep kaydedilmedi. Taslak değişmiş ya da tedarikçi veya ürünlerden biri pasif olmuş olabilir.', 'The request was not saved. The draft may have changed, or the supplier or a product may be inactive now.']
        : !order && isUnanswered(e) ? ['Yanıt gelmedi, talep kaydedilmiş olabilir. Yeniden kaydetmeden önce sipariş listesine bak.', 'No answer came, so the request may have been saved. Check the list of orders before you save again.']
        : describe(e))
      sending.current = false
      setBusy(false)
    }
  }

  const supplier = suppliers.data?.find(({ id }) => String(id) === supplierId)
  const stockOf = (productId: number) => quantity(stock.data?.find((row) => row.productId === productId)?.quantity ?? 0)

  return (
    <>
      <LoadStatus loads={[suppliers, products, stock]} bars={7} />
      {suppliers.data && products.data && stock.data && (
        <div className="invoice entry">
          <section className="card pad">
            <fieldset disabled={busy} ref={form}>
              <label className="field">
                {t('Tedarikçi', 'Supplier')}
                <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                  <option value="">{t('Tedarikçi seç', 'Choose a supplier')}</option>
                  {suppliers.data.filter((s) => s.isActive || s === supplier).map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
                </select>
              </label>
              <ProductPicker products={products.data} field={searchField} onAdd={add}
                none={t('Böyle bir ürün yok.', 'No such product.')}
                detail={(product) => `${product.sku}, ${t('stokta', 'in stock')} ${stockOf(product.id)} ${unitName(product.unit)}`} />
              {rows.length === 0 ? <p className="empty">{t('Talebe eklemek için ürün ara.', 'Search for a product to add it to the request.')}</p> : (
                <Table rows={rows} id={({ line }) => line.productId} columns={[
                  {
                    header: t('Ürün', 'Product'), heading: true,
                    cell: ({ line, problem }) => (
                      <>
                        {line.name}
                        <small className={problem ? 'problem' : ''} id={`hint-${line.productId}`}>
                          {problem ?? `${t('Stokta', 'In stock')} ${stockOf(line.productId)} ${unitName(line.unit)}`}
                        </small>
                      </>
                    ),
                  },
                  {
                    header: t('Miktar', 'Quantity'),
                    cell: ({ line, amount }) => (
                      <input className="number" inputMode="decimal" value={line.quantity} id={`quantity-${line.productId}`}
                        aria-label={t(`${line.name} miktarı`, `Quantity of ${line.name}`)} aria-describedby={`hint-${line.productId}`}
                        aria-invalid={!amount} enterKeyHint="next" onFocus={(e) => e.target.select()}
                        onKeyDown={(e) => { if (e.key === 'Enter') form.current?.querySelector<HTMLInputElement>(`#cost-${line.productId}`)?.focus() }}
                        onChange={(e) => change(line.productId, { quantity: e.target.value })} />
                    ),
                  },
                  {
                    header: t('Birim fiyat (TL)', 'Unit price (TL)'),
                    cell: ({ line, cost }) => (
                      <input className="number" inputMode="decimal" value={line.cost} id={`cost-${line.productId}`}
                        aria-label={t(`${line.name} birim fiyatı`, `Unit price of ${line.name}`)} aria-describedby={`hint-${line.productId}`}
                        aria-invalid={cost === null} enterKeyHint="next" onFocus={(e) => e.target.select()}
                        onKeyDown={(e) => { if (e.key === 'Enter') searchField.current?.focus() }}
                        onChange={(e) => change(line.productId, { cost: e.target.value })} />
                    ),
                  },
                  { header: t('Tutar', 'Amount'), right: true, cell: ({ net }) => <b>{net === null ? '–' : money(net / 100)}</b> },
                  {
                    header: t('Sil', 'Remove'), right: true, quiet: true,
                    cell: ({ line }) => (
                      <button className="link" aria-label={t(`${line.name} satırını sil`, `Remove ${line.name}`)} onClick={() => remove(line)}>{t('Sil', 'Remove')}</button>
                    ),
                  },
                ]} />
              )}
            </fieldset>
          </section>
          <aside className="card pad">
            <h2>{t('Özet', 'Summary')}</h2>
            <p className="sum grand"><span>{t('Toplam, KDV hariç', 'Total, excluding VAT')}</span><b>{money(total / 100)} TL</b></p>
            <div className="actions" aria-live="polite">
              {error && <Problem>{t(...error)}</Problem>}
              <button className="primary" disabled={missing !== null || busy} aria-describedby="save-hint" onClick={save}>
                {busy ? t('Kaydediliyor…', 'Saving…') : t('Taslağı kaydet', 'Save draft')}
              </button>
              <p className="mute" id="save-hint">{missing ?? t('Kaydettikten sonra bakıp gönderirsin.', 'After saving you can check it and send it.')}</p>
            </div>
          </aside>
        </div>
      )}
    </>
  )
}
