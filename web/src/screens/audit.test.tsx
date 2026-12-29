import { screen, waitFor, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import type { AuditEntry } from '../api/types'
import { fakeApi, open, paged } from '../test/app'

const entry = (id: number, entityType: string, entityId: string, action: AuditEntry['action'], changes: object, userId: number | null = 7): AuditEntry =>
  ({ id, entityType, entityId, action, changes: JSON.stringify(changes), userId, timestamp: '2026-12-30T21:30:00Z' })
const answers = {
  'GET /api/users': [{ id: 7, email: 'ayse@ornek.example', fullName: 'Ayşe Yıldız', isActive: true, roles: ['Purchasing'] }],
}
const row = async (name: string) => within((await screen.findByText(name)).closest('tr')!)

test('says who changed what, in the words of the screens', async () => {
  fakeApi({
    ...answers,
    'GET /api/audit': paged([
      entry(6, 'User', '7', 'Updated', { Password: 'changed' }),
      entry(5, 'User', '8', 'Updated', { Roles: { old: ['Sales'], new: ['Sales', 'Warehouse'] } }, 99),
      entry(4, 'PurchaseOrder', '6', 'Updated', { Status: { old: 'PendingApproval', new: 'Approved' } }),
      entry(3, 'PurchaseOrderLine', '9', 'Updated', { ReceivedQuantity: { old: 0, new: 12.5 }, PurchaseOrderId: 6 }),
      entry(2, 'Product', '10', 'Updated', { SalesPrice: { old: 600, new: 640 }, Colour: { old: 'red', new: 'blue' } }),
      entry(1, 'Supplier', '4', 'Created', { Id: { old: null, new: 4 }, Title: { old: null, new: 'Marmara Toner' }, Email: { old: null, new: null } }, null),
    ]),
  })
  open('/gecmis', 'Admin')

  const product = await row('Ürün #10')
  expect(screen.getByRole('link', { name: 'Ürün #10' })).toHaveAttribute('href', '/urun/10')
  expect(product.getByText('Ayşe Yıldız')).toBeInTheDocument()
  expect(product.getByText('640,00 TL').closest('li')).toHaveTextContent('Satış fiyatı: 600,00 TL')
  expect(product.getByText('blue').closest('li')).toHaveTextContent('Colour: red')
  // 21:30 UTC is already the next day in Turkey.
  expect(product.getByText('31 Ara 2026 00:30')).toBeInTheDocument()
  expect((await row('Kullanıcı #7')).getByText('Şifre değişti')).toBeInTheDocument()
  expect((await row('Kullanıcı #8')).getByText('Satışçı, Depocu')).toBeInTheDocument()
  expect((await row('Kullanıcı #8')).getByText('#99')).toBeInTheDocument()
  expect((await row('Sipariş #6')).getByText('Onaylandı')).toBeInTheDocument()
  expect((await row('Sipariş satırı #9')).getByText('12,5')).toBeInTheDocument()
  const created = await row('Tedarikçi #4')
  expect(created.getByText('Sistem')).toBeInTheDocument()
  expect(created.getByText('1 bilgi')).toBeInTheDocument()
})

test('asks the API for one kind of record and starts again at its first page', async () => {
  const { calls } = fakeApi({ ...answers, 'GET /api/audit': { ...paged([entry(1, 'Product', '10', 'Updated', {})]), totalCount: 45 } })
  const { user } = open('/gecmis', 'Admin')
  await user.click(await screen.findByRole('button', { name: 'Sonraki' }))
  await waitFor(() => expect(calls.at(-1)!.path).toContain('page=2'))
  await user.selectOptions(screen.getByLabelText('Hangi kayıtlar'), 'Fatura')
  await waitFor(() => expect(calls.at(-1)!.path).toBe('/api/audit?entityType=Invoice&page=1&pageSize=20'))
})

test('only an administrator sees the change log', async () => {
  const { calls } = fakeApi({})
  open('/gecmis', 'Sales')
  expect(await screen.findByText('İşlem geçmişini yalnızca yönetici görebilir.')).toBeInTheDocument()
  expect(calls.filter((call) => call.path.includes('audit'))).toEqual([])
})
