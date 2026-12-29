import { screen, waitFor } from '@testing-library/react'
import { expect, test } from 'vitest'
import type { Invoice } from '../api/types'
import { fakeApi, open, paged, problem, stock } from '../test/app'

const invoice: Invoice = {
  id: 26, number: 'MRP2026000000026', customerTitle: 'Spil Eğitim Kurumları A.Ş.', issuedAt: '2026-12-29T10:00:00+03:00',
  status: 'Issued', netTotal: 2900, vatTotal: 580, grandTotal: 3480,
  lines: [{
    productId: 1, description: 'A4 Fotokopi Kağıdı', unit: 'Box', quantity: 20, unitPrice: 145,
    discountPercent: 0, vatRate: 20, netAmount: 2900,
  }],
  vatBreakdown: [{ rate: 20, base: 2900, vat: 580 }],
}

async function openForm(create: unknown, more: Record<string, unknown> = {}) {
  const api = fakeApi({
    'POST /api/invoices': create, 'GET /api/invoices/26': invoice, 'GET /api/invoices': paged([invoice]), ...more,
  })
  const app = open('/fatura/yeni', 'Sales')
  await app.user.selectOptions(await screen.findByLabelText('Müşteri'), 'Spil Eğitim Kurumları A.Ş.')
  const add = async (search: string) => {
    await app.user.type(screen.getByLabelText('Ürün ekle'), search)
    await app.user.click(screen.getAllByRole('listitem')[0]!.querySelector('button')!)
  }
  const type = async (label: string, text: string) => {
    await app.user.clear(screen.getByLabelText(label))
    await app.user.type(screen.getByLabelText(label), text)
  }
  await add('KAG-A4')
  return { ...app, ...api, add, type }
}

const issue = () => screen.getByRole('button', { name: 'Faturayı kes' })
const keys = (posts: { headers: Headers }[]) => posts.map((post) => post.headers.get('Idempotency-Key'))

test('issues once on a double click and opens the invoice', async () => {
  const { user, posts, type, at } = await openForm(invoice)
  await type('A4 Fotokopi Kağıdı miktarı', '20')
  expect(screen.getByText('Kesince stokta 104 kalır')).toBeInTheDocument()
  expect(screen.getByText('3.480,00 TL')).toBeInTheDocument()

  await user.dblClick(issue())

  expect(await screen.findByRole('heading', { name: 'MRP2026000000026' })).toBeInTheDocument()
  expect(screen.getByText('Fatura kesildi, stok düşüldü.')).toBeInTheDocument()
  expect(at()).toBe('/fatura/26')
  expect(posts()).toHaveLength(1)
  expect(posts()[0]!.body).toEqual({ customerId: 2, lines: [{ productId: 1, quantity: 20, discountPercent: 0 }] })
})

test('adding a product again raises its quantity', async () => {
  const { add } = await openForm(invoice)
  await add('KAG-A4')
  expect(screen.getByLabelText('A4 Fotokopi Kağıdı miktarı')).toHaveValue('2')
})

test('inactive customers and products cannot be chosen', async () => {
  const { user } = await openForm(invoice)
  expect(screen.queryByRole('option', { name: 'Kapanan Firma' })).toBeNull()
  await user.type(screen.getByLabelText('Ürün ekle'), 'Eski')
  expect(screen.getByText('Satışta böyle bir ürün yok.')).toBeInTheDocument()
})

test.each([
  ['125', /Stok yetmiyor: 124/], ['1.5', /virgül kullan/], ['0', /0’dan büyük/],
])('quantity "%s" cannot be issued', async (text, hint) => {
  const { type } = await openForm(invoice)
  await type('A4 Fotokopi Kağıdı miktarı', text)
  expect(screen.getByText(hint)).toBeInTheDocument()
  expect(issue()).toBeDisabled()
})

test.each<[string, () => unknown]>([
  ['no answer', () => new TypeError('network')],
  ['a server error', () => problem(500)],
  ['still being processed', () => problem(409, 'A request with this Idempotency-Key is still being processed.', 'request_in_progress')],
])('after %s the form locks and repeats the same request', async (_, failure) => {
  let tries = 0
  const { user, posts } = await openForm(() => (++tries === 1 ? failure() : invoice))
  await user.click(issue())
  const retry = await screen.findByRole('button', { name: 'Tekrar dene' })
  expect(screen.getByLabelText('A4 Fotokopi Kağıdı miktarı')).toBeDisabled()

  await user.click(retry)

  expect(await screen.findByRole('heading', { name: 'MRP2026000000026' })).toBeInTheDocument()
  const [first, second] = posts()
  expect(second!.body).toEqual(first!.body)
  expect(keys([second!])).toEqual(keys([first!]))
})

test('leaving with an unknown result asks first', async () => {
  const { user, at } = await openForm(() => new TypeError('network'))
  await user.click(issue())
  await screen.findByRole('button', { name: 'Tekrar dene' })
  await user.click(screen.getByRole('link', { name: 'Stok' }))
  expect(await screen.findByRole('alertdialog')).toHaveTextContent('Fatura kesilmiş olabilir')
  expect(at()).toBe('/fatura/yeni')
  await user.click(screen.getByRole('button', { name: 'Yine de çık' }))
  await waitFor(() => expect(at()).toBe('/stok'))
})

test('a session that ends while issuing goes to sign-in', async () => {
  const { user, at } = await openForm(() => problem(401))
  await user.click(issue())
  expect(await screen.findByText('Oturumun doldu, yeniden giriş yap.')).toBeInTheDocument()
  expect(at()).toBe('/giris')
})

test('leaving after a successful invoice does not ask', async () => {
  const { user, at } = await openForm(invoice)
  await user.click(issue())
  await screen.findByRole('heading', { name: 'MRP2026000000026' })
  await user.click(screen.getByRole('link', { name: 'Stok' }))
  await waitFor(() => expect(at()).toBe('/stok'))
  expect(screen.queryByRole('alertdialog')).toBeNull()
})

test('a refusal for stock refreshes the numbers and the next try is a new request', async () => {
  let left = 124
  let tries = 0
  const { user, posts, type } = await openForm(
    () => {
      if (++tries > 1) return invoice
      left = 3
      return problem(409, 'Insufficient stock for KAG-A4-500: requested 20, available 3.', 'insufficient_stock')
    },
    { 'GET /api/stock': () => [{ ...stock[0]!, quantity: left }] },
  )
  await type('A4 Fotokopi Kağıdı miktarı', '20')
  await user.click(issue())
  expect(await screen.findByRole('alert')).toHaveTextContent('Stok yetmedi, fatura kesilmedi.')
  expect(await screen.findByText(/Stok yetmiyor: 3/)).toBeInTheDocument()

  await type('A4 Fotokopi Kağıdı miktarı', '3')
  await user.click(issue())
  await screen.findByRole('heading', { name: 'MRP2026000000026' })
  const [first, second] = keys(posts())
  expect(second).not.toBe(first)
})

test('only sales can issue', async () => {
  fakeApi({ 'GET /api/invoices': paged([invoice]) })
  const app = open('/fatura/yeni', 'Approver')
  expect(await screen.findByText(/yalnızca satışçı kesebilir/)).toBeInTheDocument()
  await app.user.click(screen.getByRole('link', { name: 'Faturalara dön' }))
  expect(await screen.findByRole('link', { name: 'MRP2026000000026' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Yeni fatura' })).toBeNull()
})

test('the list searches by number or customer and turns pages', async () => {
  const { calls } = fakeApi({ 'GET /api/invoices': { ...paged([invoice]), totalCount: 25 } })
  const { user } = open('/fatura', 'Sales')
  await user.click(await screen.findByRole('button', { name: 'Sonraki' }))
  expect(await screen.findByText('2 / 2')).toBeInTheDocument()
  await user.type(screen.getByLabelText('Fatura ara'), '26')
  await waitFor(() => expect(calls.at(-1)!.path).toBe('/api/invoices?search=26&page=1&pageSize=20'))
})

test('the PDF and the XML are fetched with the token', async () => {
  const { calls } = fakeApi({
    'GET /api/invoices/26': invoice, 'GET /api/invoices/26/pdf': () => new Response('%PDF'), 'GET /api/invoices/26/ubl': () => new Response('<Invoice/>'),
  })
  URL.createObjectURL = () => 'blob:pdf'
  URL.revokeObjectURL = () => {}
  const { user } = open('/fatura/26', 'Sales')
  await user.click(await screen.findByRole('button', { name: 'PDF indir' }))
  await waitFor(() => expect(calls.at(-1)!.path).toBe('/api/invoices/26/pdf'))
  expect(calls.at(-1)!.headers.get('Authorization')).toBe('Bearer token')
  await user.click(await screen.findByRole('button', { name: 'XML indir' }))
  await waitFor(() => expect(calls.at(-1)!.path).toBe('/api/invoices/26/ubl'))
})

test('the files with the tax number are only offered to those who may download them', async () => {
  fakeApi({ 'GET /api/invoices/26': invoice })
  open('/fatura/26', 'Warehouse')
  expect(await screen.findByRole('heading', { name: 'MRP2026000000026' })).toBeInTheDocument()
  expect(await screen.findByText('Genel toplam')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /indir/ })).toBeNull()
})

test('a missing invoice says so', async () => {
  fakeApi({ 'GET /api/invoices/99': () => problem(404) })
  open('/fatura/99', 'Sales')
  expect(await screen.findByRole('alert')).toHaveTextContent('Aradığın kayıt bulunamadı.')
})

test('a whole line can be entered from the keyboard', async () => {
  const { user } = await openForm(invoice)
  const search = screen.getByLabelText('Ürün ekle')
  expect(screen.getByLabelText('A4 Fotokopi Kağıdı miktarı')).toHaveFocus()

  await user.keyboard('20{Enter}')
  expect(screen.getByLabelText('A4 Fotokopi Kağıdı miktarı')).toHaveValue('20')
  expect(search).toHaveFocus()

  await user.keyboard('k{ArrowDown}{ArrowDown}')
  expect(screen.getByRole('button', { name: /Tükenmez Kalem/ })).toHaveFocus()
  await user.keyboard('{ArrowUp}{ArrowUp}')
  expect(search).toHaveFocus()
  await user.keyboard('{Escape}')
  expect(search).toHaveValue('')
  expect(screen.queryByRole('button', { name: /Tükenmez Kalem/ })).toBeNull()

  await user.keyboard('kitap{Enter}3')
  expect(screen.getByLabelText('Kitap: Uygulamalı Ön Muhasebe miktarı')).toHaveValue('3')
})

test('a chosen customer shows who will be invoiced', async () => {
  await openForm(invoice)
  expect(screen.getByText('Vergi no 8462153905, Manisa')).toBeInTheDocument()
})

test('a cancelled invoice says so on top', async () => {
  fakeApi({ 'GET /api/invoices/26': { ...invoice, status: 'Cancelled', cancelledAt: '2026-12-30T10:00:00+03:00' } })
  open('/fatura/26', 'Sales')
  expect(await screen.findByText('Bu fatura iptal edildi.')).toBeInTheDocument()
  expect(screen.getByText(/İptal tarihi: 30 Aralık 2026/)).toBeInTheDocument()
})

test('cancelling an invoice asks first, then shows that the stock is back', async () => {
  let now: Invoice = invoice
  const { posts } = fakeApi({
    'GET /api/invoices/26': () => now,
    'POST /api/invoices/26/cancel': () => (now = { ...invoice, status: 'Cancelled', cancelledAt: '2026-12-30T10:00:00+03:00' }),
  })
  const { user } = open('/fatura/26', 'Sales')
  await user.click(await screen.findByRole('button', { name: 'Faturayı iptal et' }))
  expect(screen.getByRole('alertdialog')).toHaveTextContent('Numara yeniden kullanılmaz. Bu geri alınamaz.')
  await user.click(screen.getByRole('button', { name: 'Vazgeç' }))
  expect(posts()).toHaveLength(0)

  await user.click(screen.getByRole('button', { name: 'Faturayı iptal et' }))
  await user.click(screen.getByRole('button', { name: 'Evet, iptal et' }))
  expect(await screen.findByText('Fatura iptal edildi, ürünler stoğa geri eklendi.')).toBeInTheDocument()
  expect(await screen.findByText('Bu fatura iptal edildi.')).toBeInTheDocument()
  expect(posts()).toHaveLength(1)
  expect(screen.queryByRole('button', { name: 'Faturayı iptal et' })).toBeNull()
})

test('only sales can cancel an invoice', async () => {
  fakeApi({ 'GET /api/invoices/26': invoice })
  open('/fatura/26', 'Approver')
  await screen.findByText('Genel toplam')
  expect(screen.queryByRole('button', { name: 'Faturayı iptal et' })).toBeNull()
})

test.each([[20, '20,01'], [100, '100,5']])('a discount over %i percent is refused before it is sent', async (percent, over) => {
  fakeApi({ 'GET /api/invoices/discount-limit': { percent } })
  const { user } = open('/fatura/yeni', 'Sales')
  await user.selectOptions(await screen.findByLabelText('Müşteri'), '2')
  await user.type(screen.getByLabelText('Ürün ekle'), 'a4{Enter}')
  const discount = screen.getByLabelText('A4 Fotokopi Kağıdı indirimi')
  await user.clear(discount)
  await user.type(discount, over)
  expect(screen.getByText(`İndirimi 0 ile ${percent} arasında yaz. Ondalık için virgül kullan.`)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Faturayı kes' })).toBeDisabled()
  await user.clear(discount)
  await user.type(discount, String(percent))
  expect(screen.getByRole('button', { name: 'Faturayı kes' })).toBeEnabled()
})

test('a limit that was lowered meanwhile is loaded again', async () => {
  let percent = 20
  fakeApi({
    'GET /api/invoices/discount-limit': () => ({ percent }),
    'POST /api/invoices': () => { percent = 10; return problem(409, '', 'discount_limit') },
  })
  const { user } = open('/fatura/yeni', 'Sales')
  await user.selectOptions(await screen.findByLabelText('Müşteri'), '2')
  await user.type(screen.getByLabelText('Ürün ekle'), 'a4{Enter}')
  await user.clear(screen.getByLabelText('A4 Fotokopi Kağıdı indirimi'))
  await user.type(screen.getByLabelText('A4 Fotokopi Kağıdı indirimi'), '15')
  await user.click(screen.getByRole('button', { name: 'Faturayı kes' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('İndirim sınırı aşıldı, fatura kesilmedi.')
  expect(await screen.findByText(/İndirimi 0 ile 10 arasında yaz/)).toBeInTheDocument()
})
