import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { vi } from 'vitest'
import { signIn } from '../api/session'
import type { Party, Product, PurchaseOrder, Role, Session, StockRow } from '../api/types'
import { routes } from '../app'

export interface Call {
  method: string
  path: string
  body: unknown
  headers: Headers
}

/** What the fake API answers: a value for 200, a Response for anything else, or an Error for no answer. */
type Answer = unknown | ((call: Call) => unknown)

export const problem = (status: number, title = '', code?: string) => Response.json({ title, code }, { status })
export const paged = <T,>(items: T[]) => ({ items, page: 1, pageSize: 100, totalCount: items.length })

/** Keys look like "GET /api/stock"; the query string is left out. */
export function fakeApi(answers: Record<string, Answer>) {
  const calls: Call[] = []
  const all: Record<string, Answer> = {
    'GET /api/purchase-orders': paged([]),
    'GET /api/stock': stock,
    'GET /api/products': paged(products),
    'GET /api/customers': paged(customers),
    'GET /api/suppliers': paged(suppliers),
    'GET /api/invoices/discount-limit': { percent: 20 },
    ...answers,
  }
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    const call: Call = {
      method: init.method ?? 'GET',
      path,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
      headers: new Headers(init.headers),
    }
    calls.push(call)
    const key = `${call.method} ${path.split('?')[0]}`
    if (!(key in all)) throw new Error(`No fake answer for ${key}`)
    const answer = all[key]
    const result: unknown = await (typeof answer === 'function' ? answer(call) : answer)
    if (result instanceof Error) throw result
    return result instanceof Response ? result : Response.json(result)
  })
  return { calls, posts: () => calls.filter((call) => call.method === 'POST') }
}

export const sessionOf = (roles: Role[], userId = 2): Session =>
  ({ accessToken: 'token', expiresAt: '', userId, fullName: 'Hakan Öztürk', roles })

export function open(path: string, ...roles: Role[]) {
  if (roles.length > 0) signIn(sessionOf(roles))
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return { user: userEvent.setup(), at: () => router.state.location.pathname, router }
}

const product = (id: number, sku: string, name: string, vatRate: number, salesPrice: number, critical: number, isActive = true): Product =>
  ({ id, sku, name, unit: 'Piece', vatRate, salesPrice, criticalStockLevel: critical, isActive, version: `v${id}` })

export const products = [
  product(1, 'KAG-A4-500', 'A4 Fotokopi Kağıdı', 20, 145, 40),
  product(3, 'KLM-TKN-MV', 'Tükenmez Kalem Mavi', 20, 12.5, 100),
  product(10, 'TNR-85A', 'Uyumlu Toner 85A', 20, 640, 5),
  product(12, 'KTP-MUH-01', 'Kitap: Uygulamalı Ön Muhasebe', 10, 210, 5),
  product(14, 'DRG-OFS-12', 'Ofis Yönetimi Dergisi', 1, 85, 0),
  product(16, 'ESK-01', 'Eski Dosya', 20, 10, 5, false),
]

const quantities: Record<number, number> = { 1: 124, 3: 118, 10: 2, 12: 18, 14: 40, 16: 9 }

export const stock: StockRow[] = products.map((p) => ({
  productId: p.id, sku: p.sku, name: p.name, quantity: quantities[p.id]!,
  criticalStockLevel: p.criticalStockLevel, isCritical: quantities[p.id]! < p.criticalStockLevel, isActive: p.isActive,
}))

export const customers: Party[] = [
  { id: 2, title: 'Spil Eğitim Kurumları A.Ş.', taxNumber: '8462153905', address: 'Manisa', email: null, isActive: true, version: 'v2' },
  { id: 9, title: 'Kapanan Firma', taxNumber: '1', address: 'Manisa', email: null, isActive: false, version: 'v9' },
]

export const suppliers: Party[] = [
  { id: 4, title: 'Marmara Toner', taxNumber: '1234567890', address: 'İzmir', email: null, isActive: true, version: 'v4' },
  { id: 5, title: 'Eski Tedarikçi', taxNumber: '2', address: 'İzmir', email: null, isActive: false, version: 'v5' },
]

export const tonerOrder: PurchaseOrder = {
  id: 6, supplierId: 4, supplierTitle: 'Marmara Toner', status: 'PendingApproval', total: 69000,
  createdByUserId: 1, createdByName: 'Ayşe Yıldız', approvedByName: null, createdAt: '2026-11-18T09:00:00+03:00', version: 'AAAA+6=',
  lines: [{ productId: 10, sku: 'TNR-85A', name: 'Uyumlu Toner 85A', unit: 'Piece', quantity: 150, unitCost: 460, receivedQuantity: 0 }],
}
