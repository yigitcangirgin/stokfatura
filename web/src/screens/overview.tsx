import * as m from 'motion/react-m'
import { useState } from 'react'
import { Link } from 'react-router'
import { get } from '../api/client'
import type { SalesGroupRow, SalesReport, StockRow, SupplierPurchaseRow } from '../api/types'
import { SalesChart, type Measure, type Shape } from '../charts'
import { Choice } from '../choice'
import { LoadStatus } from '../components'
import { plural, t, useLanguage, type Text } from '../language'
import { money, percent, quantity } from '../lib/format'
import { addDays, daysBetween, periodName, salesByPeriod, today, type Step } from '../lib/sales'
import { barHeight, chartRows, distance, LINE } from '../lib/stock'
import { useLoad } from '../lib/useLoad'
import { usePendingOrders } from '../shell'
import { Table } from '../table'

const ranges: Record<'30' | '90' | 'year', Text> = { '30': ['Son 30 gün', 'Last 30 days'], '90': ['Son 90 gün', 'Last 90 days'], year: ['Bu yıl', 'This year'] }
type Range = keyof typeof ranges

export function Overview() {
  useLanguage()
  const [range, setRange] = useState<Range>('90')
  const to = today()
  const from = range === 'year' ? `${to.slice(0, 4)}-01-01` : addDays(to, 1 - Number(range))

  return (
    <>
      <title>{t('Özet | Restockline', 'Overview | Restockline')}</title>
      <div className="heading">
        <h1>{t('Özet', 'Overview')}</h1>
        <Choice label={t('Tarih aralığı', 'Date range')} options={ranges} value={range} onChange={setRange} />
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
    <section className="card pad board" aria-label={t('Net satış', 'Net sales')}>
      <div className="board-head">
        <div>
          <h2>{t('Net satış', 'Net sales')}</h2>
          {data && (
            <>
              <p className="amount"><b className="big">{money(data.total.net)}</b> TL</p>
              <p>{t(`${data.total.invoiceCount} fatura.`, `${plural(data.total.invoiceCount, 'invoice')}.`)} {comparison(data.total.net, data.before.net, data.length)}</p>
            </>
          )}
        </div>
        <div className="options">
          <Choice label={t('Ölçü', 'Measure')} options={{ net: ['Tutar', 'Amount'], invoiceCount: ['Fatura sayısı', 'Invoice count'] }} value={measure} onChange={setMeasure} />
          <Choice label={t('Gruplama', 'Group by')} options={{ day: ['Gün', 'Day'], week: ['Hafta', 'Week'], month: ['Ay', 'Month'] }} value={step} onChange={setStep} />
          <Choice label={t('Görünüm', 'View')} options={{ bars: ['Sütun', 'Bars'], line: ['Çizgi', 'Line'], table: ['Tablo', 'Table'] }} value={view} onChange={setView} />
        </div>
      </div>
      <LoadStatus loads={[sales]} bars={7} />
      {periods && (
        <div className={sales.loading ? 'stale' : ''}>
          {view !== 'table' ? <SalesChart periods={periods} step={step} measure={measure} shape={view} /> : (
            <div className="scroll" tabIndex={0} role="region" aria-label={t('Satış tablosu', 'Sales table')}>
              <Table label={t('Döneme göre satış', 'Sales by period')} rows={periods.toReversed()} id={(period) => period.start} columns={[
                { header: t('Dönem', 'Period'), heading: true, cell: (period) => periodName(period.start, step) },
                { header: t('Fatura', 'Invoices'), right: true, cell: (period) => period.invoiceCount },
                { header: t('Net satış (TL)', 'Net sales (TL)'), right: true, cell: (period) => <b>{money(period.net)}</b> },
              ]} />
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function comparison(net: number, before: number, days: number) {
  if (before === 0) return t(`Önceki ${days} günde satış yok.`, `No sales in the ${days} days before.`)
  const change = (net - before) / before
  if (Math.abs(change) < 0.005) return t(`Önceki ${days} günle aynı.`, `Same as the ${days} days before.`)
  const size = percent(Math.round(Math.abs(change) * 100))
  return change > 0
    ? t(`Önceki ${days} güne göre ${size} fazla.`, `${size} more than the ${days} days before.`)
    : t(`Önceki ${days} güne göre ${size} az.`, `${size} less than the ${days} days before.`)
}

const groups: Record<'Product' | 'Customer' | 'Vat', Text> = { Product: ['Ürün', 'Product'], Customer: ['Müşteri', 'Customer'], Vat: ['KDV oranı', 'VAT rate'] }

const vatName = (rate: string) => t(`${percent(Number(rate))} KDV`, `${percent(Number(rate))} VAT`)

function Breakdown({ from, to }: Dates) {
  const [group, setGroup] = useState<keyof typeof groups>('Product')
  const rows = useLoad(async (): Promise<Share[]> => {
    if (group === 'Vat') {
      const { byRate } = await get<SalesReport>(`/api/reports/sales?${query({ from, to })}`)
      return byRate.map((row) => ({ id: `v${row.rate}`, name: String(row.rate), value: row.base }))
    }
    const sales = await get<SalesGroupRow[]>(`/api/reports/sales-by?group=${group}&${query({ from, to })}`)
    return sales.map((row) => ({ id: `${group}${row.key}`, name: row.label, value: row.net }))
  }, group + from + to)

  return (
    <section className="card pad">
      <div className="heading">
        <h2>{t('Satış dağılımı', 'Sales breakdown')}</h2>
        <Choice label={t('Dağılım', 'Breakdown')} options={groups} value={group} onChange={setGroup} />
      </div>
      <LoadStatus loads={[rows]} bars={8} />
      {rows.data && <Shares rows={rows.data.map((row) => (row.id.startsWith('v') ? { ...row, name: vatName(row.name) } : row))} stale={rows.loading} empty={t('Bu aralıkta satış yok.', 'No sales in this period.')} />}
    </section>
  )
}

function Purchases({ from, to }: Dates) {
  const rows = useLoad(() => get<SupplierPurchaseRow[]>(`/api/reports/purchases-by-supplier?${query({ from, to })}`), from + to)
  return (
    <section className="card pad">
      <h2>{t('Tedarikçilerden alım', 'Purchases by supplier')}</h2>
      <LoadStatus loads={[rows]} bars={3} />
      {rows.data && (
        <Shares stale={rows.loading} empty={t('Bu aralıkta verilmiş sipariş yok.', 'No orders placed in this period.')}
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
    : [...sorted.slice(0, MOST - 1), { id: 'rest', name: t(`Diğer ${rest.length}`, `${rest.length} others`), value: rest.reduce((sum, row) => sum + row.value, 0) }]
  const largest = Math.max(...shown.map((row) => row.value))
  return (
    <ol className={stale ? 'shares stale' : 'shares'}>
      {shown.map((row, i) => (
        <m.li key={row.id} layout="position">
          <span className="share-name">{row.name}</span>
          <span><b>{money(row.value)}</b> TL <span className="mute">{percent(Math.round((row.value / total) * 100))}</span></span>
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
      <h2>{t('Çizgiye en yakın ürünler', 'Products closest to the line')}</h2>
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
      {waiting > 0 && <p className="info">{t(`${waiting} satın alma siparişi onay bekliyor.`, `${plural(waiting, 'purchase order')} waiting for approval.`)} <Link to="/onay">{t('Siparişlere git', 'Go to the orders')}</Link></p>}
    </section>
  )
}
