import { fireEvent, screen, within } from '@testing-library/react'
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

const names = () => within(screen.getByRole('table', { name: 'Bütün ürünler' })).getAllByRole('row').slice(1)
  .map((row) => within(row).getByRole('button').textContent)

test('the table starts with what is closest to its line and sorts by any column', async () => {
  fakeApi(answers)
  const { user } = open('/stok', 'Warehouse')
  const byLine = await screen.findByRole('columnheader', { name: 'Çizgiye göre' })
  expect(byLine).toHaveAttribute('aria-sort', 'ascending')
  expect(names()[0]).toBe('Uyumlu Toner 85A')
  // Neither has a line that counts: one has none, the other is off sale.
  expect(names().slice(-2)).toEqual(['Ofis Yönetimi Dergisi', 'Eski Dosya'])

  await user.click(screen.getByRole('button', { name: 'Stokta' }))
  expect(byLine).toHaveAttribute('aria-sort', 'none')
  expect(names().at(-1)).toBe('A4 Fotokopi Kağıdı')
  await user.click(screen.getByRole('button', { name: 'Stokta' }))
  expect(screen.getByRole('columnheader', { name: 'Stokta' })).toHaveAttribute('aria-sort', 'descending')
  expect(names()[0]).toBe('A4 Fotokopi Kağıdı')
})

test.each([
  ['far above the list, picking goes to it', -900, true],
  ['next to the list, the focus stays where it is', 80, false],
])('with the detail %s', async (_, top, moves) => {
  fakeApi(answers)
  const { user } = open('/stok', 'Warehouse')
  const row = await screen.findByRole('button', { name: 'A4 Fotokopi Kağıdı' })
  screen.getByRole('group', { name: 'Uyumlu Toner 85A' }).getBoundingClientRect = () => ({ top }) as DOMRect

  await user.click(row)
  const detail = screen.getByRole('group', { name: 'A4 Fotokopi Kağıdı' })
  if (moves) expect(detail).toHaveFocus()
  else expect(row).toHaveFocus()
})

test('the chart also shows real amounts and what the stock is worth', async () => {
  fakeApi(answers)
  const { user } = open('/stok', 'Warehouse')
  await user.click(await screen.findByRole('radio', { name: 'Stok miktarı' }))
  const amounts = screen.getByRole('region', { name: 'Stoğu en çok ürünler' })
  expect(within(amounts).getAllByRole('button')[0]).toHaveAccessibleName(/A4 Fotokopi Kağıdı/)
  expect(within(amounts).getByRole('button', { name: /Dergisi/ })).toBeInTheDocument()

  await user.click(screen.getByRole('radio', { name: 'Satış değeri' }))
  const worth = stock.find((row) => row.productId === 1)!.quantity * products[0]!.salesPrice
  expect(await screen.findByRole('button', { name: new RegExp(`A4 Fotokopi.*değeri ${worth.toLocaleString('tr-TR')},00 TL`) })).toBeInTheDocument()
})

test('a link can open the screen on one product', async () => {
  fakeApi(answers)
  open('/stok?urun=1', 'Warehouse')
  expect(await screen.findByRole('group', { name: 'A4 Fotokopi Kağıdı' })).toBeInTheDocument()
})

test('the stock history tells what happened at every step', async () => {
  fakeApi(answers)
  const { user } = open('/stok', 'Warehouse')
  await user.click(await screen.findByRole('radio', { name: 'Tümü' }))
  const history = await screen.findByRole('slider', { name: 'Stok geçmişi' })
  expect(history).toHaveAttribute('aria-valuetext', expect.stringMatching(/Bugün$/))
  fireEvent.change(history, { target: { value: 1 } })
  expect(history).toHaveAttribute('aria-valuetext', expect.stringMatching(/^19 Eylül 2026: .* adet, Mal kabul \+120$/))
})

test('the warehouse corrects a balance once, with a reason', async () => {
  let left = 2
  const { posts, calls } = fakeApi({
    ...answers,
    'GET /api/stock': () => stock.map((row) => (row.productId === 10 ? { ...row, quantity: left } : row)),
    'POST /api/stock/adjustments': () => { left = 0.5; return { id: 5 } },
  })
  const { user } = open('/stok', 'Warehouse')
  await user.click(await screen.findByText('Stoğu düzelt'))
  const amount = screen.getByLabelText('Miktar (adet)')
  const save = screen.getByRole('button', { name: 'Düzeltmeyi kaydet' })

  await user.type(amount, '3')
  expect(screen.getByText('Stokta yalnızca 2 adet var.')).toBeInTheDocument()
  await user.click(screen.getByRole('radio', { name: 'Stoğa ekle' }))
  expect(screen.getByText('Nedenini yaz, örneğin sayım farkı.')).toBeInTheDocument()
  await user.click(screen.getByRole('radio', { name: 'Stoktan düş' }))
  await user.clear(amount)
  await user.type(amount, '1,5')
  await user.type(screen.getByLabelText('Neden'), ' Kırık ')
  expect(screen.getByText('Kaydedince stokta 0,5 adet olur.')).toBeInTheDocument()
  await user.dblClick(save)

  expect(await screen.findByText('Uyumlu Toner 85A stoğu düzeltildi: −1,5 adet.')).toBeInTheDocument()
  expect(posts().map((post) => post.body)).toEqual([{ productId: 10, quantity: -1.5, reason: 'Kırık' }])
  expect(amount).toHaveValue('')
  expect(calls.filter((call) => call.path.startsWith('/api/stock/10/movements'))).toHaveLength(2)
  expect((await screen.findAllByText('0,5')).length).toBeGreaterThan(0)
})

test('a correction that fails keeps what was typed and loads the stock again', async () => {
  const { user } = (fakeApi({ ...answers, 'POST /api/stock/adjustments': () => problem(409, '', 'insufficient_stock') }), open('/stok', 'Admin'))
  await user.click(await screen.findByText('Stoğu düzelt'))
  await user.type(screen.getByLabelText('Miktar (adet)'), '1')
  await user.type(screen.getByLabelText('Neden'), 'Sayım')
  await user.click(screen.getByRole('button', { name: 'Düzeltmeyi kaydet' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Stokta bu kadar kalmamış')
  expect(screen.getByLabelText('Neden')).toHaveValue('Sayım')
})

test('others cannot correct the stock', async () => {
  fakeApi(answers)
  open('/stok', 'Purchasing')
  await screen.findByText('640,00 TL + %20 KDV')
  expect(screen.queryByText('Stoğu düzelt')).toBeNull()
})
