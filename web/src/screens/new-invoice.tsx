import { useEffect, useRef, useState } from 'react'
import { Link, useBlocker, useNavigate } from 'react-router'
import { ApiError, get, getAll, post } from '../api/client'
import { hasRole, useSession } from '../api/session'
import type { Customer, Invoice, Product, StockRow } from '../api/types'
import { LoadStatus } from '../components'
import { money, quantity, unitName } from '../lib/format'
import { lineAmounts, parseDecimal, totals } from '../lib/invoice'
import { describe } from '../lib/messages'
import { matches } from '../lib/stock'
import { useLoad } from '../lib/useLoad'
import { Summary } from './invoice-detail'

interface Line {
  product: Product
  quantity: string
  discount: string
}

/** The exact request, kept so that a retry repeats it with the same key. */
interface Attempt {
  key: string
  body: unknown
}

/** randomUUID() is missing when the page is opened over plain http from another machine. */
const newKey = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')

export function NewInvoice() {
  if (!hasRole(useSession()!, 'Sales')) {
    return (
      <>
        <h1>Yeni fatura</h1>
        <p className="info">Faturayı yalnızca satışçı kesebilir. <Link to="/fatura">Faturalara dön</Link></p>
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
  const [error, setError] = useState('')
  const [phase, setPhase] = useState<'editing' | 'sending' | 'unknown'>('editing')

  // Set while an invoice may exist that this screen has not seen yet.
  const attempt = useRef<Attempt | null>(null)
  const sending = useRef(false)
  const blocker = useBlocker(() => attempt.current !== null)
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (attempt.current) event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  const locked = phase !== 'editing'
  const rows = lines.map((line) => {
    const amount = parseDecimal(line.quantity, 3)
    const discount = parseDecimal(line.discount || '0', 2)
    const inStock = stock.data?.find((row) => row.productId === line.product.id)?.quantity ?? 0
    const problem =
      amount === null || amount === 0 ? 'Miktarı 0’dan büyük yaz. Ondalık için virgül kullan.'
      : discount === null || discount > 100 ? 'İndirimi 0 ile 100 arasında yaz. Ondalık için virgül kullan.'
      : amount > inStock ? `Stok yetmiyor: ${quantity(inStock)} ${unitName[line.product.unit]} var.`
      : null
    return { line, amount, discount, inStock, problem }
  })
  const sum = totals(rows.flatMap(({ line, amount, discount }) =>
    amount === null || discount === null || discount > 100 ? [] : [{
      vatRate: line.product.vatRate,
      amounts: lineAmounts(amount, line.product.salesPrice, discount, line.product.vatRate),
    }]))
  const ready = customerId !== '' && rows.length > 0 && rows.every((row) => row.problem === null)

  const change = (productId: number, part: Partial<Line>) =>
    setLines((old) => old.map((line) => (line.product.id === productId ? { ...line, ...part } : line)))

  const add = (product: Product) => {
    setSearch('')
    const existing = lines.find((line) => line.product.id === product.id)
    if (!existing) {
      setLines([...lines, { product, quantity: '1', discount: '0' }])
      return
    }
    const amount = parseDecimal(existing.quantity, 3)
    if (amount !== null) {
      change(product.id, { quantity: String(Math.round((amount + 1) * 1000) / 1000).replace('.', ',') })
    }
  }

  const submit = async () => {
    if (sending.current) return
    sending.current = true
    attempt.current ??= {
      key: newKey(),
      body: {
        customerId: Number(customerId),
        lines: rows.map(({ line, amount, discount }) => ({
          productId: line.product.id, quantity: amount, discountPercent: discount,
        })),
      },
    }
    setPhase('sending')
    setError('')
    try {
      const { key, body } = attempt.current
      const invoice = await post<Invoice>('/api/invoices', body, { 'Idempotency-Key': key })
      attempt.current = null
      void navigate(`/fatura/${invoice.id}`, { state: 'issued', replace: true })
    } catch (e) {
      const refused = e instanceof ApiError && e.status >= 400 && e.status < 500
        && !e.message.includes('still being processed')
      if (!refused) {
        setPhase('unknown')
        return
      }
      // The API said no, so nothing was issued and the next try is a new request.
      attempt.current = null
      setPhase('editing')
      stock.reload()
      setError(e.message.startsWith('Insufficient stock') ? 'Stok yetmedi, fatura kesilmedi. Stok adetleri yenilendi.'
        : e.status === 409 ? 'Fatura kesilmedi. Müşteri ya da ürünlerden biri artık pasif olabilir.'
        : describe(e))
    } finally {
      sending.current = false
    }
  }

  const found = search.trim()
    ? (products.data ?? []).filter((product) => product.isActive && matches(product, search)).slice(0, 8)
    : []

  return (
    <>
      <title>Yeni fatura | Restockline</title>
      <p><Link to="/fatura">Faturalar</Link></p>
      <h1>Yeni fatura</h1>
      <LoadStatus loads={[customers, products, stock]} />
      {customers.data && products.data && stock.data && (
        <div className="invoice">
          <section className="card pad">
            <fieldset disabled={locked}>
              <label className="field">
                Müşteri
                <select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                  <option value="">Müşteri seç</option>
                  {customers.data.filter((customer) => customer.isActive).map((customer) => (
                    <option key={customer.id} value={customer.id}>{customer.title}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                Ürün ekle
                <input type="search" placeholder="Ürün ya da kod ara" value={search}
                  onChange={(e) => setSearch(e.target.value)} />
              </label>
              {search.trim() && (
                <ul className="results">
                  {found.map((product) => (
                    <li key={product.id}>
                      <button onClick={() => add(product)}>
                        {product.name}<span>{product.sku}, {money(product.salesPrice)} TL</span>
                      </button>
                    </li>
                  ))}
                  {found.length === 0 && <li className="empty">Satışta böyle bir ürün yok.</li>}
                </ul>
              )}
              {rows.length === 0 ? <p className="empty">Faturaya eklemek için ürün ara.</p> : (
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Ürün</th><th>Miktar</th><th className="right">Fiyat</th><th>İndirim %</th>
                        <th className="right">KDV</th><th className="right">Net</th><th><span className="hidden">Sil</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map(({ line, amount, discount, inStock, problem }) => {
                        const { product } = line
                        return (
                          <tr key={product.id}>
                            <td>
                              {product.name}
                              <small className={problem ? 'problem' : ''} id={`hint-${product.id}`}>
                                {problem ?? `Kesince stokta ${quantity(inStock - amount!)} kalır`}
                              </small>
                            </td>
                            <td>
                              <input className="number" inputMode="decimal" value={line.quantity}
                                aria-label={`${product.name} miktarı`} aria-describedby={`hint-${product.id}`}
                                aria-invalid={problem !== null}
                                onChange={(e) => change(product.id, { quantity: e.target.value })} />
                            </td>
                            <td className="right">{money(product.salesPrice)}</td>
                            <td>
                              <input className="number" inputMode="decimal" value={line.discount}
                                aria-label={`${product.name} indirimi`} aria-describedby={`hint-${product.id}`}
                                onChange={(e) => change(product.id, { discount: e.target.value })} />
                            </td>
                            <td className="right">%{product.vatRate}</td>
                            <td className="right">
                              <b>{amount === null || discount === null || discount > 100 ? '–'
                                : money(lineAmounts(amount, product.salesPrice, discount, product.vatRate).net / 100)}</b>
                            </td>
                            <td className="right">
                              <button className="link" aria-label={`${product.name} satırını sil`}
                                onClick={() => setLines(lines.filter((l) => l !== line))}>Sil</button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </fieldset>
          </section>
          <aside className="card pad">
            <Summary net={sum.net / 100} grand={sum.grand / 100}
              rates={sum.rates.map((r) => ({ rate: r.rate, net: r.net / 100, vat: r.vat / 100 }))} />
            <div className="actions" aria-live="polite">
              {error && <p className="note" role="alert">{error}</p>}
              {phase === 'unknown' ? (
                <>
                  <p className="info">
                    Yanıt gelmedi, fatura kesilmiş olabilir. Tekrar dene; aynı istek yollanır, ikinci fatura oluşmaz.
                  </p>
                  <button className="primary" onClick={submit}>Tekrar dene</button>
                </>
              ) : (
                <button className="primary" disabled={!ready || locked} onClick={submit}>
                  {phase === 'sending' ? 'Kesiliyor…' : 'Faturayı kes'}
                </button>
              )}
              <p className="mute">Numara kesince verilir, arada boşluk kalmaz.</p>
            </div>
          </aside>
        </div>
      )}
      {blocker.state === 'blocked' && (
        <div className="leave" role="alertdialog" aria-labelledby="leave-title">
          <h2 id="leave-title">Fatura kesilmiş olabilir</h2>
          <p>Çıkarsan yeni fatura kesmeden önce listeye bak.</p>
          <div className="actions">
            <button className="primary" autoFocus onClick={() => blocker.reset()}>Burada kal</button>
            <button className="ghost" onClick={() => blocker.proceed()}>Yine de çık</button>
          </div>
        </div>
      )}
    </>
  )
}
