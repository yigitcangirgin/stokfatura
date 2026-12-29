import { screen, waitFor } from '@testing-library/react'
import { expect, test } from 'vitest'
import { signIn } from '../api/session'
import { fakeApi, open, paged, problem, sessionOf, tonerOrder } from '../test/app'

test('approving removes the order and its count', async () => {
  let pending = [tonerOrder]
  const { posts } = fakeApi({
    'GET /api/purchase-orders': () => paged(pending),
    'POST /api/purchase-orders/6/approve': () => { pending = []; return tonerOrder },
  })
  const { user } = open('/onay', 'Approver')
  expect(await screen.findByText('69.000,00 TL')).toBeInTheDocument()
  expect(screen.getByLabelText('1 bekleyen')).toBeInTheDocument()
  expect(await screen.findByText('152')).toBeInTheDocument()
  expect(document.body).not.toHaveTextContent('50.000')

  await user.dblClick(screen.getByRole('button', { name: 'Onayla' }))

  expect(await screen.findByText('Sipariş #6 onaylandı. Satın almacı siparişi verebilir.')).toBeInTheDocument()
  expect(await screen.findByRole('heading', { name: 'Onay bekleyen sipariş yok' })).toBeInTheDocument()
  expect(screen.queryByLabelText('1 bekleyen')).toBeNull()
  expect(posts()).toHaveLength(1)
})

test('rejecting calls reject', async () => {
  const { posts } = fakeApi({
    'GET /api/purchase-orders': paged([tonerOrder]), 'POST /api/purchase-orders/6/reject': tonerOrder,
  })
  const { user } = open('/onay', 'Approver')
  await user.click(await screen.findByRole('button', { name: 'Reddet' }))
  await waitFor(() => expect(posts()[0]?.path).toBe('/api/purchase-orders/6/reject?version=AAAA%2B6%3D'))
})

test('nobody decides on their own order, not even an admin', async () => {
  fakeApi({ 'GET /api/purchase-orders': paged([tonerOrder]) })
  signIn(sessionOf(['Admin'], tonerOrder.createdByUserId))
  open('/onay')
  expect(await screen.findByText('Bu talebi sen açtın. Kendi talebini onaylayamazsın.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Onayla' })).toBeNull()
})

test('other roles can look but not decide', async () => {
  fakeApi({ 'GET /api/purchase-orders': paged([tonerOrder]) })
  open('/onay', 'Sales')
  expect(await screen.findByText('Kararı yalnızca onaylayan verebilir.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Onayla' })).toBeNull()
})

test('someone else decided first', async () => {
  let pending = [tonerOrder]
  fakeApi({
    'GET /api/purchase-orders': () => paged(pending),
    'POST /api/purchase-orders/6/approve': () => { pending = []; return problem(409, 'Only purchase orders…') },
  })
  const { user } = open('/onay', 'Approver')
  await user.click(await screen.findByRole('button', { name: 'Onayla' }))
  expect(await screen.findByText('Bu sipariş değişmiş, liste yenilendi.')).toBeInTheDocument()
  expect(await screen.findByRole('heading', { name: 'Onay bekleyen sipariş yok' })).toBeInTheDocument()
})

test('a link opens its own order', async () => {
  fakeApi({ 'GET /api/purchase-orders': paged([{ ...tonerOrder, id: 8, total: 55000 }, tonerOrder]) })
  open('/onay?siparis=6', 'Approver')
  expect(await screen.findByText(/^Sipariş #6,/)).toBeInTheDocument()
})

test('says in words what the order does to the stock', async () => {
  fakeApi({ 'GET /api/purchase-orders': paged([tonerOrder]) })
  open('/onay', 'Approver')
  expect(await screen.findByText('Bugün çizginin 3 adet altında.')).toBeInTheDocument()
  expect(screen.getByText('Mal gelince çizginin 147 adet üstünde.')).toBeInTheDocument()
})

test('a product without a line gets the numbers and no empty chart', async () => {
  const line = { productId: 14, sku: 'DRG-OFS-12', name: 'Ofis Yönetimi Dergisi', unit: 'Piece' as const, quantity: 10, unitCost: 60 }
  fakeApi({ 'GET /api/purchase-orders': paged([{ ...tonerOrder, lines: [line] }]) })
  open('/onay', 'Approver')
  expect(await screen.findByText('Bugün 40, mal gelince 50 adet. Bu ürünün stok çizgisi yok.')).toBeInTheDocument()
  expect(screen.queryByText('Mal gelince')).toBeNull()
})
