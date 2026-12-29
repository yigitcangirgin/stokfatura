import type { StockMovement, StockRow } from '../api/types'
import { quantity as format } from './format'

export const movementName: Record<StockMovement['type'], string> = {
  PurchaseReceipt: 'Mal kabul',
  Sale: 'Satış',
  InvoiceCancellation: 'Fatura iptali',
  Adjustment: 'Düzeltme',
}

/** Height of the stock line as a share of the chart height. */
export const LINE = 0.27

/** Bars are cut off at this many times the critical level. */
const MAX_RATIO = 20

/**
 * Bar height as a share of the chart height; a bar at exactly the critical level ends on the line.
 * Below the line the scale is linear. Above it the scale is logarithmic, because healthy stock is often
 * ten times the critical level and would otherwise flatten everything near the line.
 */
export function barHeight(quantity: number, critical: number): number {
  const ratio = quantity / critical
  if (ratio <= 1) return ratio * LINE
  return Math.min(LINE + (1 - LINE) * (Math.log(ratio) / Math.log(MAX_RATIO)), 1)
}

/** How close the stock is to its line: below 1 is under it. Products without a line come last. */
export const closeness = (row: StockRow) =>
  row.criticalStockLevel > 0 ? row.quantity / row.criticalStockLevel : Infinity

/** "5 altında", or "5 adet altında" where the unit is known. */
export function distance(quantity: number, critical: number, unit = ''): string {
  if (quantity === critical) return 'tam çizgide'
  return [format(Math.abs(quantity - critical)), unit, quantity < critical ? 'altında' : 'üstünde'].filter(Boolean).join(' ')
}

/** The 15 products closest to (or furthest below) their line. Without a critical level there is no line. */
export const chartRows = (rows: StockRow[]) =>
  rows
    .filter((row) => row.criticalStockLevel > 0)
    .sort((a, b) => closeness(a) - closeness(b))
    .slice(0, 15)

/** Upper-casing with Turkish rules keeps i/İ and ı/I apart. */
export const matches = (item: { sku: string; name: string }, search: string) =>
  `${item.sku} ${item.name}`.toLocaleUpperCase('tr').includes(search.trim().toLocaleUpperCase('tr'))
