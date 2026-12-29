import { expect, test } from 'vitest'
import type { StockRow } from '../api/types'
import { barHeight, chartRows, LINE, matches } from './stock'

const row = (productId: number, quantity: number, criticalStockLevel: number): StockRow =>
  ({ productId, sku: '', name: '', quantity, criticalStockLevel, isCritical: quantity < criticalStockLevel, isActive: true })

test('a bar ends on the line exactly at the critical level', () => {
  expect(barHeight(40, 40)).toBeCloseTo(LINE)
  expect(barHeight(39, 40)).toBeLessThan(LINE)
  expect(barHeight(41, 40)).toBeGreaterThan(LINE)
  expect(barHeight(0, 40)).toBe(0)
  expect(barHeight(20, 40)).toBeCloseTo(LINE / 2)
})

test('very high stock is cut off at the top, ordinary stock is not', () => {
  expect(barHeight(70, 10)).toBeLessThan(barHeight(140, 10))
  expect(barHeight(140, 10)).toBeLessThan(1)
  expect(barHeight(5000, 10)).toBe(1)
})

test('the chart takes the 15 products closest to their line and skips those without one', () => {
  const rows = Array.from({ length: 20 }, (_, i) => row(i + 1, 100 - i, 10))
  const chart = chartRows([row(99, 1, 0), ...rows])

  expect(chart).toHaveLength(15)
  expect(chart[0]!.productId).toBe(20)
  expect(chart.map((r) => r.productId)).not.toContain(99)
})

test.each(['kağıdı', 'KAĞIDI', ' kag-a4 '])('search finds the paper with "%s"', (search) => {
  expect(matches({ sku: 'KAG-A4-500', name: 'A4 Fotokopi Kağıdı' }, search)).toBe(true)
})

test('search keeps dotted and dotless i apart', () => {
  expect(matches({ sku: '', name: 'Silgi' }, 'SİLGİ')).toBe(true)
  expect(matches({ sku: '', name: 'Silgi' }, 'sılgı')).toBe(false)
})
