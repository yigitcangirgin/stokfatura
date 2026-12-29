import { screen, waitFor } from '@testing-library/react'
import axe from 'axe-core'
import { expect, test } from 'vitest'
import type { Invoice, Role } from '../api/types'
import { customers, fakeApi, open, paged, problem, products, tonerOrder } from './app'

const invoice: Invoice = {
  id: 26, number: 'MRP2026000000026', customerTitle: 'Spil Eğitim Kurumları A.Ş.', issuedAt: '2026-12-29T10:00:00+03:00',
  status: 'Cancelled', cancelledAt: '2026-12-30T10:00:00+03:00', netTotal: 2900, vatTotal: 580, grandTotal: 3480,
  lines: [{
    productId: 1, description: 'A4 Fotokopi Kağıdı', unit: 'Box', quantity: 20, unitPrice: 145,
    discountPercent: 5, vatRate: 20, netAmount: 2900,
  }],
  vatBreakdown: [{ rate: 20, base: 2900, vat: 580 }],
}

const answers = {
  'GET /api/purchase-orders': paged([tonerOrder, { ...tonerOrder, id: 8 }]),
  'GET /api/purchase-orders/6': { ...tonerOrder, status: 'Ordered' },
  'GET /api/users': [{ id: 7, email: 'ayse@ornek.example', fullName: 'Ayşe Yıldız', isActive: true, roles: ['Purchasing'] }],
  'GET /api/audit': paged([
    { id: 2, entityType: 'Product', entityId: '10', action: 'Updated', changes: '{"SalesPrice":{"old":600,"new":640}}', userId: 7, timestamp: '2026-12-30T09:00:00Z' },
    { id: 1, entityType: 'Product', entityId: '10', action: 'Created', changes: '{"Sku":{"old":null,"new":"TNR-85A"}}', userId: null, timestamp: '2026-12-29T09:00:00Z' },
  ]),
  'GET /api/customers/2': customers[0],
  'GET /api/products/10': products[2],
  'GET /api/stock/10/movements': paged([
    { id: 2, type: 'Sale', quantity: -9, sourceType: 'Invoice', sourceId: 7, reason: null, createdAt: '2026-11-12T08:00:00Z' },
  ]),
  'GET /api/reports/sales': { invoiceCount: 1, net: 2900, byRate: [] },
  'GET /api/reports/sales-by': [{ key: '2026-12-01', label: 'A4 Fotokopi Kağıdı', invoiceCount: 1, net: 2900 }],
  'GET /api/reports/purchases-by-supplier': [],
  'GET /api/invoices': paged([invoice]),
  'GET /api/invoices/26': invoice,
}

/** Contrast needs real drawing, which jsdom does not do; it is checked in a browser instead. */
async function violations() {
  document.documentElement.lang = 'tr' // index.html sets it in the app
  const { violations } = await axe.run(document, { rules: { 'color-contrast': { enabled: false } } })
  return violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.html).join(' ')}`)
}

test.each<[string, string, Role[], string | RegExp]>([
  ['sign-in', '/giris', [], 'Giriş yap'],
  ['overview', '/ozet', ['Admin'], '%100'],
  ['stock', '/stok', ['Warehouse'], '640,00 TL + %20 KDV'],
  ['approvals', '/onay', ['Approver'], /Mal gelince çizginin/],
  ['invoices', '/fatura', ['Sales'], 'MRP2026000000026'],
  ['invoice', '/fatura/26', ['Sales'], 'Bu fatura iptal edildi.'],
  ['new invoice', '/fatura/yeni', ['Sales'], 'Faturaya eklemek için ürün ara.'],
  ['orders', '/siparis', ['Purchasing'], 'Marmara Toner'],
  ['order with its receipt', '/siparis/6', ['Warehouse'], 'Mal kabul'],
  ['new request', '/siparis/yeni', ['Purchasing'], 'Marmara Toner'],
  ['products', '/urun', ['Purchasing'], 'A4 Fotokopi Kağıdı'],
  ['product', '/urun/10', ['Purchasing'], 'Satıştan kaldır'],
  ['users', '/kullanici', ['Admin'], 'Ayşe Yıldız'],
  ['user', '/kullanici/7', ['Admin'], 'Hesabı kapat'],
  ['customers', '/musteri', ['Sales'], 'Spil Eğitim Kurumları A.Ş.'],
  ['customer', '/musteri/2', ['Sales'], 'Pasif yap'],
  ['change log', '/gecmis', ['Admin'], '640,00 TL'],
  ['account', '/hesap', ['Sales'], 'Şifreyi göster'],
])('axe finds nothing wrong on the %s screen', async (_, path, roles, ready) => {
  fakeApi(answers)
  open(path, ...roles)
  expect((await screen.findAllByText(ready)).length).toBeGreaterThan(0)
  expect(await violations()).toEqual([])
})

test('axe finds nothing wrong with an error message', async () => {
  fakeApi({ ...answers, 'GET /api/customers': () => problem(500) })
  open('/fatura/yeni', 'Sales')
  await screen.findByRole('alert')
  expect(await violations()).toEqual([])
})

test('axe finds nothing wrong with search results and a line that is short of stock', async () => {
  fakeApi(answers)
  const { user } = open('/fatura/yeni', 'Sales')
  await user.type(await screen.findByLabelText('Ürün ekle'), 'toner{Enter}')
  await user.keyboard('99')
  await user.type(screen.getByLabelText('Ürün ekle'), 'kağıdı')
  await waitFor(() => expect(screen.getByText(/Stok yetmiyor/)).toBeInTheDocument())
  expect(await violations()).toEqual([])
})
