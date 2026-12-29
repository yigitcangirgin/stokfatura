import { screen, waitFor, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { getSession } from '../api/session'
import type { Product, User } from '../api/types'
import { fakeApi, open, problem, products, sessionOf, stock } from '../test/app'

const nothing = () => new Response(null, { status: 204 })
const paper = products[0]!
const ayse: User = { id: 7, email: 'ayse@ornek.example', fullName: 'Ayşe Yıldız', isActive: true, roles: ['Purchasing'] }
/** The one who is signed in, see `sessionOf`. */
const me: User = { id: 2, email: 'hakan@ornek.example', fullName: 'Hakan Öztürk', isActive: true, roles: ['Admin'] }
const button = (name: string) => screen.getByRole('button', { name })

test('the product list hides inactive products until asked', async () => {
  fakeApi({})
  const { user } = open('/urun', 'Purchasing')
  expect(await screen.findByRole('link', { name: paper.name })).toHaveAttribute('href', '/urun/1')
  expect(screen.queryByText('Eski Dosya')).toBeNull()
  await user.click(screen.getByRole('radio', { name: 'Pasif' }))
  expect(screen.getByText('Eski Dosya')).toBeInTheDocument()
  expect(screen.queryByText(paper.name)).toBeNull()
})

test('a new product is saved once with its numbers read the Turkish way', async () => {
  const { posts } = fakeApi({ 'POST /api/products': { ...paper, id: 20, name: 'Zarf' } })
  const { user, at } = open('/urun/yeni', 'Purchasing')
  await user.type(await screen.findByLabelText('Ürün adı'), 'Zarf')
  await user.type(screen.getByLabelText('Kod'), 'ZRF-1')
  expect(screen.getByText('Satış fiyatını yaz.')).toBeInTheDocument()
  await user.type(screen.getByLabelText(/Satış fiyatı/), '1.500')
  expect(button('Kaydet')).toBeDisabled()
  await user.clear(screen.getByLabelText(/Satış fiyatı/))
  await user.type(screen.getByLabelText(/Satış fiyatı/), '12,50')
  await user.selectOptions(screen.getByLabelText('Birim'), 'kutu')
  await user.selectOptions(screen.getByLabelText('KDV oranı'), '%10')
  await user.dblClick(button('Kaydet'))
  expect(await screen.findByText('Zarf eklendi.')).toBeInTheDocument()
  expect(at()).toBe('/urun')
  expect(posts().map((post) => post.body)).toEqual([{ sku: 'ZRF-1', name: 'Zarf', unit: 'Box', vatRate: 10, salesPrice: 12.5, criticalStockLevel: 0 }])
})

test('a code that is taken keeps what was typed', async () => {
  fakeApi({ 'GET /api/products/1': paper, 'PUT /api/products/1': () => problem(409) })
  const { user } = open('/urun/1', 'Purchasing')
  await user.clear(await screen.findByLabelText('Kod'))
  await user.type(screen.getByLabelText('Kod'), 'TNR-85A')
  await user.click(button('Kaydet'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Bu kod başka bir üründe kullanılıyor.')
  expect(screen.getByLabelText('Kod')).toHaveValue('TNR-85A')
})

test('a product changed by someone else in the meantime is not written over', async () => {
  const { calls } = fakeApi({ 'GET /api/products/1': paper, 'PUT /api/products/1': () => problem(409, '', 'stale_version') })
  const { user } = open('/urun/1', 'Purchasing')
  await user.type(await screen.findByLabelText('Ürün adı'), ' 80 g')
  await user.click(button('Kaydet'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Sen açtıktan sonra bu kaydı başkası değiştirmiş.')
  expect(calls.find((call) => call.method === 'PUT')!.body).toMatchObject({ version: paper.version })
})

test('a product goes off sale and back', async () => {
  let now: Product = paper
  const { posts } = fakeApi({
    'GET /api/products/1': () => now,
    'POST /api/products/1/deactivate': () => { now = { ...paper, isActive: false }; return nothing() },
    'POST /api/products/1/activate': () => { now = paper; return nothing() },
  })
  const { user } = open('/urun/1', 'Purchasing')
  await user.click(await screen.findByRole('button', { name: 'Satıştan kaldır' }))
  expect(await screen.findByText('Ürün satıştan kaldırıldı.')).toBeInTheDocument()
  await user.click(await screen.findByRole('button', { name: 'Yeniden satışa aç' }))
  expect(await screen.findByRole('button', { name: 'Satıştan kaldır' })).toBeEnabled()
  expect(posts()).toHaveLength(2)
})

test('others can look at products but not change them', async () => {
  fakeApi({})
  open('/urun', 'Sales')
  await screen.findByText(paper.name)
  expect(within(screen.getByRole('main')).queryByRole('link', { name: 'Yeni ürün' })).toBeNull()
  expect(screen.queryByRole('link', { name: paper.name })).toBeNull()
})

test('the way to the products is on the stock screen, for those who edit them', async () => {
  fakeApi({ 'GET /api/products/10': products[2], 'GET /api/stock/10/movements': { items: [], page: 1, pageSize: 100, totalCount: 0 } })
  open('/stok', 'Purchasing')
  expect(await screen.findByRole('link', { name: 'Ürünleri yönet' })).toHaveAttribute('href', '/urun')
})

test.each(['/urun/1', '/urun/yeni', '/kullanici', '/kullanici/7', '/kullanici/yeni'])('%s has no form for sales and asks the API nothing', async (path) => {
  const { calls } = fakeApi({})
  open(path, 'Sales')
  expect(await screen.findByText(/yalnızca/)).toBeInTheDocument()
  expect(screen.queryByRole('textbox')).toBeNull()
  expect(calls.filter((call) => /users|products/.test(call.path))).toEqual([])
})

test('a new user needs an email, a password and a role', async () => {
  const { posts } = fakeApi({ 'GET /api/users': [me, ayse], 'POST /api/users': { ...ayse, id: 8 } })
  const { user } = open('/kullanici/yeni', 'Admin')
  await user.type(await screen.findByLabelText('Ad soyad'), 'Can Er')
  expect(screen.getByText('Geçerli bir e-posta yaz.')).toBeInTheDocument()
  await user.type(screen.getByLabelText('E-posta'), 'can@ornek.example')
  await user.type(screen.getByLabelText('İlk şifre'), 'kisa')
  expect(screen.getByText('Şifre en az 8 karakter olmalı.')).toBeInTheDocument()
  await user.type(screen.getByLabelText('İlk şifre'), '-degil')
  expect(screen.getByText('En az bir rol seç.')).toBeInTheDocument()
  await user.click(screen.getByRole('checkbox', { name: /Depocu/ }))
  await user.click(screen.getByRole('checkbox', { name: /Satışçı/ }))
  await user.dblClick(button('Kullanıcıyı ekle'))
  expect(await screen.findByText(/Can Er eklendi/)).toBeInTheDocument()
  expect(posts().map((post) => post.body)).toEqual([{ fullName: 'Can Er', email: 'can@ornek.example', password: 'kisa-degil', roles: ['Warehouse', 'Sales'] }])
})

test('roles, password and status of another account can be changed', async () => {
  let now = ayse
  const { calls } = fakeApi({
    'GET /api/users': () => [me, now],
    'PUT /api/users/7': ayse,
    'POST /api/users/7/password': nothing,
    'POST /api/users/7/deactivate': () => { now = { ...ayse, isActive: false }; return nothing() },
  })
  const { user, at } = open('/kullanici/7', 'Admin')
  await user.type(await screen.findByLabelText('Yeni şifre'), 'yeni-sifre-1')
  await user.click(button('Şifreyi yenile'))
  expect(await screen.findByText(/Yeni şifre kaydedildi/)).toBeInTheDocument()
  expect(screen.getByLabelText('Yeni şifre')).toHaveValue('')

  await user.click(await screen.findByRole('button', { name: 'Hesabı kapat' }))
  expect(await screen.findByRole('button', { name: 'Hesabı aç' })).toBeInTheDocument()

  await user.click(screen.getByRole('checkbox', { name: /Onaylayan/ }))
  await user.click(button('Kaydet'))
  await waitFor(() => expect(at()).toBe('/kullanici'))
  expect(calls.find((call) => call.method === 'PUT')!.body).toEqual({ fullName: 'Ayşe Yıldız', roles: ['Purchasing', 'Approver'] })
  expect(calls.find((call) => call.path.endsWith('/password'))!.body).toEqual({ password: 'yeni-sifre-1' })
})

test('administrators cannot lock themselves out, and a new name shows at once', async () => {
  fakeApi({ 'GET /api/users': [me, ayse], 'PUT /api/users/2': me })
  const { user } = open('/kullanici/2', 'Admin')
  expect(await screen.findByRole('checkbox', { name: /Yönetici/ })).toBeDisabled()
  expect(screen.queryByRole('button', { name: 'Hesabı kapat' })).toBeNull()
  await user.type(screen.getByLabelText('Ad soyad'), ' Kaya')
  await user.click(button('Kaydet'))
  await waitFor(() => expect(getSession()!.fullName).toBe('Hakan Öztürk Kaya'))
})

test('changing the password keeps the user signed in with the new token', async () => {
  const { calls } = fakeApi({ 'POST /api/auth/password': { ...sessionOf(['Sales']), accessToken: 'new-token' } })
  const { user } = open('/hesap', 'Sales')
  await user.type(await screen.findByLabelText('Şu anki şifre'), 'eski-sifre')
  await user.type(screen.getByLabelText('Yeni şifre'), 'kisa')
  expect(button('Şifreyi değiştir')).toBeDisabled()
  await user.type(screen.getByLabelText('Yeni şifre'), '-degil')
  await user.click(screen.getByRole('checkbox', { name: 'Şifreyi göster' }))
  expect(screen.getByLabelText('Yeni şifre')).toHaveAttribute('type', 'text')
  await user.click(button('Şifreyi değiştir'))
  expect(await screen.findByText('Şifren değişti.')).toBeInTheDocument()
  expect(getSession()!.accessToken).toBe('new-token')
  expect(screen.getByLabelText('Şu anki şifre')).toHaveValue('')
  expect(calls.find((call) => call.path === '/api/auth/password')!.body).toEqual({ currentPassword: 'eski-sifre', newPassword: 'kisa-degil' })
  expect(screen.queryByRole('link', { name: 'Kullanıcılar' })).toBeNull()
})

test.each([
  [() => problem(422), 'Şu anki şifren hatalı.'],
  [() => new TypeError('network'), 'şifren değişmiş olabilir'],
])('a password change that fails says what is true', async (answer, text) => {
  fakeApi({ 'POST /api/auth/password': answer })
  const { user } = open('/hesap', 'Sales')
  await user.type(await screen.findByLabelText('Şu anki şifre'), 'yanlis')
  await user.type(screen.getByLabelText('Yeni şifre'), 'yeni-sifre')
  await user.click(button('Şifreyi değiştir'))
  expect(await screen.findByRole('alert')).toHaveTextContent(text)
  expect(getSession()!.accessToken).toBe('token')
})

test('a product off sale leaves the stock chart, and the list too once it is sold out', async () => {
  const [first, second] = stock
  fakeApi({
    'GET /api/stock': [{ ...first!, isActive: false, quantity: 3 }, { ...second!, isActive: false, quantity: 0 }, stock[2]!],
    'GET /api/products/10': products[2],
    'GET /api/stock/10/movements': { items: [], page: 1, pageSize: 100, totalCount: 0 },
  })
  open('/stok', 'Warehouse')
  expect(await screen.findByRole('button', { name: /^Uyumlu Toner 85A:/ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /^A4 Fotokopi Kağıdı:/ })).toBeNull()
  expect(screen.getByText('satışta değil')).toBeInTheDocument()
  expect(screen.queryByText(second!.name)).toBeNull()
})
