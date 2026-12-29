import { AxisBottom, AxisLeft } from '@visx/axis'
import { curveLinear, curveStepAfter } from '@visx/curve'
import { useParentSize } from '@visx/responsive'
import { scaleBand, scaleLinear, scaleTime } from '@visx/scale'
import { area, line } from '@visx/shape'
import { useReducedMotion } from 'motion/react'
import * as m from 'motion/react-m'
import { useId, useState, type ReactNode } from 'react'
import { plural, t } from './language'
import { date, money, quantity, rounded, shortDate } from './lib/format'
import type { StockPoint } from './lib/history'
import { dayOf, periodName, type Period, type Step } from './lib/sales'
import { movementName } from './lib/stock'

const EASE = [0.2, 0.8, 0.2, 1] as const
const MARGIN = { top: 14, right: 8, bottom: 28, left: 58 }

interface Frame {
  width: number
  height: number
  active: number | undefined
}

/**
 * What every chart here has in common: it fills its parent, the pointer picks the nearest point, and a range
 * input does the same for keyboards and reads the value out to screen readers.
 */
function Plot({ label, height, count, nearest, x, describe, tip, children }: {
  label: string
  height: number
  count: number
  /** The index of the point nearest to this distance from the left. */
  nearest: (x: number, width: number) => number
  x: (index: number, width: number) => number
  describe: (index: number) => string
  tip: (index: number) => ReactNode
  children: (frame: Frame) => ReactNode
}) {
  const { parentRef, width } = useParentSize({ initialSize: { width: 640 }, debounceTime: 50 })
  const [picked, setPicked] = useState<number>()
  // Another range may have fewer points than the one that was picked in.
  const active = picked === undefined || picked >= count ? undefined : picked
  const left = active === undefined ? 0 : x(active, width)

  return (
    <div className="chart" ref={parentRef} style={{ height }}
      onPointerMove={(e) => setPicked(nearest(e.clientX - e.currentTarget.getBoundingClientRect().left, width))}
      onPointerDown={(e) => setPicked(nearest(e.clientX - e.currentTarget.getBoundingClientRect().left, width))}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setPicked(undefined)}>
      <input type="range" aria-label={label} min={0} max={count - 1} value={active ?? count - 1}
        aria-valuetext={describe(active ?? count - 1)}
        onFocus={() => setPicked((old) => old ?? count - 1)} onBlur={() => setPicked(undefined)}
        onChange={(e) => setPicked(Number(e.target.value))} />
      <svg width={width} height={height} aria-hidden="true">{children({ width, height, active })}</svg>
      {active !== undefined && (
        <div className="tip" aria-hidden="true" style={{ left, translate: left < width / 2 ? '14px 0' : 'calc(-100% - 14px) 0' }}>{tip(active)}</div>
      )}
    </div>
  )
}

const tick = (textAnchor: 'middle' | 'end') => () => ({ className: 'tick', textAnchor, fill: undefined, fontSize: undefined, fontFamily: undefined })

const invoices = (count: number) => t(`${count} fatura`, plural(count, 'invoice'))

export type Measure = 'net' | 'invoiceCount'
export type Shape = 'bars' | 'line'

export function SalesChart({ periods, step, measure, shape }: {
  periods: Period[]
  step: Step
  measure: Measure
  shape: Shape
}) {
  const still = useReducedMotion()
  const show = (value: number) => (measure === 'net' ? `${money(value)} TL` : invoices(value))
  const xOf = (width: number) => scaleBand({
    domain: periods.map((period) => period.start), range: [MARGIN.left, width - MARGIN.right], paddingInner: 0.28, paddingOuter: 0.1,
  })
  const middle = (index: number, width: number) => {
    const x = xOf(width)
    return x(periods[index]!.start)! + x.bandwidth() / 2
  }

  return (
    <Plot label={t('Satış grafiği', 'Sales chart')} height={270} count={periods.length} x={middle}
      nearest={(px, width) => {
        const x = xOf(width)
        const index = Math.floor((px - x(periods[0]!.start)! + (x.step() - x.bandwidth()) / 2) / x.step())
        return Math.min(Math.max(index, 0), periods.length - 1)
      }}
      describe={(i) => `${periodName(periods[i]!.start, step)}: ${show(periods[i]![measure])}`}
      tip={(i) => (
        <>
          <b>{show(periods[i]![measure])}</b>
          <span>{periodName(periods[i]!.start, step)}</span>
          <span>{measure === 'net' ? invoices(periods[i]!.invoiceCount) : `${money(periods[i]!.net)} TL`}</span>
        </>
      )}>
      {({ width, height, active }) => {
        const x = xOf(width)
        const floor = height - MARGIN.bottom
        const highest = Math.max(...periods.map((period) => period[measure]))
        const y = scaleLinear({ domain: [0, highest || 1], range: [floor, MARGIN.top], nice: 4 })
        const every = Math.ceil(periods.length / Math.max(Math.floor((width - MARGIN.left) / 74), 1))
        const at = (period: Period) => x(period.start)! + x.bandwidth() / 2
        const path = { x: at, y: (period: Period) => y(period[measure]), curve: curveLinear }
        return (
          <>
            <g className="grid">
              {y.ticks(4).map((value) => <line key={value} x1={MARGIN.left} x2={width - MARGIN.right} y1={y(value)} y2={y(value)} />)}
            </g>
            <AxisLeft left={MARGIN.left} scale={y} hideAxisLine hideTicks
              tickValues={y.ticks(4).filter(Number.isInteger)} tickFormat={(value) => rounded(Number(value))} tickLabelProps={tick('end')} />
            <AxisBottom top={floor} scale={x} hideAxisLine hideTicks tickLabelProps={tick('middle')}
              tickValues={periods.filter((_, i) => i % every === 0).map((period) => period.start)}
              tickFormat={(start) => shortDate(start, step === 'month')} />
            {shape === 'bars' ? periods.map((period, i) => (
              <m.rect key={period.start} className={i === active ? 'sale active' : 'sale'} x={x(period.start)} rx={Math.min(3, x.bandwidth() / 2)}
                width={x.bandwidth()}
                initial={still ? false : { attrY: floor, height: 0 }}
                animate={{ attrY: y(period[measure]), height: floor - y(period[measure]) }}
                transition={still ? { duration: 0 } : { duration: 0.5, ease: EASE, delay: Math.min(i * 0.018, 0.35) }} />
            )) : (
              <>
                {active !== undefined && <line className="cursor" x1={at(periods[active]!)} x2={at(periods[active]!)} y1={MARGIN.top} y2={floor} />}
                <m.path key={`a${step}${periods.length}`} className="sale-area" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5, delay: still ? 0 : 0.35 }}
                  d={area<Period>({ ...path, y: undefined, y0: floor, y1: path.y })(periods) ?? ''} />
                <m.path key={`l${step}${periods.length}${measure}`} className="sale-line" d={line<Period>(path)(periods) ?? ''}
                  initial={still ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: still ? 0 : 0.8, ease: EASE }} />
                {active !== undefined && <circle className="sale-dot" cx={at(periods[active]!)} cy={path.y(periods[active]!)} r={5} />}
              </>
            )}
          </>
        )
      }}
    </Plot>
  )
}

/** The stock of one product over time against its line. Below the line the curve takes the colour of the line. */
export function HistoryChart({ points, critical, unit }: { points: StockPoint[]; critical: number; unit: string }) {
  const still = useReducedMotion()
  const clip = useId()
  const xOf = (width: number) => scaleTime({ domain: [points[0]!.time, points.at(-1)!.time], range: [44, width - 6] })
  const what = ({ movement }: StockPoint, index: number) =>
    movement ? `${movementName(movement.type)} ${movement.quantity > 0 ? '+' : ''}${quantity(movement.quantity)}` : index === 0 ? t('Dönem başı', 'Start of the period') : t('Bugün', 'Today')
  const day = (point: StockPoint) => date(new Date(point.time).toISOString())

  return (
    <Plot label={t('Stok geçmişi', 'Stock history')} height={190} count={points.length} x={(i, width) => xOf(width)(points[i]!.time)}
      nearest={(px, width) => {
        const x = xOf(width)
        return points.reduce((best, point, i) => (Math.abs(x(point.time) - px) < Math.abs(x(points[best]!.time) - px) ? i : best), 0)
      }}
      describe={(i) => `${day(points[i]!)}: ${quantity(points[i]!.quantity)} ${unit}, ${what(points[i]!, i)}`}
      tip={(i) => <><b>{quantity(points[i]!.quantity)} {unit}</b><span>{what(points[i]!, i)}</span><span>{day(points[i]!)}</span></>}>
      {({ width, height, active }) => {
        const x = xOf(width)
        const floor = height - 26
        const y = scaleLinear({ domain: [0, Math.max(critical * 1.3, ...points.map((p) => p.quantity)) || 1], range: [floor, 12], nice: 3 })
        const path = { x: (p: StockPoint) => x(p.time), curve: curveStepAfter }
        const curve = line<StockPoint>({ ...path, y: (p) => y(p.quantity) })(points) ?? ''
        const surface = area<StockPoint>({ ...path, y0: floor, y1: (p) => y(p.quantity) })(points) ?? ''
        const reveal = { initial: still ? false as const : { width: 0 }, animate: { width }, transition: { duration: still ? 0 : 0.9, ease: EASE } }
        return (
          <>
            <clipPath id={`${clip}a`}><m.rect x={0} y={0} height={critical > 0 ? y(critical) : height} {...reveal} /></clipPath>
            <clipPath id={`${clip}b`}><m.rect x={0} y={y(critical)} height={height} {...reveal} /></clipPath>
            <g className="grid">{y.ticks(3).map((value) => <line key={value} x1={44} x2={width} y1={y(value)} y2={y(value)} />)}</g>
            <AxisLeft left={44} scale={y} hideAxisLine hideTicks numTicks={3} tickFormat={(value) => rounded(Number(value))} tickLabelProps={tick('end')} />
            <AxisBottom top={floor} scale={x} hideAxisLine hideTicks numTicks={Math.max(Math.floor(width / 110), 2)}
              tickFormat={(value) => shortDate(dayOf(Number(value)))} tickLabelProps={tick('middle')} />
            <g clipPath={`url(#${clip}a)`}><path className="stock-area" d={surface} /><path className="stock-line" d={curve} /></g>
            {critical > 0 && (
              <>
                <g className="under" clipPath={`url(#${clip}b)`}><path className="stock-area" d={surface} /><path className="stock-line" d={curve} /></g>
                <line className="limit" x1={44} x2={width} y1={y(critical)} y2={y(critical)} />
              </>
            )}
            {active !== undefined && (
              <>
                <line className="cursor" x1={x(points[active]!.time)} x2={x(points[active]!.time)} y1={12} y2={floor} />
                <circle className="stock-dot" cx={x(points[active]!.time)} cy={y(points[active]!.quantity)} r={5} />
              </>
            )}
          </>
        )
      }}
    </Plot>
  )
}
