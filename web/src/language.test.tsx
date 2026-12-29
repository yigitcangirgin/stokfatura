import { screen, waitFor } from '@testing-library/react'
import { expect, test } from 'vitest'
import type { Role } from './api/types'
import { distance } from './lib/stock'
import { date, money, percent, quantity, rounded } from './lib/format'
import { setLanguage } from './language'
import { customers, fakeApi, open, paged, products, stock, suppliers, tonerOrder } from './test/app'

const invoice = {
  id: 1, number: 'STF2026000000001', customerId: 2, customerTitle: 'Spil Eğitim Kurumları A.Ş.', status: 'Cancelled',
  issuedAt: '2026-11-18T09:00:00+03:00', cancelledAt: '2026-11-19T09:00:00+03:00', netTotal: 290, grandTotal: 348,
  lines: [{ productId: 1, description: 'A4 Fotokopi Kağıdı', quantity: 2, unit: 'Piece', unitPrice: 145, discountPercent: 5, vatRate: 20, netAmount: 290 }],
  vatBreakdown: [{ rate: 20, base: 290, vat: 58 }],
}
const now = new Date().toISOString()
const movement = { id: 1, type: 'Sale', quantity: -3, sourceType: 'Invoice', sourceId: 1, reason: null, createdAt: now }
const answers = {
  'GET /api/purchase-orders': paged([tonerOrder, { ...tonerOrder, id: 7 }]),
  'GET /api/purchase-orders/8': { ...tonerOrder, id: 8, status: 'Draft', createdByUserId: 2 },
  'GET /api/purchase-orders/9': { ...tonerOrder, id: 9, status: 'PartiallyReceived', approvedByName: 'Hakan Öztürk' },
  'GET /api/invoices': paged([invoice]),
  'GET /api/invoices/1': invoice,
  'GET /api/products/10': products[2],
  'GET /api/customers/2': customers[0],
  'GET /api/suppliers/5': suppliers[1],
  'GET /api/users': [
    { id: 2, email: 'hakan@ornek.example', fullName: 'Hakan Öztürk', isActive: true, roles: ['Admin'] },
    { id: 7, email: 'ayse@ornek.example', fullName: 'Ayşe Yıldız', isActive: false, roles: ['Purchasing', 'Sales'] },
  ],
  'GET /api/audit': paged([
    { id: 2, entityType: 'Product', entityId: '10', action: 'Updated', changes: '{"IsActive":{"old":true,"new":false}}', userId: null, timestamp: now },
    { id: 1, entityType: 'User', entityId: '7', action: 'Created', changes: '{"FullName":{"old":null,"new":"Ayşe Yıldız"}}', userId: 2, timestamp: now },
  ]),
  'GET /api/stock/10/movements': paged([movement]),
  'GET /api/reports/sales': { net: 290, vat: 58, invoiceCount: 1, byRate: [{ rate: 20, base: 290, vat: 58 }] },
  'GET /api/reports/sales-by': ({ path }: { path: string }) =>
    [{ key: path.includes('Day') ? now.slice(0, 10) : '1', label: 'A4 Fotokopi Kağıdı', net: 290, invoiceCount: 1 }],
  'GET /api/reports/purchases-by-supplier': [{ supplierId: 1, title: 'Marmara Toner', total: 69000 }],
}
const data = JSON.stringify([answers, products, stock, customers, suppliers])

/** Everything people can see or hear on the page, apart from numbers. */
function texts() {
  const found = new Set<string>([document.title.replace(' | Restockline', '')])
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    // The chart library measures its labels in a hidden element outside the app.
    if (walker.currentNode.parentElement!.closest('#__react_svg_text_measurement_id')) continue
    found.add(walker.currentNode.textContent!.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, ''))
  }
  for (const element of document.querySelectorAll('*')) {
    for (const name of ['aria-label', 'aria-valuetext', 'placeholder', 'title', 'data-label']) {
      found.add(element.getAttribute(name) ?? '')
    }
  }
  return [...found].filter((text) => /\p{L}{2}/u.test(text))
}

/** The same in both languages, or a name that is never translated. */
const same = ['Restockline', 'TL', 'kg', 'Net', 'Ayşe Yıldız', 'Hakan Öztürk', 'Emre Çelik', 'Selin Aydın', 'Deniz Arslan']

test.each<[path: string, role: Role | undefined, ready: string]>([
  ['/giris', undefined, 'Giriş yap'],
  ['/ozet', 'Admin', 'Marmara Toner'],
  ['/stok?urun=10', 'Approver', 'Stok geçmişi'],
  ['/stok?urun=10', 'Warehouse', 'Stoğu düzelt'],
  ['/gecmis', 'Admin', 'Sistem'],
  ['/gecmis', 'Sales', 'İşlem geçmişini yalnızca yönetici görebilir.'],
  ['/onay', 'Approver', 'Turuncu çizgi: 5 adet.'],
  ['/onay', 'Sales', 'Turuncu çizgi: 5 adet.'],
  ['/fatura', 'Sales', invoice.number],
  ['/fatura/1', 'Sales', 'Genel toplam'],
  ['/fatura/yeni', 'Sales', 'Genel toplam'],
  ['/fatura/yeni', 'Warehouse', 'Faturalara dön'],
  ['/siparis', 'Purchasing', '#7'],
  ['/siparis/yeni', 'Purchasing', 'Toplam, KDV hariç'],
  ['/siparis/yeni', 'Sales', 'Satın alma talebini yalnızca satın almacı açabilir.'],
  ['/siparis/8/duzenle', 'Purchasing', 'Toplam, KDV hariç'],
  ['/siparis/8', 'Purchasing', 'Düzenle'],
  ['/siparis/9', 'Admin', 'Mal kabul'],
  ['/urun', 'Purchasing', 'Yeni ürün'],
  ['/urun/10', 'Purchasing', 'Satıştan kaldır'],
  ['/urun/yeni', 'Sales', 'Ürünleri yalnızca satın almacı ve yönetici değiştirebilir.'],
  ['/musteri', 'Sales', 'Yeni müşteri'],
  ['/musteri', 'Purchasing', 'Müşterileri yalnızca satışçı ve yönetici görebilir.'],
  ['/musteri/yeni', 'Sales', 'Unvanı yaz.'],
  ['/musteri/2', 'Sales', 'Pasif yap'],
  ['/tedarikci', 'Purchasing', 'Yeni tedarikçi'],
  ['/tedarikci', 'Sales', 'Tedarikçileri yalnızca satın almacı ve yönetici görebilir.'],
  ['/tedarikci/5', 'Purchasing', 'Yeniden aktif yap'],
  ['/kullanici', 'Admin', 'Yeni kullanıcı'],
  ['/kullanici', 'Sales', 'Kullanıcıları yalnızca yönetici görebilir.'],
  ['/kullanici/yeni', 'Admin', 'İlk şifre'],
  ['/kullanici/7', 'Admin', 'Hesabı aç'],
  ['/kullanici/2', 'Admin', 'Bu senin hesabın.'],
  ['/hesap', 'Admin', 'Şifre değiştir'],
  ['/yok', 'Sales', 'Bu sayfa yok'],
])('every text on %s follows the language (%s)', async (path, role, ready) => {
  fakeApi(answers)
  const { user } = open(path, ...(role ? [role] : []))
  await screen.findAllByText(ready)
  await waitFor(() => expect(document.querySelector('.skeleton, .chart:empty')).toBeNull())
  const turkish = texts()

  await user.click(screen.getByRole('button', { name: 'Switch to English (EN)' }))
  expect(document.documentElement.lang).toBe('en')
  expect(localStorage.getItem('restockline.language')).toBe('en')
  const english = new Set(texts())
  expect(turkish.filter((text) => english.has(text) && !data.includes(text) && !same.includes(text))).toEqual([])

  await user.click(screen.getByRole('button', { name: 'Türkçeye geç (TR)' }))
  expect(texts()).toEqual(turkish)
})

test('an invoice that is being written survives the change', async () => {
  fakeApi(answers)
  const { user } = open('/fatura/yeni', 'Sales')
  await user.selectOptions(await screen.findByLabelText('Müşteri'), '2')
  await user.type(screen.getByLabelText('Ürün ekle'), 'a4{Enter}')
  await user.click(screen.getByRole('button', { name: 'Switch to English (EN)' }))

  expect(screen.getByLabelText('Customer')).toHaveValue('2')
  const amount = screen.getByLabelText('Quantity of A4 Fotokopi Kağıdı')
  await user.clear(amount)
  await user.type(amount, '1,5')
  expect(screen.getByText('Enter a quantity above 0. Use a dot for decimals.')).toBeInTheDocument()
  await user.clear(amount)
  await user.type(amount, '1.5')
  expect(screen.getByText('Leaves 122.5 in stock')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Issue invoice' })).toBeEnabled()
})

test('a message on the screen changes too', async () => {
  fakeApi({ ...answers, 'POST /api/purchase-orders/6/approve': tonerOrder })
  const { user } = open('/onay', 'Approver')
  await user.click(await screen.findByRole('button', { name: 'Onayla' }))
  await screen.findByText('Sipariş #6 onaylandı. Satın almacı siparişi verebilir.')
  await user.click(screen.getByRole('button', { name: 'Switch to English (EN)' }))
  expect(screen.getByText('Order #6 approved. The purchaser can now place it.')).toBeInTheDocument()
})

test('numbers and dates are written the way of the language', () => {
  const all = () => [money(50862.06), quantity(-1458.5), percent(20), rounded(12500), date('2026-11-18T09:00:00+03:00'), distance(20, 25, 'x')]
  expect(all()).toEqual(['50.862,06', '−1.458,5', '%20', '12,5 bin', '18 Kasım 2026', '5 x altında'])
  setLanguage('en')
  expect(all()).toEqual(['50,862.06', '−1,458.5', '20%', '12.5k', '18 Nov 2026', '5 x below'])
})
