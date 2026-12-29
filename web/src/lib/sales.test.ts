import { expect, test } from 'vitest'
import { periodStart, salesByPeriod } from './sales'

const days = [
  { key: '2026-10-05', net: 10.1, invoiceCount: 1 },
  { key: '2026-10-11', net: 20.2, invoiceCount: 2 },
  { key: '2026-12-01', net: 5, invoiceCount: 1 },
]

test('a week starts on Monday, also across a new year', () => {
  expect(periodStart('2026-10-11', 'week')).toBe('2026-10-05')
  expect(periodStart('2027-01-01', 'week')).toBe('2026-12-28')
})

test('adds days up into weeks and keeps the empty ones', () => {
  const weeks = salesByPeriod(days, '2026-10-05', '2026-10-20', 'week')
  expect(weeks).toEqual([
    { start: '2026-10-05', net: 30.3, invoiceCount: 3 },
    { start: '2026-10-12', net: 0, invoiceCount: 0 },
    { start: '2026-10-19', net: 0, invoiceCount: 0 },
  ])
})

test('no month is skipped or repeated, whatever its length', () => {
  expect(salesByPeriod(days, '2026-01-31', '2027-02-28', 'month').map((p) => p.start.slice(2, 7))).toEqual([
    '26-01', '26-02', '26-03', '26-04', '26-05', '26-06', '26-07', '26-08', '26-09', '26-10', '26-11', '26-12', '27-01', '27-02',
  ])
})
