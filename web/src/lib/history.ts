import type { StockMovement } from '../api/types'

export interface StockPoint {
  time: number
  quantity: number
  /** What changed the stock at this moment; missing at the two ends of the range. */
  movement?: StockMovement
}

export const DAY = 86_400_000

/**
 * Stock after each movement, oldest first. The API knows only today's stock, so this walks back from it.
 * `movements` come newest first, as the API sends them. `from` cuts the past off; the first point is then
 * the stock at that moment.
 */
export function stockHistory(today: number, movements: StockMovement[], from: number, now = Date.now()): StockPoint[] {
  const points: StockPoint[] = [{ time: now, quantity: today }]
  let quantity = today
  for (const movement of movements) {
    const time = Date.parse(movement.createdAt)
    if (time < from) break
    points.unshift({ time, quantity, movement })
    // Quantities have three decimals; adding them as binary fractions leaves dust.
    quantity = Math.round((quantity - movement.quantity) * 1000) / 1000
  }
  const start = Number.isFinite(from) ? from : points[0]!.time - DAY
  return [{ time: start, quantity }, ...points]
}

/** Days until the stock reaches its line at the pace of the last 90 days, or nothing without a pace. */
export function daysToLine(quantity: number, critical: number, movements: StockMovement[], now = Date.now()) {
  const recent = movements.filter((m) => Date.parse(m.createdAt) >= now - 90 * DAY)
  const sold = -recent
    .filter((m) => m.type === 'Sale' || m.type === 'InvoiceCancellation')
    .reduce((sum, m) => sum + m.quantity, 0)
  if (sold <= 0 || quantity <= critical || critical <= 0) return undefined
  return Math.floor((quantity - critical) / (sold / 90))
}
