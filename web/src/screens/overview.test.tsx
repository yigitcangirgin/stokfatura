import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { fakeApi, open, paged, tonerOrder, type Call } from '../test/app'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-29T22:30:00Z') }) // already 30 December in Turkey
  return () => vi.useRealTimers()
})

const group = (call: Call) => new URLSearchParams(call.path.split('?')[1])
const answers = {
  'GET /api/purchase-orders': paged([tonerOrder]),
  'GET /api/reports/sales': (call: Call) => (group(call).get('to') === '2026-12-30'
    ? { invoiceCount: 3, net: 1500, byRate: [{ rate: 20, base: 1000, vat: 200 }, { rate: 10, base: 500, vat: 50 }] }
    : { invoiceCount: 1, net: 1000, byRate: [] }),
  'GET /api/reports/sales-by': (call: Call) => ({
    Day: [{ key: '2026-12-21', label: '2026-12-21', invoiceCount: 2, net: 900 }, { key: '2026-12-30', label: '2026-12-30', invoiceCount: 1, net: 600 }],
    Product: Array.from({ length: 10 }, (_, i) => ({ key: `${i}`, label: `Ürün ${i}`, invoiceCount: 1, net: 150 })),
    Customer: [{ key: '1', label: 'Spil Eğitim Kurumları A.Ş.', invoiceCount: 3, net: 1500 }],
  })[group(call).get('group')!],
  'GET /api/reports/purchases-by-supplier': [],
}

test('shows the sales of the range against the days before it', async () => {
  const { calls } = fakeApi(answers)
  open('/ozet', 'Admin')
  expect(await screen.findByText('3 fatura. Önceki 90 güne göre %50 fazla.')).toBeInTheDocument()
  expect(calls.map((call) => call.path)).toEqual(expect.arrayContaining([
    '/api/reports/sales?from=2026-10-02&to=2026-12-30', '/api/reports/sales?from=2026-07-04&to=2026-10-01']))
  expect(await screen.findByText('Bu aralıkta verilmiş sipariş yok.')).toBeInTheDocument()
  expect(screen.getByText(/1 satın alma siparişi onay bekliyor/)).toBeInTheDocument()
})

test('the chart can be read with the keyboard, by week, by day and by number of invoices', async () => {
  fakeApi(answers)
  const { user } = open('/ozet', 'Admin')
  const chart = await screen.findByRole('slider', { name: 'Satış grafiği' })
  expect(chart).toHaveAttribute('aria-valuetext', '28 Ara haftası: 600,00 TL')
  fireEvent.change(chart, { target: { value: Number(chart.getAttribute('max')) - 1 } })
  expect(chart).toHaveAttribute('aria-valuetext', '21 Ara haftası: 900,00 TL')

  await user.click(screen.getByRole('radio', { name: 'Gün' }))
  await user.click(screen.getByRole('radio', { name: 'Fatura sayısı' }))
  fireEvent.change(chart, { target: { value: 89 } })
  expect(chart).toHaveAttribute('aria-valuetext', '30 Ara: 1 fatura')
})

test('the same numbers are there as a table', async () => {
  fakeApi(answers)
  const { user } = open('/ozet', 'Admin')
  await user.click(await screen.findByRole('radio', { name: 'Ay' }))
  await user.click(screen.getByRole('radio', { name: 'Tablo' }))
  const rows = within(await screen.findByRole('table', { name: 'Döneme göre satış' })).getAllByRole('row').slice(1)
  expect(rows.map((row) => row.textContent)).toEqual(['Ara 202631.500,00', 'Kas 202600,00', 'Eki 202600,00'])
})

test('the split adds up small products and changes to customers and VAT rates', async () => {
  fakeApi(answers)
  const { user } = open('/ozet', 'Admin')
  expect(await screen.findByText('Diğer 3')).toBeInTheDocument()
  await user.click(screen.getByRole('radio', { name: 'Müşteri' }))
  expect(await screen.findByText('Spil Eğitim Kurumları A.Ş.')).toBeInTheDocument()
  await user.click(screen.getByRole('radio', { name: 'KDV oranı' }))
  expect(await screen.findByText('%10 KDV')).toBeInTheDocument()
  expect(screen.getByText('%67')).toBeInTheDocument()
})

test('another range asks for other dates', async () => {
  const { calls } = fakeApi(answers)
  const { user } = open('/ozet', 'Admin')
  await user.click(await screen.findByRole('radio', { name: 'Bu yıl' }))
  await waitFor(() => expect(calls.some((call) => call.path === '/api/reports/sales?from=2026-01-01&to=2026-12-30')).toBe(true))
})
