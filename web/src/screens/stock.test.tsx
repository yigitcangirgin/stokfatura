import { screen, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { fakeApi, open, paged, problem, products, stock, tonerOrder } from '../test/app'

const answers = {
  'GET /api/purchase-orders': paged([tonerOrder]),
  'GET /api/products/10': products[2],
  'GET /api/products/1': products[0],
  'GET /api/stock/1/movements': paged([]),
  'GET /api/stock/10/movements': paged([
    { id: 4, type: 'Adjustment', quantity: -1, sourceType: null, sourceId: null, reason: 'Sayım farkı', createdAt: '2026-11-13T09:00:00Z' },
    { id: 3, type: 'InvoiceCancellation', quantity: 3, sourceType: 'Invoice', sourceId: 7, reason: null, createdAt: '2026-11-12T09:00:00Z' },
    { id: 2, type: 'Sale', quantity: -9, sourceType: 'Invoice', sourceId: 7, reason: null, createdAt: '2026-11-12T08:00:00Z' },
    // 22:30 UTC is already the next day in Turkey.
    { id: 1, type: 'PurchaseReceipt', quantity: 120, sourceType: 'PurchaseOrder', sourceId: 4, reason: null, createdAt: '2026-09-18T22:30:00Z' },
  ]),
}

test('opens on the product furthest below its line', async () => {
  fakeApi(answers)
  open('/stok', 'Warehouse')

  expect(await screen.findByRole('heading', { name: '1 ürün stok çizgisinin altında' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Uyumlu Toner 85A' })).toBeInTheDocument()
  expect(await screen.findByText('640,00 TL + %20 KDV')).toBeInTheDocument()
  expect(await screen.findByRole('link', { name: 'Siparişi aç' })).toHaveAttribute('href', '/onay?siparis=6')
  for (const text of ['Mal kabul', 'Satış', 'Fatura iptali', 'Düzeltme', '+120', '19 Eylül 2026', 'Sipariş #4', 'Sayım farkı']) {
    expect(await screen.findByText(text)).toBeInTheDocument()
  }
})

test('a product without a line is only in the table', async () => {
  fakeApi(answers)
  open('/stok', 'Warehouse')
  const chart = await screen.findByRole('region', { name: 'Çizgisine en yakın ürünler' })

  expect(within(chart).queryByRole('button', { name: /Dergisi/ })).toBeNull()
  const row = screen.getByRole('button', { name: 'Ofis Yönetimi Dergisi' }).closest('tr')!
  expect(row).toHaveTextContent('çizgi yok')
})

test('search and the filter apply to the chart and the table', async () => {
  fakeApi(answers)
  const { user } = open('/stok', 'Warehouse')
  await user.type(await screen.findByLabelText('Ürün ara'), 'KAĞIDI')
  expect(screen.getAllByRole('button', { name: /Kağıdı/ })).toHaveLength(2)
  expect(screen.queryByRole('button', { name: /Toner/ })).toBeNull()

  await user.click(screen.getByLabelText('Yalnızca çizginin altındakiler'))
  expect(screen.getByText('Bu aramaya uyan ürün yok.')).toBeInTheDocument()

  await user.clear(screen.getByLabelText('Ürün ara'))
  expect(screen.getAllByRole('button', { name: /Toner/ })).toHaveLength(2)
  expect(screen.queryByRole('button', { name: /Kağıdı/ })).toBeNull()
})

test('says so when nothing is below the line', async () => {
  fakeApi({ ...answers, 'GET /api/stock': [stock[0]] })
  open('/stok', 'Warehouse')
  expect(await screen.findByRole('heading', { name: 'Bütün ürünler çizginin üstünde' })).toBeInTheDocument()
})

test('a failed load can be tried again', async () => {
  let failing = true
  fakeApi({ ...answers, 'GET /api/stock': () => (failing ? problem(500) : stock) })
  const { user } = open('/stok', 'Warehouse')
  const retry = await screen.findByRole('button', { name: 'Yeniden dene' })
  failing = false
  await user.click(retry)
  expect(await screen.findByRole('heading', { name: '1 ürün stok çizgisinin altında' })).toBeInTheDocument()
})
