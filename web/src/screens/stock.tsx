import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { get } from '../api/client'
import type { Paged, Product, StockMovement, StockRow } from '../api/types'
import { LoadStatus } from '../components'
import { date, money, quantity, unitName } from '../lib/format'
import { barHeight, chartRows, closeness, LINE, matches } from '../lib/stock'
import { useLoad } from '../lib/useLoad'
import { usePendingOrders } from '../shell'
import { Table } from '../table'

/** A shorter bar has no room for its number inside. */
const LABEL_ROOM = 0.11

export function Stock() {
  const stock = useLoad(() => get<StockRow[]>('/api/stock'), 'stock')
  const [search, setSearch] = useState('')
  const [onlyLow, setOnlyLow] = useState(false)
  const [picked, setPicked] = useState<number>()

  const all = stock.data ?? []
  const low = all.filter((row) => row.isCritical).length
  const rows = all.filter((row) => (!onlyLow || row.isCritical) && matches(row, search))
  const inChart = chartRows(rows)
  const selected = rows.find((row) => row.productId === picked) ?? inChart[0] ?? rows[0]
  const detail = useRef<HTMLDivElement>(null)

  /** Next to a wide table the detail is in sight. On a phone it is a screen away, so picking goes there. */
  const pickInTable = (productId: number) => {
    setPicked(productId)
    const box = detail.current!.getBoundingClientRect()
    if (box.top >= 0 && box.top < window.innerHeight) return
    detail.current!.scrollIntoView({ block: 'start' })
    detail.current!.focus({ preventScroll: true })
  }

  return (
    <>
      <title>Stok | Restockline</title>
      <h1>
        {!stock.data ? 'Stok'
          : low > 0 ? `${low} ürün stok çizgisinin altında`
          : 'Bütün ürünler çizginin üstünde'}
      </h1>
      {stock.data && all.length > 0 && <p className="subtitle">{all.length} ürün izleniyor</p>}
      <LoadStatus loads={[stock]} bars={9} />
      {stock.data && (
        <>
          <div className="bar">
            <input type="search" aria-label="Ürün ara" placeholder="Ürün ya da kod ara"
              value={search} onChange={(e) => setSearch(e.target.value)} />
            <label className="check">
              <input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} />
              Yalnızca çizginin altındakiler
            </label>
          </div>
          {rows.length === 0 && <p className="empty">Bu aramaya uyan ürün yok.</p>}
          {inChart.length > 0 && <Chart rows={inChart} selected={selected?.productId} onPick={setPicked} />}
          {selected && (
            <div className="products">
              <div className="detail" ref={detail} tabIndex={-1} role="group" aria-label={selected.name}>
                <Detail key={selected.productId} row={selected} />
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

function Chart({ rows, selected, onPick }: Picking) {
  const [rises] = useState(!chartHasRisen)
  useEffect(() => {
    chartHasRisen = true
  }, [])

  return (
    <section className={rises ? 'card levels rises' : 'card levels'} aria-label="Çizgisine en yakın ürünler">
      <div className="levels-head">
        <h2>Çizgisine en yakın ürünler</h2>
        <p className="key">Stok çizgisi: ürünün kritik seviyesi</p>
      </div>
      <p className="mute">Çizginin üstünde ölçek sıkıştırılmıştır. Sayılar gerçek stok miktarıdır.</p>
      <div className="plot" style={{ '--columns': rows.length, '--line-at': LINE }}>
        <div className="line" />
        {rows.map((row, i) => {
          const share = barHeight(row.quantity, row.criticalStockLevel)
          const labelInside = row.isCritical && share >= LABEL_ROOM
          return (
            <button key={row.productId} className={row.isCritical ? 'column low' : 'column'} style={{ '--i': i }}
              aria-pressed={row.productId === selected} onClick={() => onPick(row.productId)}
              aria-label={`${row.name}: stok ${quantity(row.quantity)}, çizgi ${quantity(row.criticalStockLevel)}${row.isCritical ? ', çizginin altında' : ''}`}>
              <span className="column-area">
                <span className="column-bar" style={{ '--share': share }}>
                  <b className={labelInside ? 'inside' : ''}>{quantity(row.quantity)}</b>
                </span>
              </span>
              <small>{row.name}</small>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function AllProducts({ rows, selected, onPick }: Picking) {
  return (
    <section className="card pad">
      <h2>Bütün ürünler</h2>
      <Table className="stock-list" rows={rows} id={(row) => row.productId} sortedBy="Çizgiye göre" rowClass={(row) => (row.productId === selected ? 'selected' : '')}
        columns={[
          { header: 'Kod', sort: (row) => row.sku, cell: (row) => row.sku },
          { header: 'Ürün', heading: true, sort: (row) => row.name, cell: (row) => <button className="link" aria-pressed={row.productId === selected} onClick={() => onPick(row.productId)}>{row.name}</button> },
          { header: 'Stokta', right: true, sort: (row) => row.quantity, cell: (row) => <b>{quantity(row.quantity)}</b> },
          { header: 'Çizgi', right: true, sort: (row) => row.criticalStockLevel, cell: (row) => (
            row.criticalStockLevel > 0 ? <><span className="narrow">çizgi </span>{quantity(row.criticalStockLevel)}</> : 'çizgi yok'
          ) },
          { header: 'Çizgiye göre', right: true, sort: closeness, cell: (row) => (
            <span className={row.isCritical ? 'low-text' : 'mute'}>{row.criticalStockLevel > 0 ? distance(row) : '–'}</span>
          ) },
        ]} />
    </section>
  )
}

const movementName: Record<StockMovement['type'], string> = {
  PurchaseReceipt: 'Mal kabul',
  Sale: 'Satış',
  InvoiceCancellation: 'Fatura iptali',
  Adjustment: 'Düzeltme',
}

function source(movement: StockMovement) {
  if (movement.sourceType === 'Invoice') return <Link to={`/fatura/${movement.sourceId}`}>Fatura</Link>
  if (movement.sourceType === 'PurchaseOrder') return `Sipariş #${movement.sourceId}`
  return movement.reason
}

/** "5 altında", or "5 adet altında" where the unit is known. */
function distance({ quantity: inStock, criticalStockLevel: line }: StockRow, unit = '') {
  if (inStock === line) return 'tam çizgide'
  return [quantity(Math.abs(inStock - line)), unit, inStock < line ? 'altında' : 'üstünde'].filter(Boolean).join(' ')
}

function Detail({ row }: { row: StockRow }) {
  const product = useLoad(() => get<Product>(`/api/products/${row.productId}`), 'product')
  const movements = useLoad(
    () => get<Paged<StockMovement>>(`/api/stock/${row.productId}/movements?pageSize=20`), 'movements')
  const waiting = usePendingOrders().data?.find((order) => order.lines.some((line) => line.productId === row.productId))
  const waitingLine = waiting?.lines.find((line) => line.productId === row.productId)
  const unit = product.data ? unitName[product.data.unit] : ''

  return (
    <>
      <section className="card pad">
        <h2>{row.name}</h2>
        <p className="amount"><b className="big">{quantity(row.quantity)}</b> {unit}</p>
        {row.criticalStockLevel > 0 && product.data && (
          <p className={row.isCritical ? 'gap low-text' : 'gap'}>
            {row.quantity === row.criticalStockLevel ? 'Tam çizgide' : `Çizginin ${distance(row, unit)}`}
          </p>
        )}
        <dl>
          <dt>Kod</dt><dd>{row.sku}</dd>
          <dt>Stok çizgisi</dt>
          <dd>{row.criticalStockLevel > 0 ? `${quantity(row.criticalStockLevel)} ${unit}` : 'çizgi yok'}</dd>
          {product.data && (
            <><dt>Satış fiyatı</dt><dd>{money(product.data.salesPrice)} TL + %{product.data.vatRate} KDV</dd></>
          )}
        </dl>
        <LoadStatus loads={[product]} />
        {waiting && waitingLine && (
          <p className={row.isCritical ? 'warn' : 'info'}>
            {quantity(waitingLine.quantity)} {unitName[waitingLine.unit]} sipariş onay bekliyor.{' '}
            <Link to={`/onay?siparis=${waiting.id}`}>Siparişi aç</Link>
          </p>
        )}
      </section>
      <section className="card pad">
        <h2>Son hareketler</h2>
        <LoadStatus loads={[movements]} bars={6} />
        {movements.data?.items.length === 0 && <p className="empty">Bu üründe henüz hareket yok.</p>}
        {movements.data && movements.data.items.length > 0 && (
          <div className="movements" tabIndex={0} role="region" aria-label="Son 20 hareket">
            <Table className="movement-list" rows={movements.data.items} id={(movement) => movement.id} columns={[
              { header: 'Tarih', cell: (movement) => <span className="nowrap">{date(movement.createdAt)}</span> },
              { header: 'Hareket', heading: true, cell: (movement) => movementName[movement.type] },
              { header: 'Kaynak', cell: source },
              { header: 'Miktar', right: true, cell: (movement) => <b>{movement.quantity > 0 && '+'}{quantity(movement.quantity)}</b> },
            ]} />
          </div>
        )}
      </section>
    </>
  )
}
