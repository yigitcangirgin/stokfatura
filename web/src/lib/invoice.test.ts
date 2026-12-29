import { expect, test } from 'vitest'
import { setLanguage } from '../language'
import { lineAmounts, parseDecimal, totals } from './invoice'

// The same cases as VatCalculatorTests in the API.
test.each([
  [3, 45.5, 10, 20, 12285, 2457],
  [1, 0.125, 0, 10, 13, 1],
  [2, 10, 100, 20, 0, 0],
  [1, 99.99, 0, 1, 9999, 100],
  [0.5, 3.33, 0, 20, 167, 33],
])('%s × %s − %s%% at %s%% VAT', (quantity, price, discount, rate, net, vat) => {
  expect(lineAmounts(quantity, price, discount, rate)).toEqual({ net, vat })
})

test('totals break down by rate', () => {
  const sum = totals([
    { vatRate: 20, amounts: lineAmounts(20, 145, 0, 20) },
    { vatRate: 20, amounts: lineAmounts(40, 12.5, 5, 20) },
    { vatRate: 10, amounts: lineAmounts(10, 210, 0, 10) },
  ])
  expect(sum).toEqual({
    net: 547500, vat: 88500, grand: 636000,
    rates: [{ rate: 10, net: 210000, vat: 21000 }, { rate: 20, net: 337500, vat: 67500 }],
  })
})

test.each([['1,5', 1.5], ['12', 12], [' 0,125 ', 0.125]])('reads "%s"', (text, value) => {
  expect(parseDecimal(text, 3)).toBe(value)
})

test.each(['1.5', '1.500', '', '-1', '1e3', '1,', '0,1234', 'on'])('refuses "%s"', (text) => {
  expect(parseDecimal(text, 3)).toBeNull()
})

test('reads a decimal dot in English and refuses the comma', () => {
  setLanguage('en')
  expect(parseDecimal('1.5', 3)).toBe(1.5)
  expect(parseDecimal('12', 3)).toBe(12)
  for (const text of ['1,5', '1,500', '1.', '.5', '1.2.3', '0.1234']) expect(parseDecimal(text, 3)).toBeNull()
})
