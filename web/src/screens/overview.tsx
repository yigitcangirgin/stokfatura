import * as m from 'motion/react-m'
import { useState } from 'react'
import { Link } from 'react-router'
import { get } from '../api/client'
import type { SalesGroupRow, SalesReport, StockRow, SupplierPurchaseRow } from '../api/types'
import { SalesChart, type Measure, type Shape } from '../charts'
import { Choice } from '../choice'
import { LoadStatus } from '../components'
import { money, percent, quantity } from '../lib/format'
import { addDays, daysBetween, periodName, salesByPeriod, today, type Step } from '../lib/sales'
import { barHeight, chartRows, distance, LINE } from '../lib/stock'
import { useLoad } from '../lib/useLoad'
import { usePendingOrders } from '../shell'
import { Table } from '../table'

const ranges = { '30': 'Son 30 gün', '90': 'Son 90 gün', year: 'Bu yıl' }
type Range = keyof typeof ranges

export function Overview() {
  const [range, setRange] = useState<Range>('90')
  const to = today()
  const from = range === 'year' ? `${to.slice(0, 4)}-01-01` : addDays(to, 1 - Number(range))

  return (
    <>
      <title>Özet | Restockline</title>
      <div className="heading">
        <h1>Özet</h1>
        <Choice label="Tarih aralığı" options={ranges} value={range} onChange={setRange} />
      </div>
      <Sales from={from} to={to} />
      <div className="split">
        <Breakdown from={from} to={to} />
        <div>
          <NearLine />
          <Purchases from={from} to={to} />
        </div>
      </div>
    </>
  )
}

interface Dates {
  from: string
  to: string
}

const query = ({ from, to }: Dates) => `from=${from}&to=${to}`

function Sales({ from, to }: Dates) {
  const [step, setStep] = useState<Step>('week')
  const [measure, setMeasure] = useState<Measure>('net')
  const [view, setView] = useState<Shape | 'table'>('bars')
  const length = daysBetween(from, to) + 1
  // The dates travel with the answer, so the chart never mixes old sales with a new range.
  const sales = useLoad(async () => {
    const [total, before, days] = await Promise.all([
      get<SalesReport>(`/api/reports/sales?${query({ from, to })}`),
      get<SalesReport>(`/api/reports/sales?${query({ from: addDays(from, -length), to: addDays(from, -1) })}`),
      get<SalesGroupRow[]>(`/api/reports/sales-by?group=Day&${query({ from, to })}`),
    ])
    return { total, before, days, from, to, length }
  }, from + to)
  const data = sales.data
  const periods = data && salesByPeriod(data.days, data.from, data.to, step)

  return (
    <section className="card pad board" aria-label="Net satış">
      <div className="board-head">
        <div>
          <h2>Net satış</h2>
          {data && (
            <>
              <p className="amount"><b className="big">{money(data.total.net)}</b> TL</p>
              <p>{data.total.invoiceCount} fatura. {comparison(data.total.net, data.before.net, data.length)}</p>
            </>
          )}
        </div>
        <div className="options">
          <Choice label="Ölçü" options={{ net: 'Tutar', invoiceCount: 'Fatura sayısı' }} value={measure} onChange={setMeasure} />
          <Choice label="Gruplama" options={{ day: 'Gün', week: 'Hafta', month: 'Ay' }} value={step} onChange={setStep} />
          <Choice label="Görünüm" options={{ bars: 'Sütun', line: 'Çizgi', table: 'Tablo' }} value={view} onChange={setView} />
        </div>
      </div>
      <LoadStatus loads={[sales]} bars={7} />
      {periods && (
        <div className={sales.loading ? 'stale' : ''}>
          {view !== 'table' ? <SalesChart periods={periods} step={step} measure={measure} shape={view} /> : (
            <div className="scroll" tabIndex={0} role="region" aria-label="Satış tablosu">
              <Table label="Döneme göre satış" rows={periods.toReversed()} id={(period) => period.start} columns={[
                { header: 'Dönem', heading: true, cell: (period) => periodName(period.start, step) },
                { header: 'Fatura', right: true, cell: (period) => period.invoiceCount },
                { header: 'Net satış (TL)', right: true, cell: (period) => <b>{money(period.net)}</b> },
              ]} />
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function comparison(net: number, before: number, days: number) {
  if (before === 0) return `Önceki ${days} günde satış yok.`
  const change = (net - before) / before
  if (Math.abs(change) < 0.005) return `Önceki ${days} günle aynı.`
  return `Önceki ${days} güne göre ${percent(Math.abs(change))} ${change > 0 ? 'fazla' : 'az'}.`
}

const groups = { Product: 'Ürün', Customer: 'Müşteri', Vat: 'KDV oranı' }

function Breakdown({ from, to }: Dates) {
  const [group, setGroup] = useState<keyof typeof groups>('Product')
  const rows = useLoad(async (): Promise<Share[]> => {
    if (group === 'Vat') {
      const { byRate } = await get<SalesReport>(`/api/reports/sales?${query({ from, to })}`)
      return byRate.map((row) => ({ id: `v${row.rate}`, name: `%${row.rate} KDV`, value: row.base }))
    }
    const sales = await get<SalesGroupRow[]>(`/api/reports/sales-by?group=${group}&${query({ from, to })}`)
    return sales.map((row) => ({ id: `${group}${row.key}`, name: row.label, value: row.net }))
  }, group + from + to)

  return (
    <section className="card pad">
      <div className="heading">
        <h2>Satış dağılımı</h2>
        <Choice label="Dağılım" options={groups} value={group} onChange={setGroup} />
      </div>
      <LoadStatus loads={[rows]} bars={8} />
      {rows.data && <Shares rows={rows.data} stale={rows.loading} empty="Bu aralıkta satış yok." />}
    </section>
  )
}

function Purchases({ from, to }: Dates) {
  const rows = useLoad(() => get<SupplierPurchaseRow[]>(`/api/reports/purchases-by-supplier?${query({ from, to })}`), from + to)
  return (
    <section className="card pad">
      <h2>Tedarikçilerden alım</h2>
      <LoadStatus loads={[rows]} bars={3} />
      {rows.data && (
        <Shares stale={rows.loading} empty="Bu aralıkta verilmiş sipariş yok."
          rows={rows.data.map((row) => ({ id: `${row.supplierId}`, name: row.title, value: row.total }))} />
      )}
    </section>
  )
}

interface Share {
  id: string
  name: string
  value: number
}

const MOST = 8

/** Amounts as bars, largest first. What does not fit is added up in the last row, so the shares still make 100%. */
function Shares({ rows, stale, empty }: { rows: Share[]; stale: boolean; empty: string }) {
  const total = rows.reduce((sum, row) => sum + row.value, 0)
  if (total === 0) return <p className="empty">{empty}</p>
  const sorted = rows.toSorted((a, b) => b.value - a.value)
  const rest = sorted.length > MOST ? sorted.slice(MOST - 1) : []
  const shown = rest.length === 0 ? sorted
    : [...sorted.slice(0, MOST - 1), { id: 'rest', name: `Diğer ${rest.length}`, value: rest.reduce((sum, row) => sum + row.value, 0) }]
  const largest = Math.max(...shown.map((row) => row.value))
  return (
    <ol className={stale ? 'shares stale' : 'shares'}>
      {shown.map((row, i) => (
        <m.li key={row.id} layout="position">
          <span className="share-name">{row.name}</span>
          <span><b>{money(row.value)}</b> TL <span className="mute">{percent(row.value / total)}</span></span>
          <m.i initial={{ scaleX: 0 }} animate={{ scaleX: row.value / largest }} transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1], delay: i * 0.03 }} />
        </m.li>
      ))}
    </ol>
  )
}

function NearLine() {
  const stock = useLoad(() => get<StockRow[]>('/api/stock'), 'stock')
  const waiting = usePendingOrders().data?.length ?? 0
  const rows = chartRows(stock.data ?? []).slice(0, 5)
  return (
    <section className="card pad">
      <h2>Çizgiye en yakın ürünler</h2>
      <LoadStatus loads={[stock]} bars={5} />
      <ul className="near">
        {rows.map((row) => (
          <li key={row.productId} className={row.isCritical ? 'low' : ''}>
            <Link to={`/stok?urun=${row.productId}`}>{row.name}</Link>
            <span><b>{quantity(row.quantity)}</b> <span className={row.isCritical ? 'gap low-text' : 'gap mute'}>{distance(row.quantity, row.criticalStockLevel)}</span></span>
            <span className="meter" style={{ '--line-at': LINE }}>
              <m.i initial={{ scaleX: 0 }} animate={{ scaleX: barHeight(row.quantity, row.criticalStockLevel) }} transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }} />
            </span>
          </li>
        ))}
      </ul>
      {waiting > 0 && <p className="info">{waiting} satın alma siparişi onay bekliyor. <Link to="/onay">Siparişlere git</Link></p>}
    </section>
  )
}
