import type { StockMovement, StockRow } from '../api/types'
import { t, type Text } from '../language'
import { quantity as format } from './format'

const movements: Record<StockMovement['type'], Text> = {
  PurchaseReceipt: ['Mal kabul', 'Goods receipt'],
  Sale: ['Satış', 'Sale'],
  InvoiceCancellation: ['Fatura iptali', 'Invoice cancellation'],
  Adjustment: ['Düzeltme', 'Adjustment'],
}
export const movementName = (type: StockMovement['type']) => t(...movements[type])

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

/** Nobody restocks a product that is off sale, so its line no longer counts. */
export const hasLine = (row: StockRow) => row.isActive && row.criticalStockLevel > 0

/** How close the stock is to its line: below 1 is under it. Products without a line come last. */
export const closeness = (row: StockRow) =>
  hasLine(row) ? row.quantity / row.criticalStockLevel : Infinity

/** "5 altında", or "5 adet altında" where the unit is known. */
export function distance(quantity: number, critical: number, unit = ''): string {
  if (quantity === critical) return t('tam çizgide', 'on the line')
  return [format(Math.abs(quantity - critical)), unit, quantity < critical ? t('altında', 'below') : t('üstünde', 'above')].filter(Boolean).join(' ')
}

/** The 15 products closest to (or furthest below) their line. Without a critical level there is no line. */
export const chartRows = (rows: StockRow[]) =>
  rows
    .filter(hasLine)
    .sort((a, b) => closeness(a) - closeness(b))
    .slice(0, 15)

/** Upper-casing with Turkish rules keeps i/İ and ı/I apart. */
export const contains = (text: string, search: string) =>
  text.toLocaleUpperCase('tr').includes(search.trim().toLocaleUpperCase('tr'))

export const matches = (item: { sku: string; name: string }, search: string) => contains(`${item.sku} ${item.name}`, search)
