import { expect, test } from 'vitest'
import type { StockMovement } from '../api/types'
import { DAY, daysToLine, stockHistory } from './history'

const now = Date.parse('2026-12-29T12:00:00Z')
const move = (daysAgo: number, quantity: number, type: StockMovement['type'] = 'Sale'): StockMovement => ({
  id: daysAgo, type, quantity, sourceType: null, sourceId: null, reason: null,
  createdAt: new Date(now - daysAgo * DAY).toISOString(),
})
const movements = [move(10, -0.2), move(20, -5), move(40, 30, 'PurchaseReceipt')]

test('walks back from the stock of today', () => {
  expect(stockHistory(24.8, movements, -Infinity, now).map((p) => p.quantity)).toEqual([0, 30, 25, 24.8, 24.8])
})

test('a shorter range starts with the stock of that moment', () => {
  const points = stockHistory(24.8, movements, now - 30 * DAY, now)
  expect(points[0]).toEqual({ time: now - 30 * DAY, quantity: 30 })
  expect(points.map((p) => p.quantity)).toEqual([30, 25, 24.8, 24.8])
})

test('a product that never moved is a flat line', () => {
  expect(stockHistory(7, [], now - 30 * DAY, now).map((p) => p.quantity)).toEqual([7, 7])
})

test('the days to the line follow the pace of the last 90 days', () => {
  expect(daysToLine(100, 10, [move(5, -45)], now)).toBe(180)
  expect(daysToLine(100, 10, [move(100, -45)], now)).toBeUndefined()
  expect(daysToLine(8, 10, [move(5, -45)], now)).toBeUndefined()
  expect(daysToLine(100, 10, [move(4, 45, 'InvoiceCancellation'), move(5, -45)], now)).toBeUndefined()
})
