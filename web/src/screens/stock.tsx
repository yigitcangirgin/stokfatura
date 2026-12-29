import * as m from 'motion/react-m'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { get, getAll } from '../api/client'
import { hasRole, useSession } from '../api/session'
import type { Paged, Product, StockMovement, StockRow } from '../api/types'
import { Choice } from '../choice'
import { Done, LoadStatus } from '../components'
import { plural, t, useLanguage, type Text } from '../language'
import { date, money, percent, quantity, rounded, unitName } from '../lib/format'
import { DAY, daysToLine, stockHistory } from '../lib/history'
import { barHeight, chartRows, closeness, distance, hasLine, LINE, matches, movementName } from '../lib/stock'
import { useLoad } from '../lib/useLoad'
import { usePendingOrders } from '../shell'
import { Table } from '../table'
import { AdjustStock } from './adjust-stock'

const HistoryChart = lazy(() => import('../charts').then(({ HistoryChart }) => ({ default: HistoryChart })))

/** A shorter bar has no room for its number inside. */
const LABEL_ROOM = 0.11

export function Stock() {
  useLanguage()
  const edits = hasRole(useSession()!, 'Purchasing')
  const stock = useLoad(() => get<StockRow[]>('/api/stock'), 'stock')
  const [search, setSearch] = useState('')
  const [onlyLow, setOnlyLow] = useState(false)
  const [params] = useSearchParams()
  const [picked, setPicked] = useState(Number(params.get('urun')))
  /** Kept here, because a corrected product can leave the filtered list. */
  const [corrected, setCorrected] = useState<Text>()

  const all = (stock.data ?? []).filter((row) => row.isActive || row.quantity !== 0)
  const low = all.filter((row) => row.isCritical).length
  const rows = all.filter((row) => (!onlyLow || row.isCritical) && matches(row, search))
  const inChart = chartRows(rows)
  const selected = rows.find((row) => row.productId === picked) ?? inChart[0] ?? rows[0]
  const detail = useRef<HTMLDivElement>(null)

  const pick = (productId: number) => {
    setPicked(productId)
    setCorrected(undefined)
  }

  /** Next to a wide table the detail is in sight. On a phone it is a screen away, so picking goes there. */
  const pickInTable = (productId: number) => {
    pick(productId)
    const box = detail.current!.getBoundingClientRect()
    if (box.top >= 0 && box.top < window.innerHeight) return
    detail.current!.scrollIntoView({ block: 'start' })
    detail.current!.focus({ preventScroll: true })
  }

  return (
    <>
      <title>{t('Stok | Restockline', 'Stock | Restockline')}</title>
      <div className="heading">
      <h1>
        {!stock.data ? t('Stok', 'Stock')
          : low > 0 ? t(`${low} ürün stok çizgisinin altında`, `${plural(low, 'product')} below the stock line`)
          : t('Bütün ürünler çizginin üstünde', 'All products are above the line')}
      </h1>
      {edits && <Link className="ghost" to="/urun">{t('Ürünleri yönet', 'Manage products')}</Link>}
      </div>
      {stock.data && all.length > 0 && <p className="subtitle">{t(`${all.length} ürün izleniyor`, `Tracking ${plural(all.length, 'product')}`)}</p>}
      <LoadStatus loads={[stock]} bars={9} />
      {stock.data && (
        <>
          <div className="bar">
            <input type="search" aria-label={t('Ürün ara', 'Search products')} placeholder={t('Ürün ya da kod ara', 'Search by product or code')}
              value={search} onChange={(e) => setSearch(e.target.value)} />
            <label className="check">
              <input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} />
              {t('Yalnızca çizginin altındakiler', 'Only those below the line')}
            </label>
          </div>
          {rows.length === 0 && <p className="empty">{t('Bu aramaya uyan ürün yok.', 'No product matches this search.')}</p>}
          {rows.length > 0 && <Chart rows={rows} selected={selected?.productId} onPick={pick} />}
          {selected && (
            <div className="products">
              <div className="detail" ref={detail} tabIndex={-1} role="group" aria-label={selected.name}>
                {corrected && <Done>{t(...corrected)}</Done>}
                <Detail key={selected.productId} row={selected} onChanged={stock.reload} onCorrected={setCorrected} />
              </div>
              <AllProducts rows={rows} selected={selected.productId} onPick={pickInTable} />
            </div>
          )}
        </>
      )}
    </>
  )
}

interface Picking {
  rows: StockRow[]
  selected: number | undefined
  onPick: (productId: number) => void
}

/** The bars rise once after the app opens. On a screen people open all day, a repeat would only be a delay. */
let chartHasRisen = false

const views: Record<'line' | 'amount' | 'value', Text> = { line: ['Çizgiye göre', 'By line'], amount: ['Stok miktarı', 'Quantity'], value: ['Satış değeri', 'Sales value'] }
type View = keyof typeof views

const explanation: Record<View, { title: Text; note: Text }> = {
  line: {
    title: ['Çizgisine en yakın ürünler', 'Products closest to their line'],
    note: ['Çizginin üstünde ölçek sıkıştırılmıştır. Sayılar gerçek stok miktarıdır.', 'The scale is compressed above the line. The numbers are the real quantities.'],
  },
  amount: {
    title: ['Stoğu en çok ürünler', 'Products with the most stock'],
    note: ['Çubuklar gerçek oranda. Her ürünün kendi stok çizgisi üstünde.', 'The bars are to scale. Each product has its own stock line on it.'],
  },
  value: {
    title: ['Stok değeri en yüksek ürünler', 'Products with the highest stock value'],
    note: ['Stok miktarı ile bugünkü satış fiyatının çarpımı, KDV hariç TL.', 'Quantity times today’s sales price, in TL excluding VAT.'],
  },
}

function Chart({ rows: all, selected, onPick }: Picking) {
  const [view, setView] = useState<View>(() => (chartRows(all).length > 0 ? 'line' : 'amount'))
  const products = useLoad(async () => (view === 'value' ? await getAll<Product>('/api/products') : []), view === 'value' ? 'prices' : '')
  const price = new Map(products.data?.map((product) => [product.id, product.salesPrice]))
  const amount = (row: StockRow) => (view === 'value' ? row.quantity * (price.get(row.productId) ?? 0) : row.quantity)
  const rows = view === 'line' ? chartRows(all) : all.toSorted((a, b) => amount(b) - amount(a)).slice(0, 15)
  const largest = Math.max(...rows.map(amount)) || 1
  const share = (row: StockRow) => (view === 'line' ? barHeight(row.quantity, row.criticalStockLevel) : amount(row) / largest)
  const title = t(...explanation[view].title)
  const [rises] = useState(!chartHasRisen)
  useEffect(() => {
    chartHasRisen = true
  }, [])

  return (
    <section className={rises ? 'card levels rises' : 'card levels'} aria-label={title}>
      <div className="levels-head">
        <h2>{title}</h2>
        <Choice label={t('Grafik görünümü', 'Chart view')} options={views} value={view} onChange={setView} />
      </div>
      <p className="mute">{t(...explanation[view].note)}</p>
      {view !== 'value' && <p className="key">{t('Stok çizgisi: ürünün kritik seviyesi', 'Stock line: the critical level of the product')}</p>}
      {view === 'value' && <LoadStatus loads={[products]} />}
      <div className={`plot by-${view}`} style={{ '--columns': rows.length, '--line-at': LINE }}>
        <div className="line" />
        {rows.map((row, i) => {
          const height = share(row)
          const labelInside = view === 'line' && row.isCritical && height >= LABEL_ROOM
          return (
            <m.button layout="position" transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }} key={row.productId} className={row.isCritical ? 'column low' : 'column'} style={{ '--i': i }}
              aria-pressed={row.productId === selected} onClick={() => onPick(row.productId)}
              aria-label={`${row.name}: ${t('stok', 'stock')} ${quantity(row.quantity)}, ${t('çizgi', 'line')} ${quantity(row.criticalStockLevel)}${row.isCritical ? t(', çizginin altında', ', below the line') : ''}${view === 'value' ? `, ${t('değeri', 'value')} ${money(amount(row))} TL` : ''}`}>
              <span className="column-area">
                <span className="column-bar" style={{ '--share': height }}>
                  <b className={labelInside ? 'inside' : ''}>{view === 'value' ? rounded(amount(row)) : quantity(row.quantity)}</b>
                </span>
                {view === 'amount' && hasLine(row) && <i className="own-line" style={{ '--at': row.criticalStockLevel / largest }} />}
              </span>
              <small>{row.name}</small>
            </m.button>
          )
        })}
      </div>
    </section>
  )
}

function AllProducts({ rows, selected, onPick }: Picking) {
  return (
    <section className="card pad">
      <h2>{t('Bütün ürünler', 'All products')}</h2>
      <Table label={t('Bütün ürünler', 'All products')} className="stock-list" rows={rows} id={(row) => row.productId} sortedBy={t('Çizgiye göre', 'Against the line')} rowClass={(row) => (row.productId === selected ? 'selected' : '')}
        columns={[
          { header: t('Kod', 'Code'), sort: (row) => row.sku, cell: (row) => row.sku },
          { header: t('Ürün', 'Product'), heading: true, sort: (row) => row.name, cell: (row) => <button className="link" aria-pressed={row.productId === selected} onClick={() => onPick(row.productId)}>{row.name}</button> },
          { header: t('Stokta', 'In stock'), right: true, sort: (row) => row.quantity, cell: (row) => <b>{quantity(row.quantity)}</b> },
          { header: t('Çizgi', 'Line'), right: true, sort: (row) => row.criticalStockLevel, cell: (row) => (
            row.criticalStockLevel > 0 ? <><span className="narrow">{t('çizgi ', 'line ')}</span>{quantity(row.criticalStockLevel)}</> : t('çizgi yok', 'no line')
          ) },
          { header: t('Çizgiye göre', 'Against the line'), right: true, sort: closeness, cell: (row) => (
            <span className={row.isCritical ? 'low-text' : 'mute'}>{!row.isActive ? t('satışta değil', 'not on sale') : hasLine(row) ? distance(row.quantity, row.criticalStockLevel) : '–'}</span>
          ) },
        ]} />
    </section>
  )
}

function source(movement: StockMovement) {
  if (movement.sourceType === 'Invoice') return <Link to={`/fatura/${movement.sourceId}`}>{t('Fatura', 'Invoice')}</Link>
  if (movement.sourceType === 'PurchaseOrder') return <Link to={`/siparis/${movement.sourceId}`}>{t(`Sipariş #${movement.sourceId}`, `Order #${movement.sourceId}`)}</Link>
  return movement.reason
}

function Detail({ row, onChanged, onCorrected }: { row: StockRow; onChanged: () => void; onCorrected: (message?: Text) => void }) {
  const adjusts = hasRole(useSession()!, 'Warehouse')
  const product = useLoad(() => get<Product>(`/api/products/${row.productId}`), 'product')
  const movements = useLoad(
    () => get<Paged<StockMovement>>(`/api/stock/${row.productId}/movements?pageSize=100`), 'movements')
  const waiting = usePendingOrders().data?.find((order) => order.lines.some((line) => line.productId === row.productId))
  const waitingLine = waiting?.lines.find((line) => line.productId === row.productId)
  const unit = product.data ? unitName(product.data.unit) : ''
  const left = hasLine(row) && movements.data ? daysToLine(row.quantity, row.criticalStockLevel, movements.data.items) : undefined

  return (
    <>
      <section className="card pad">
        <h2>{row.name}</h2>
        <p className="amount"><b className="big">{quantity(row.quantity)}</b> {unit}</p>
        {!row.isActive && <p className="gap">{t('Satışta değil', 'Not on sale')}</p>}
        {hasLine(row) && product.data && (
          <p className={row.isCritical ? 'gap low-text' : 'gap'}>
            {row.quantity === row.criticalStockLevel ? t('Tam çizgide', 'Exactly on the line') : t(`Çizginin ${distance(row.quantity, row.criticalStockLevel, unit)}`, `${distance(row.quantity, row.criticalStockLevel, unit)} the line`)}
          </p>
        )}
        <dl>
          <dt>{t('Kod', 'Code')}</dt><dd>{row.sku}</dd>
          <dt>{t('Stok çizgisi', 'Stock line')}</dt>
          <dd>{row.criticalStockLevel > 0 ? `${quantity(row.criticalStockLevel)} ${unit}` : t('çizgi yok', 'no line')}</dd>
          {product.data && (
            <><dt>{t('Satış fiyatı', 'Sales price')}</dt><dd>{money(product.data.salesPrice)} TL + {percent(product.data.vatRate)} {t('KDV', 'VAT')}</dd></>
          )}
        </dl>
        {left !== undefined && <p className="info">{t(`Son 90 günün satış hızıyla yaklaşık ${quantity(left)} gün sonra çizgiye iner.`, `At the sales pace of the last 90 days it reaches the line in about ${plural(left, 'day')}.`)}</p>}
        <LoadStatus loads={[product]} />
        {waiting && waitingLine && (
          <p className={row.isCritical ? 'warn' : 'info'}>
            {quantity(waitingLine.quantity)} {unitName(waitingLine.unit)} {t('sipariş onay bekliyor.', 'on an order waiting for approval.')}{' '}
            <Link to={`/onay?siparis=${waiting.id}`}>{t('Siparişi aç', 'Open the order')}</Link>
          </p>
        )}
      </section>
      {adjusts && product.data && <AdjustStock row={row} unit={unit} onSent={() => { onCorrected(undefined); onChanged(); movements.reload() }} onDone={onCorrected} />}
      {movements.data && movements.data.items.length > 0 && <History row={row} movements={movements.data} unit={unit} />}
      <section className="card pad">
        <h2>{t('Son hareketler', 'Recent movements')}</h2>
        <LoadStatus loads={[movements]} bars={6} />
        {movements.data?.items.length === 0 && <p className="empty">{t('Bu üründe henüz hareket yok.', 'No movements for this product yet.')}</p>}
        {movements.data && movements.data.items.length > 0 && (
          <div className="movements" tabIndex={0} role="region" aria-label={t('Son hareketler', 'Recent movements')}>
            <Table className="movement-list" rows={movements.data.items.slice(0, 20)} id={(movement) => movement.id} columns={[
              { header: t('Tarih', 'Date'), cell: (movement) => <span className="nowrap">{date(movement.createdAt)}</span> },
              { header: t('Hareket', 'Movement'), heading: true, cell: (movement) => movementName(movement.type) },
              { header: t('Kaynak', 'Source'), cell: source },
              { header: t('Miktar', 'Quantity'), right: true, cell: (movement) => <b>{movement.quantity > 0 && '+'}{quantity(movement.quantity)}</b> },
            ]} />
          </div>
        )}
      </section>
    </>
  )
}

const spans: Record<'30' | '90' | 'all', Text> = { '30': ['30 gün', '30 days'], '90': ['90 gün', '90 days'], all: ['Tümü', 'All'] }

function History({ row, movements, unit }: { row: StockRow; movements: Paged<StockMovement>; unit: string }) {
  const [span, setSpan] = useState<keyof typeof spans>('90')
  const items = movements.items
  // Older movements than the ones loaded would change the start of the curve, so it begins where they end.
  const known = items.length < movements.totalCount ? Date.parse(items.at(-1)!.createdAt) : -Infinity
  const from = Math.max(span === 'all' ? -Infinity : Date.now() - Number(span) * DAY, known)
  return (
    <section className="card pad">
      <div className="heading">
        <h2>{t('Stok geçmişi', 'Stock history')}</h2>
        <Choice label={t('Geçmiş aralığı', 'History range')} options={spans} value={span} onChange={setSpan} />
      </div>
      <Suspense fallback={<div className="chart" style={{ height: 190 }} />}>
        <HistoryChart key={span} points={stockHistory(row.quantity, items, from)} critical={row.criticalStockLevel} unit={unit} />
      </Suspense>
    </section>
  )
}
