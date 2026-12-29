import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { get, getAll } from '../api/client'
import { hasRole, useSession } from '../api/session'
import type { Customer, Product, StockRow } from '../api/types'
import { LoadStatus, Problem } from '../components'
import { t, useLanguage, type Text } from '../language'
import { decimalMark, money, percent, quantity, unitName } from '../lib/format'
import { lineAmounts, parseDecimal, totals } from '../lib/invoice'
import { describe } from '../lib/messages'
import { matches } from '../lib/stock'
import { useIssueInvoice } from '../lib/useIssueInvoice'
import { useLoad } from '../lib/useLoad'
import { Table } from '../table'
import { Summary } from './invoice-detail'

interface Line {
  product: Product
  quantity: string
  discount: string
}

export function NewInvoice() {
  useLanguage()
  if (!hasRole(useSession()!, 'Sales')) {
    return (
      <>
        <h1>{t('Yeni fatura', 'New invoice')}</h1>
        <p className="info">{t('Faturayı yalnızca satışçı kesebilir. ', 'Only sales can issue invoices. ')}<Link to="/fatura">{t('Faturalara dön', 'Back to the invoices')}</Link></p>
      </>
    )
  }
  return <Form />
}

function Form() {
  const navigate = useNavigate()
  const customers = useLoad(() => getAll<Customer>('/api/customers'), 'customers')
  const products = useLoad(() => getAll<Product>('/api/products'), 'products')
  const stock = useLoad(() => get<StockRow[]>('/api/stock'), 'stock')

  const [customerId, setCustomerId] = useState('')
  const [lines, setLines] = useState<Line[]>([])
  const [search, setSearch] = useState('')
  const searchField = useRef<HTMLInputElement>(null)
  const picker = useRef<HTMLDivElement>(null)
  const form = useRef<HTMLFieldSetElement>(null)
  /** The line whose quantity gets the focus once it is on the screen. A new object also refocuses the same line. */
  const [added, setAdded] = useState<{ productId: number }>()
  const [error, setError] = useState<Text>()

  const { phase, issue, retry, blocker } = useIssueInvoice(
    (invoice) => void navigate(`/fatura/${invoice.id}`, { state: 'issued', replace: true }),
    (refusal) => {
      stock.reload()
      setError(refusal.code === 'insufficient_stock' ? ['Stok yetmedi, fatura kesilmedi. Stok adetleri yenilendi.', 'Not enough stock, so no invoice was issued. The stock numbers were refreshed.']
        : refusal.status === 409 ? ['Fatura kesilmedi. Müşteri ya da ürünlerden biri artık pasif olabilir.', 'No invoice was issued. The customer or one of the products may be inactive now.']
        : describe(refusal))
    },
  )
  const locked = phase !== 'editing'

  // Right after a product comes how many of it. Enter there goes back to the search.
  useEffect(() => {
    if (added) form.current?.querySelector<HTMLInputElement>(`#quantity-${added.productId}`)?.focus()
  }, [added])

  const stockOf = (product: Product) => stock.data?.find((row) => row.productId === product.id)?.quantity ?? 0
  const rows = lines.map((line) => {
    const amount = parseDecimal(line.quantity, 3)
    const discount = parseDecimal(line.discount || '0', 2)
    const inStock = stockOf(line.product)
    const short = amount !== null && amount > inStock
    const problem =
      amount === null || amount === 0 ? t('Miktarı 0’dan büyük yaz. Ondalık için virgül kullan.', 'Enter a quantity above 0. Use a dot for decimals.')
      : discount === null || discount > 100 ? t('İndirimi 0 ile 100 arasında yaz. Ondalık için virgül kullan.', 'Enter a discount from 0 to 100. Use a dot for decimals.')
      : short ? t(`Stok yetmiyor: ${quantity(inStock)} ${unitName(line.product.unit)} var.`, `Not enough stock: ${quantity(inStock)} ${unitName(line.product.unit)} left.`)
      : null
    const { salesPrice, vatRate } = line.product
    const amounts = amount === null || discount === null || discount > 100
      ? null : lineAmounts(amount, salesPrice, discount, vatRate)
    return { line, amount, discount, inStock, short, problem, amounts }
  })
  const sum = totals(rows.flatMap(({ line, amounts }) => (amounts ? [{ vatRate: line.product.vatRate, amounts }] : [])))
  const missing =
    customerId === '' ? t('Önce müşteri seç.', 'Choose a customer first.')
    : rows.length === 0 ? t('Faturaya en az bir ürün ekle.', 'Add at least one product.')
    : rows.some((row) => row.problem !== null) ? t('Uyarı olan satırı düzelt.', 'Fix the line with the warning.')
    : null

  const change = (productId: number, part: Partial<Line>) =>
    setLines((old) => old.map((line) => (line.product.id === productId ? { ...line, ...part } : line)))

  const remove = (line: Line) => {
    setLines(lines.filter((other) => other !== line))
    searchField.current?.focus()
  }

  const add = (product: Product) => {
    setSearch('')
    setAdded({ productId: product.id })
    const existing = lines.find((line) => line.product.id === product.id)
    if (!existing) {
      setLines([...lines, { product, quantity: '1', discount: '0' }])
      return
    }
    const amount = parseDecimal(existing.quantity, 3)
    if (amount !== null) {
      change(product.id, { quantity: String(Math.round((amount + 1) * 1000) / 1000).replace('.', decimalMark()) })
    }
  }

  const submit = () => {
    setError(undefined)
    void issue({
      customerId: Number(customerId),
      lines: rows.map(({ line, amount, discount }) => ({
        productId: line.product.id, quantity: amount!, discountPercent: discount!,
      })),
    })
  }

  /** Arrow keys walk from the search field through the results and back, Escape closes them. */
  const walk = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      setSearch('')
      searchField.current?.focus()
    }
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    if (step === 0) return
    event.preventDefault()
    const stops = [...picker.current!.querySelectorAll<HTMLElement>('input, .results button')]
    stops[stops.indexOf(document.activeElement as HTMLElement) + step]?.focus()
  }
  const toSearch = (event: KeyboardEvent) => {
    if (event.key === 'Enter') searchField.current?.focus()
  }

  const customer = customers.data?.find(({ id }) => String(id) === customerId)
  const found = search.trim()
    ? (products.data ?? []).filter((product) => product.isActive && matches(product, search)).slice(0, 8)
    : []

  return (
    <>
      <title>{t('Yeni fatura | Restockline', 'New invoice | Restockline')}</title>
      <p><Link className="back" to="/fatura">{t('Faturalar', 'Invoices')}</Link></p>
      <h1>{t('Yeni fatura', 'New invoice')}</h1>
      <LoadStatus loads={[customers, products, stock]} bars={7} />
      {customers.data && products.data && stock.data && (
        <div className="invoice entry">
          <section className="card pad">
            <fieldset disabled={locked} ref={form}>
              <label className="field">
                {t('Müşteri', 'Customer')}
                <select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                  <option value="">{t('Müşteri seç', 'Choose a customer')}</option>
                  {customers.data.filter((customer) => customer.isActive).map((customer) => (
                    <option key={customer.id} value={customer.id}>{customer.title}</option>
                  ))}
                </select>
              </label>
              {customer && <p className="customer">{t('Vergi no', 'Tax no.')} {customer.taxNumber}, {customer.address}</p>}
              <div className="picker" ref={picker} onKeyDown={walk}>
                <label className="field">
                  {t('Ürün ekle', 'Add a product')}
                  <input ref={searchField} type="search" placeholder={t('Ürün ya da kod ara', 'Search by product or code')} value={search}
                    autoComplete="off" aria-describedby="picker-hint"
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && found[0]) { e.preventDefault(); add(found[0]) } }} />
                </label>
                <p className="hidden" id="picker-hint">{t('Enter ilk sonucu ekler, ok tuşları sonuçlarda gezer.', 'Enter adds the first result, the arrow keys move through the results.')}</p>
                {search.trim() && (
                  <ul className="results">
                    {found.map((product) => (
                      <li key={product.id}>
                        <button onClick={() => add(product)}>
                          {product.name}
                          <span>{product.sku}, {money(product.salesPrice)} TL, {t('stokta', 'in stock')} {quantity(stockOf(product))} {unitName(product.unit)}</span>
                        </button>
                      </li>
                    ))}
                    {found.length === 0 && <li className="empty">{t('Satışta böyle bir ürün yok.', 'No such product on sale.')}</li>}
                  </ul>
                )}
              </div>
              {rows.length === 0 ? <p className="empty">{t('Faturaya eklemek için ürün ara.', 'Search for a product to add it to the invoice.')}</p> : (
                <Table rows={rows} id={({ line }) => line.product.id} columns={[
                  {
                    header: t('Ürün', 'Product'), heading: true,
                    cell: ({ line: { product }, amount, inStock, short, problem }) => (
                      <>
                        {product.name}
                        <small className={short ? 'problem low-text' : problem ? 'problem' : ''} id={`hint-${product.id}`}>
                          {problem ?? t(`Kesince stokta ${quantity(inStock - amount!)} kalır`, `Leaves ${quantity(inStock - amount!)} in stock`)}
                        </small>
                      </>
                    ),
                  },
                  {
                    header: t('Miktar', 'Quantity'),
                    cell: ({ line: { product, quantity: text }, short, amount }) => (
                      <input className={short ? 'number short' : 'number'} inputMode="decimal" value={text} id={`quantity-${product.id}`}
                        aria-label={t(`${product.name} miktarı`, `Quantity of ${product.name}`)} aria-describedby={`hint-${product.id}`}
                        aria-invalid={short || !amount} enterKeyHint="next" onKeyDown={toSearch}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => change(product.id, { quantity: e.target.value })} />
                    ),
                  },
                  { header: t('Fiyat', 'Price'), right: true, cell: ({ line }) => money(line.product.salesPrice) },
                  {
                    header: t('İndirim %', 'Discount %'),
                    cell: ({ line: { product, discount: text }, discount }) => (
                      <input className="number" inputMode="decimal" value={text}
                        aria-label={t(`${product.name} indirimi`, `Discount on ${product.name}`)} aria-describedby={`hint-${product.id}`}
                        aria-invalid={discount === null || discount > 100} enterKeyHint="next" onKeyDown={toSearch}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => change(product.id, { discount: e.target.value })} />
                    ),
                  },
                  { header: t('KDV', 'VAT'), right: true, cell: ({ line }) => percent(line.product.vatRate) },
                  { header: t('Net', 'Net'), right: true, cell: ({ amounts }) => <b>{amounts ? money(amounts.net / 100) : '–'}</b> },
                  {
                    header: t('Sil', 'Remove'), right: true, quiet: true,
                    cell: ({ line }) => (
                      <button className="link" aria-label={t(`${line.product.name} satırını sil`, `Remove ${line.product.name}`)} onClick={() => remove(line)}>{t('Sil', 'Remove')}</button>
                    ),
                  },
                ]} />
              )}
            </fieldset>
          </section>
          <aside className="card pad">
            <h2>{t('Özet', 'Summary')}</h2>
            <Summary net={sum.net / 100} grand={sum.grand / 100}
              rates={sum.rates.map((r) => ({ rate: r.rate, net: r.net / 100, vat: r.vat / 100 }))} />
            <div className="actions" aria-live="polite">
              {error && <Problem>{t(...error)}</Problem>}
              {phase === 'unknown' ? (
                <>
                  <p className="info">
                    {t('Yanıt gelmedi, fatura kesilmiş olabilir. Tekrar dene; aynı istek yollanır, ikinci fatura oluşmaz.', 'No answer came, so the invoice may have been issued. Try again: the same request is sent, so there will be no second invoice.')}
                  </p>
                  <button className="primary" onClick={retry}>{t('Tekrar dene', 'Try again')}</button>
                </>
              ) : (
                <button className="primary" disabled={missing !== null || locked} aria-describedby="issue-hint" onClick={submit}>
                  {phase === 'sending' ? t('Kesiliyor…', 'Issuing…') : t('Faturayı kes', 'Issue invoice')}
                </button>
              )}
              <p className="mute" id="issue-hint">{missing ?? t('Numara kesince verilir, arada boşluk kalmaz.', 'The number is given on issue, so there are no gaps.')}</p>
            </div>
          </aside>
        </div>
      )}
      {blocker.state === 'blocked' && (
        <div className="leave" role="alertdialog" aria-labelledby="leave-title">
          <h2 id="leave-title">{t('Fatura kesilmiş olabilir', 'The invoice may have been issued')}</h2>
          <p>{t('Çıkarsan yeni fatura kesmeden önce listeye bak.', 'If you leave, check the list before you issue a new invoice.')}</p>
          <div className="actions">
            <button className="primary" autoFocus onClick={() => blocker.reset()}>{t('Burada kal', 'Stay here')}</button>
            <button className="ghost" onClick={() => blocker.proceed()}>{t('Yine de çık', 'Leave anyway')}</button>
          </div>
        </div>
      )}
    </>
  )
}
