import { screen, waitFor, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import type { PurchaseOrder, PurchaseStatus, Role } from '../api/types'
import { fakeApi, open, paged, problem, tonerOrder } from '../test/app'

const paper = { productId: 1, sku: 'KAG-A4-500', name: 'A4 Fotokopi Kağıdı', unit: 'Piece' as const, quantity: 300, unitCost: 101, receivedQuantity: 150 }
const pen = { ...paper, productId: 3, sku: 'KLM-TKN-MV', name: 'Tükenmez Kalem Mavi', quantity: 10, unitCost: 6.4, receivedQuantity: 0 }
const order = (status: PurchaseStatus, more: Partial<PurchaseOrder> = {}): PurchaseOrder =>
  ({ ...tonerOrder, id: 9, status, createdByUserId: 2, total: 30364, lines: [paper, pen], ...more })

/** One order on a server that changes it with every action. */
function openOrder(first: PurchaseOrder, role: Role, actions: Record<string, (body: never) => unknown> = {}) {
  let now = first
  const api = fakeApi({
    'GET /api/purchase-orders/9': () => now,
    ...Object.fromEntries(Object.entries(actions).map(([action, act]) => [`POST /api/purchase-orders/9/${action}`, ({ body }: { body: unknown }) => {
      const result = act(body as never)
      if (!(result instanceof Error) && !(result instanceof Response)) now = result as PurchaseOrder
      return result
    }])),
  })
  return { ...api, ...open('/siparis/9', role), arrives: (next: PurchaseOrder) => { now = next } }
}
const button = (name: string) => screen.getByRole('button', { name })

test('the list opens with open orders, for the warehouse with those that bring goods', async () => {
  const { calls } = fakeApi({ 'GET /api/purchase-orders': paged([order('PartiallyReceived')]) })
  const { user } = open('/siparis', 'Warehouse')
  expect(await screen.findByRole('link', { name: '#9' })).toHaveAttribute('href', '/siparis/9')
  expect(screen.getByText('Kısmen geldi')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Yeni talep' })).toBeNull()
  expect(calls.map((call) => call.path)).toContain('/api/purchase-orders?status=Ordered&status=PartiallyReceived&page=1&pageSize=20')

  await user.click(screen.getByRole('radio', { name: 'Tümü' }))
  await waitFor(() => expect(calls.at(-1)!.path).toBe('/api/purchase-orders?page=1&pageSize=20'))
})

test('orders are searched by number or supplier within the chosen kind', async () => {
  const { calls } = fakeApi({ 'GET /api/purchase-orders': (call: { path: string }) => paged(call.path.includes('search') ? [] : [order('Ordered')]) })
  const { user } = open('/siparis', 'Warehouse')
  await user.type(await screen.findByLabelText('Sipariş ara'), 'toner')
  expect(await screen.findByText(/Aramana uyan sipariş yok/)).toBeInTheDocument()
  expect(calls.at(-1)!.path).toBe('/api/purchase-orders?status=Ordered&status=PartiallyReceived&search=toner&page=1&pageSize=20')
})

test('a draft with something no longer in use says what to do', async () => {
  const { user } = openOrder(order('Draft'), 'Purchasing', { submit: () => problem(409, '', 'inactive') })
  await user.click(await screen.findByRole('button', { name: 'Gönder' }))
  expect(await screen.findByText(/artık kullanımda değil/)).toBeInTheDocument()
})

test('a request is saved once as a draft and then opened', async () => {
  const { posts } = fakeApi({ 'POST /api/purchase-orders': order('Draft'), 'GET /api/purchase-orders/9': order('Draft') })
  const { user, at } = open('/siparis/yeni', 'Purchasing')
  await user.selectOptions(await screen.findByLabelText('Tedarikçi'), 'Marmara Toner')
  expect(screen.queryByRole('option', { name: 'Eski Tedarikçi' })).toBeNull()

  await user.type(screen.getByLabelText('Ürün ekle'), 'a4{Enter}')
  expect(screen.getByLabelText('A4 Fotokopi Kağıdı miktarı')).toHaveFocus()
  expect(screen.getByText('Birim fiyatı yaz.')).toBeInTheDocument()
  expect(button('Taslağı kaydet')).toBeDisabled()
  await user.keyboard('2,5{Enter}101,25{Enter}')
  expect(screen.getByLabelText('Ürün ekle')).toHaveFocus()
  expect(screen.getByText('253,13 TL')).toBeInTheDocument()

  await user.dblClick(button('Taslağı kaydet'))
  expect(await screen.findByText('Taslak kaydedildi, henüz gönderilmedi.')).toBeInTheDocument()
  expect(at()).toBe('/siparis/9')
  expect(posts()).toHaveLength(1)
  expect(posts()[0]!.body).toEqual({ supplierId: 4, lines: [{ productId: 1, quantity: 2.5, unitCost: 101.25 }] })
})

test('a request without an answer sends people to the list first', async () => {
  fakeApi({ 'POST /api/purchase-orders': new TypeError('network') })
  const { user } = open('/siparis/yeni', 'Purchasing')
  await user.selectOptions(await screen.findByLabelText('Tedarikçi'), 'Marmara Toner')
  await user.type(screen.getByLabelText('Ürün ekle'), 'a4{Enter}')
  await user.keyboard('1{Enter}5')
  await user.click(button('Taslağı kaydet'))
  expect(await screen.findByRole('alert')).toHaveTextContent('talep kaydedilmiş olabilir')
  expect(screen.getByLabelText('A4 Fotokopi Kağıdı birim fiyatı')).toHaveValue('5')
})

test('a draft opens for editing with what is in it', async () => {
  const { calls } = fakeApi({ 'GET /api/purchase-orders/9': order('Draft'), 'PUT /api/purchase-orders/9': order('Draft') })
  const { user, at } = open('/siparis/9/duzenle', 'Purchasing')
  expect(await screen.findByLabelText('Tükenmez Kalem Mavi birim fiyatı')).toHaveValue('6,4')
  await user.click(button('Tükenmez Kalem Mavi satırını sil'))
  await user.click(button('Taslağı kaydet'))
  await waitFor(() => expect(at()).toBe('/siparis/9'))
  expect(calls.find((call) => call.method === 'PUT')!.body).toEqual({ supplierId: 4, lines: [{ productId: 1, quantity: 300, unitCost: 101 }] })
})

test.each<[string, PurchaseOrder, Role, string]>([
  ['someone else’s draft', order('Draft', { createdByUserId: 1 }), 'Purchasing', 'Taslağı yalnızca açan kişi değiştirebilir.'],
  ['a sent order', order('Ordered'), 'Purchasing', 'Bu sipariş artık taslak değil, değiştirilemez.'],
  ['anything, as sales', order('Draft'), 'Sales', 'Satın alma talebini yalnızca satın almacı açabilir.'],
])('nobody can edit %s', async (_, data, role, text) => {
  fakeApi({ 'GET /api/purchase-orders/9': data })
  open('/siparis/9/duzenle', role)
  expect(await screen.findByText(text)).toBeInTheDocument()
  expect(screen.queryByLabelText('Tedarikçi')).toBeNull()
})

test('a draft is sent, approved at once, and marked as ordered', async () => {
  const { user, posts } = openOrder(order('Draft'), 'Purchasing', { submit: () => order('Approved'), order: () => order('Ordered') })
  await user.dblClick(await screen.findByRole('button', { name: 'Gönder' }))
  expect(await screen.findByText(/hemen onaylandı/)).toBeInTheDocument()
  await user.click(await screen.findByRole('button', { name: 'Sipariş verildi' }))
  expect(await screen.findByText('Mal gelince depocu kabul eder.')).toBeInTheDocument()
  expect(posts().map((post) => post.path.split('/').at(-1))).toEqual(['submit', 'order'])
})

test('a rejected order can be reopened by the person who made it only', async () => {
  const first = openOrder(order('Rejected'), 'Purchasing', { reopen: () => order('Draft') })
  await first.user.click(await screen.findByRole('button', { name: 'Taslağa çevir' }))
  expect(await screen.findByRole('link', { name: 'Düzenle' })).toHaveAttribute('href', '/siparis/9/duzenle')
})

test('another purchaser cannot reopen it', async () => {
  openOrder(order('Rejected', { createdByUserId: 1 }), 'Purchasing')
  expect(await screen.findByText(/Yalnızca talebi açan kişi/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Taslağa çevir' })).toBeNull()
})

test('cancelling asks first and Escape keeps the order', async () => {
  const { user, posts } = openOrder(order('Approved'), 'Purchasing', { cancel: () => order('Cancelled') })
  await user.click(await screen.findByRole('button', { name: 'İptal et' }))
  expect(screen.getByRole('alertdialog')).toHaveTextContent('Bu geri alınamaz.')
  expect(button('Vazgeç')).toHaveFocus()
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('alertdialog')).toBeNull()
  expect(button('İptal et')).toHaveFocus()
  expect(posts()).toHaveLength(0)

  await user.click(button('İptal et'))
  await user.click(button('Evet, iptal et'))
  expect(await screen.findByText('Sipariş iptal edildi.')).toBeInTheDocument()
  await waitFor(() => expect(screen.queryByRole('button', { name: 'İptal et' })).toBeNull())
})

test('after a partial delivery the order can be closed, not cancelled', async () => {
  const { user } = openOrder(order('PartiallyReceived'), 'Purchasing', { close: () => order('Closed') })
  await user.click(await screen.findByRole('button', { name: 'Siparişi kapat' }))
  expect(screen.queryByRole('button', { name: 'İptal et' })).toBeNull()
  await user.click(button('Evet, kapat'))
  expect(await screen.findByText('Sipariş kapatıldı.')).toBeInTheDocument()
})

test('a receipt starts with what is still expected and refuses more', async () => {
  const { user, posts } = openOrder(order('PartiallyReceived'), 'Warehouse', {
    receipts: () => order('PartiallyReceived', { lines: [{ ...paper, receivedQuantity: 250 }, pen] }),
  })
  const amount = await screen.findByLabelText('Gelen A4 Fotokopi Kağıdı miktarı')
  expect(amount).toHaveValue('150')
  await user.clear(amount)
  await user.type(amount, '151')
  expect(screen.getByText('En çok 150 adet girilebilir.')).toBeInTheDocument()
  expect(button('Mal kabulü kaydet')).toBeDisabled()

  await user.clear(amount)
  await user.type(amount, '100')
  await user.clear(screen.getByLabelText('Gelen Tükenmez Kalem Mavi miktarı'))
  await user.dblClick(button('Mal kabulü kaydet'))
  expect(await screen.findByText(/Kalan ürünler bekleniyor/)).toBeInTheDocument()
  expect(posts()).toHaveLength(1)
  expect(posts()[0]!.body).toEqual({ lines: [{ productId: 1, quantity: 100 }], version: tonerOrder.version })
  await waitFor(() => expect(screen.getByLabelText('Gelen A4 Fotokopi Kağıdı miktarı')).toHaveValue('50'))
})

test('a receipt without an answer stays locked until the current state is known', async () => {
  let fails = false
  let now = order('Ordered', { lines: [{ ...paper, receivedQuantity: 0 }] })
  fakeApi({
    'GET /api/purchase-orders/9': () => (fails ? new TypeError('network') : now),
    'POST /api/purchase-orders/9/receipts': () => {
      fails = true
      now = order('PartiallyReceived', { lines: [{ ...paper, receivedQuantity: 100 }] })
      return new TypeError('network')
    },
  })
  const { user } = open('/siparis/9', 'Warehouse')
  const amount = await screen.findByLabelText('Gelen A4 Fotokopi Kağıdı miktarı')
  await user.clear(amount)
  await user.type(amount, '100')
  await user.click(button('Mal kabulü kaydet'))
  expect(await screen.findByText(/işlem yapılmış olabilir/)).toBeInTheDocument()
  const retry = await screen.findByRole('button', { name: 'Yeniden dene' })
  expect(button('Mal kabulü kaydet')).toBeDisabled()

  fails = false
  await user.click(retry)
  await waitFor(() => expect(screen.getByLabelText('Gelen A4 Fotokopi Kağıdı miktarı')).toHaveValue('200'))
  expect(button('Mal kabulü kaydet')).toBeEnabled()
})

test('an order that changed meanwhile is shown as it is now', async () => {
  const { user, arrives } = openOrder(order('Draft'), 'Purchasing', { submit: () => problem(409) })
  const send = await screen.findByRole('button', { name: 'Gönder' })
  arrives(order('Cancelled'))
  await user.click(send)
  expect(await screen.findByRole('alert')).toHaveTextContent('Kayıt bu arada değişmiş')
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Gönder' })).toBeNull())
})

test('others see the order without anything to press', async () => {
  openOrder(order('Ordered'), 'Sales')
  await screen.findByRole('heading', { name: 'Sipariş #9' })
  expect(within(screen.getByRole('main')).queryAllByRole('button')).toEqual([])
})

test('an approver gets to the decision', async () => {
  openOrder(order('PendingApproval'), 'Approver')
  expect(await screen.findByRole('link', { name: 'Karar ekranını aç' })).toHaveAttribute('href', '/onay?siparis=9')
})

test('the suggested amount follows the language', async () => {
  const { user } = openOrder(order('Ordered', { lines: [{ ...paper, quantity: 7.5, receivedQuantity: 0 }] }), 'Warehouse')
  expect(await screen.findByLabelText('Gelen A4 Fotokopi Kağıdı miktarı')).toHaveValue('7,5')
  await user.click(screen.getByRole('button', { name: /English/ }))
  expect(await screen.findByLabelText('Arrived quantity of A4 Fotokopi Kağıdı')).toHaveValue('7.5')
  expect(screen.getByRole('button', { name: 'Record receipt' })).toBeEnabled()
})
