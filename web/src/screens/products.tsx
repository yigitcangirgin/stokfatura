import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { ApiError, get, getAll, post, put } from '../api/client'
import { hasRole, useSession } from '../api/session'
import type { Product, Unit } from '../api/types'
import { Choice } from '../choice'
import { Done, LoadStatus, Problem } from '../components'
import { plural, t, useLanguage, type Text } from '../language'
import { money, percent, typed, unitName } from '../lib/format'
import { parseDecimal } from '../lib/invoice'
import { describe } from '../lib/messages'
import { matches } from '../lib/stock'
import { useChange } from '../lib/useChange'
import { useLoad } from '../lib/useLoad'
import { useSave } from '../lib/useSave'
import { Table } from '../table'

const filters: Record<'active' | 'inactive' | 'all', Text> = {
  active: ['Satışta', 'On sale'],
  inactive: ['Pasif', 'Inactive'],
  all: ['Tümü', 'All'],
}

export function Products() {
  useLanguage()
  const edits = hasRole(useSession()!, 'Purchasing')
  const done = useLocation().state as Text | null
  const products = useLoad(() => getAll<Product>('/api/products'), 'products')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<keyof typeof filters>('active')
  const rows = (products.data ?? []).filter((product) =>
    (filter === 'all' || product.isActive === (filter === 'active')) && matches(product, search))

  return (
    <>
      <title>{t('Ürünler | Restockline', 'Products | Restockline')}</title>
      <p><Link className="back" to="/stok">{t('Stok', 'Stock')}</Link></p>
      <div className="heading">
        <div>
          <h1>{t('Ürünler', 'Products')}</h1>
          {products.data && <p className="subtitle">{t(`${products.data.length} ürün`, plural(products.data.length, 'product'))}</p>}
        </div>
        {edits && <Link className="primary" to="/urun/yeni">{t('Yeni ürün', 'New product')}</Link>}
      </div>
      {done && <Done>{t(...done)}</Done>}
      <div className="bar">
        <input type="search" aria-label={t('Ürün ara', 'Search products')} placeholder={t('Ürün ya da kod ara', 'Search by product or code')}
          value={search} onChange={(e) => setSearch(e.target.value)} />
        <Choice label={t('Hangi ürünler', 'Which products')} options={filters} value={filter} onChange={setFilter} />
      </div>
      <LoadStatus loads={[products]} bars={10} />
      {products.data && (
        <section className="card pad">
          {rows.length === 0 ? <p className="empty">{t('Burada ürün yok.', 'No products here.')}</p> : (
            <Table className="invoice-list" rows={rows} id={(product) => product.id} sortedBy={t('Kod', 'Code')} columns={[
              { header: t('Ürün', 'Product'), heading: true, sort: (product) => product.name, cell: (product) => (edits ? <Link to={`/urun/${product.id}`}>{product.name}</Link> : product.name) },
              { header: t('Kod', 'Code'), sort: (product) => product.sku, cell: (product) => product.sku },
              { header: t('KDV', 'VAT'), sort: (product) => product.vatRate, cell: (product) => <><span className="narrow">{t('KDV ', 'VAT ')}</span>{percent(product.vatRate)}</> },
              { header: t('Durum', 'Status'), cell: (product) => <span className={product.isActive ? 'mute' : 'chip'}>{t(...filters[product.isActive ? 'active' : 'inactive'])}</span> },
              { header: t('Satış fiyatı (TL)', 'Sales price (TL)'), right: true, sort: (product) => product.salesPrice, cell: (product) => <b>{money(product.salesPrice)}<span className="narrow"> TL</span></b> },
            ]} />
          )}
        </section>
      )}
    </>
  )
}

export function ProductEditor() {
  useLanguage()
  const { id } = useParams()
  const edits = hasRole(useSession()!, 'Purchasing')
  const load = useLoad(async () => (id && edits ? await get<Product>(`/api/products/${encodeURIComponent(id)}`) : null), id ?? '')
  const { change, message, locked } = useChange(load)
  const product = load.data
  const title = id ? product?.name ?? t('Ürün', 'Product') : t('Yeni ürün', 'New product')

  return (
    <div className="document">
      <title>{`${title} | Restockline`}</title>
      <p><Link className="back" to="/urun">{t('Ürünler', 'Products')}</Link></p>
      <h1>{title}</h1>
      {!edits ? <p className="info">{t('Ürünleri yalnızca satın almacı ve yönetici değiştirebilir.', 'Only a purchaser or an administrator can change products.')}</p> : (
        <>
          {message && (message.bad ? <Problem>{t(...message.text)}</Problem> : <Done>{t(...message.text)}</Done>)}
          <LoadStatus loads={[load]} bars={9} />
          {product !== undefined && <ProductForm key={product?.version} product={product} />}
          {product && (
            <section className="card decide still" aria-label={t('Satış durumu', 'Sale status')}>
              <p className="mute">{product.isActive
                ? t('Satıştan kaldırılan ürün yeni fatura ve taleplere eklenemez. Stoğu ve geçmişi kalır.', 'A product taken off sale cannot be added to new invoices and requests. Its stock and history stay.')
                : t('Bu ürün satışta değil, yeni fatura ve taleplere eklenemez.', 'This product is not on sale, so it cannot be added to new invoices and requests.')}</p>
              <div>
                <button className="ghost" disabled={locked} onClick={() => (product.isActive
                  ? change(`/api/products/${product.id}/deactivate`, () => ['Ürün satıştan kaldırıldı.', 'The product was taken off sale.'])
                  : change(`/api/products/${product.id}/activate`, () => ['Ürün yeniden satışta.', 'The product is on sale again.']))}>
                  {product.isActive ? t('Satıştan kaldır', 'Take off sale') : t('Yeniden satışa aç', 'Put back on sale')}
                </button>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}

const units: Unit[] = ['Piece', 'Box', 'Kg']
const vatRates = [1, 10, 20]

function ProductForm({ product }: { product: Product | null }) {
  const navigate = useNavigate()
  const [name, setName] = useState(product?.name ?? '')
  const [sku, setSku] = useState(product?.sku ?? '')
  const [unit, setUnit] = useState<Unit>(product?.unit ?? 'Piece')
  const [vatRate, setVatRate] = useState(product?.vatRate ?? 20)
  // Undefined until something is typed, so the stored number follows the language's decimal mark.
  const [price, setPrice] = useState<string>()
  const [line, setLine] = useState<string>()
  const priceText = price ?? (product ? typed(product.salesPrice) : '')
  const lineText = line ?? typed(product?.criticalStockLevel ?? 0)
  const salesPrice = parseDecimal(priceText, 2)
  const criticalStockLevel = parseDecimal(lineText, 3)
  const { save, busy, error } = useSave((e) => (e instanceof ApiError && e.status === 409 && e.code !== 'stale_version'
    ? ['Kaydedilmedi. Bu kod başka bir üründe kullanılıyor.', 'Not saved. Another product already uses this code.'] : describe(e)))

  const missing =
    name.trim() === '' ? t('Ürünün adını yaz.', 'Enter the name of the product.')
    : sku.trim() === '' ? t('Ürünün kodunu yaz.', 'Enter the code of the product.')
    : priceText.trim() === '' ? t('Satış fiyatını yaz.', 'Enter the sales price.')
    : salesPrice === null ? t('Satış fiyatını en çok iki ondalıkla yaz. Ondalık için virgül kullan.', 'Enter the sales price with up to two decimals. Use a dot for decimals.')
    : criticalStockLevel === null ? t('Stok çizgisini en çok üç ondalıkla yaz. Ondalık için virgül kullan.', 'Enter the stock line with up to three decimals. Use a dot for decimals.')
    : null

  const send = () => save(async () => {
    const body = { sku: sku.trim(), name: name.trim(), unit, vatRate, salesPrice, criticalStockLevel, version: product?.version }
    const saved = await (product ? put<Product>(`/api/products/${product.id}`, body) : post<Product>('/api/products', body))
    const done: Text = product ? [`${saved.name} kaydedildi.`, `${saved.name} was saved.`] : [`${saved.name} eklendi.`, `${saved.name} was added.`]
    await navigate('/urun', { state: done })
  })

  return (
    <form className="card pad" onSubmit={(e) => { e.preventDefault(); if (!missing) void send() }}>
      <fieldset disabled={busy}>
        <label className="field">{t('Ürün adı', 'Product name')}<input value={name} maxLength={200} autoComplete="off" onChange={(e) => setName(e.target.value)} /></label>
        <label className="field">{t('Kod', 'Code')}<input value={sku} maxLength={40} autoComplete="off" autoCapitalize="characters" spellCheck={false} onChange={(e) => setSku(e.target.value)} /></label>
        <label className="field">
          {t('Birim', 'Unit')}
          <select value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>{units.map((u) => <option key={u} value={u}>{unitName(u)}</option>)}</select>
        </label>
        {product && unit !== product.unit && <p className="customer">{t('Stoktaki ve eski kayıtlardaki miktarlar çevrilmez, yalnızca birimin adı değişir.', 'Quantities in stock and on old records are not converted, only the name of the unit changes.')}</p>}
        <label className="field">
          {t('KDV oranı', 'VAT rate')}
          <select value={vatRate} onChange={(e) => setVatRate(Number(e.target.value))}>{vatRates.map((rate) => <option key={rate} value={rate}>{percent(rate)}</option>)}</select>
        </label>
        <label className="field">
          {t('Satış fiyatı (TL, KDV hariç)', 'Sales price (TL, excluding VAT)')}
          <input inputMode="decimal" autoComplete="off" value={priceText} aria-invalid={priceText.trim() !== '' && salesPrice === null} onChange={(e) => setPrice(e.target.value)} />
        </label>
        <label className="field">
          {t('Stok çizgisi', 'Stock line')}
          <input inputMode="decimal" autoComplete="off" value={lineText} aria-invalid={criticalStockLevel === null} aria-describedby="line-hint" onChange={(e) => setLine(e.target.value)} />
        </label>
        <p className="customer" id="line-hint">{t('Stok bu miktarın altına inince uyarı çıkar. 0 yazarsan çizgi olmaz.', 'A warning appears when stock falls below this quantity. With 0 there is no line.')}</p>
      </fieldset>
      <div className="actions" aria-live="polite">
        {error && <Problem>{t(...error)}</Problem>}
        <button className="primary" disabled={missing !== null || busy} aria-describedby="save-hint">{busy ? t('Kaydediliyor…', 'Saving…') : t('Kaydet', 'Save')}</button>
        <p className="mute" id="save-hint">{missing}</p>
      </div>
    </form>
  )
}
