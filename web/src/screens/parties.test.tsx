import { screen, waitFor } from '@testing-library/react'
import { expect, test } from 'vitest'
import type { Party } from '../api/types'
import { customers, fakeApi, open, problem, suppliers } from '../test/app'

const nothing = () => new Response(null, { status: 204 })
const button = (name: string) => screen.getByRole('button', { name })
const spil: Party = { ...customers[0]!, taxNumber: '1234567890' }

test('the customer list hides inactive ones until asked and finds them by name or tax number', async () => {
  fakeApi({})
  const { user } = open('/musteri', 'Sales')
  expect(await screen.findByRole('link', { name: spil.title })).toHaveAttribute('href', '/musteri/2')
  expect(screen.queryByText('Kapanan Firma')).toBeNull()
  await user.click(screen.getByRole('radio', { name: 'Tümü' }))
  expect(screen.getByText('Kapanan Firma')).toBeInTheDocument()
  await user.type(screen.getByRole('searchbox'), 'eğitim')
  expect(screen.queryByText('Kapanan Firma')).toBeNull()
  await user.clear(screen.getByRole('searchbox'))
  await user.type(screen.getByRole('searchbox'), '84621')
  expect(screen.getByText(spil.title)).toBeInTheDocument()
  await user.type(screen.getByRole('searchbox'), '000')
  expect(screen.getByText('Burada kayıt yok.')).toBeInTheDocument()
})

test('a new customer needs a real tax number and is saved once', async () => {
  const { posts } = fakeApi({ 'POST /api/customers': { ...spil, id: 20, title: 'Can Er' } })
  const { user, at } = open('/musteri/yeni', 'Sales')
  await user.type(await screen.findByLabelText('Unvan ya da ad soyad'), ' Can Er ')
  const number = screen.getByLabelText('Vergi ya da TC kimlik no')
  await user.type(number, '123456789')
  expect(screen.getByText(/10 haneli vergi numarasını/)).toBeInTheDocument()
  expect(number).toHaveAttribute('aria-invalid', 'false')
  await user.type(number, '1')
  expect(screen.getByText('Bu numara geçerli değil, rakamları kontrol et.')).toBeInTheDocument()
  expect(number).toHaveAttribute('aria-invalid', 'true')
  await user.clear(number)
  await user.click(number)
  await user.paste('100 000 001 46')
  await user.type(screen.getByLabelText('Adres'), 'Manisa')
  await user.type(screen.getByLabelText(/E-posta/), 'can')
  expect(button('Kaydet')).toBeDisabled()
  await user.clear(screen.getByLabelText(/E-posta/))
  await user.dblClick(button('Kaydet'))
  expect(await screen.findByText('Can Er eklendi.')).toBeInTheDocument()
  expect(at()).toBe('/musteri')
  expect(posts().map((post) => post.body)).toEqual([{ title: 'Can Er', taxNumber: '10000000146', address: 'Manisa', email: null }])
})

test('a supplier is changed at its own address', async () => {
  const old: Party = { ...suppliers[0]!, email: 'eski@ornek.example' }
  const { calls } = fakeApi({ 'GET /api/suppliers/4': old, 'PUT /api/suppliers/4': { ...old, title: 'Marmara Toner A.Ş.' } })
  const { user, at } = open('/tedarikci/4', 'Purchasing')
  await user.type(await screen.findByLabelText('Unvan ya da ad soyad'), ' A.Ş.')
  await user.click(button('Kaydet'))
  expect(await screen.findByText('Marmara Toner A.Ş. kaydedildi.')).toBeInTheDocument()
  expect(at()).toBe('/tedarikci')
  expect(calls.find((call) => call.method === 'PUT')!.body)
    .toEqual({ title: 'Marmara Toner A.Ş.', taxNumber: '1234567890', address: 'İzmir', email: 'eski@ornek.example', version: 'v4' })
})

test('a change by someone else in the meantime is not written over', async () => {
  fakeApi({ 'GET /api/customers/2': spil, 'PUT /api/customers/2': () => problem(409, '', 'stale_version') })
  const { user } = open('/musteri/2', 'Sales')
  await user.type(await screen.findByLabelText('Adres'), ' Merkez')
  await user.click(button('Kaydet'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Sen açtıktan sonra bu kaydı başkası değiştirmiş.')
  expect(screen.getByLabelText('Adres')).toHaveValue('Manisa Merkez')
})

test('a tax number that is taken keeps what was typed', async () => {
  fakeApi({ 'GET /api/customers/2': spil, 'PUT /api/customers/2': () => problem(409) })
  const { user } = open('/musteri/2', 'Sales')
  await user.type(await screen.findByLabelText('Adres'), ' Merkez')
  await user.click(button('Kaydet'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Bu vergi numarası başka bir müşteride kayıtlı.')
  expect(screen.getByLabelText('Adres')).toHaveValue('Manisa Merkez')
})

test('a customer is made inactive and active again', async () => {
  let now = spil
  const { posts } = fakeApi({
    'GET /api/customers/2': () => now,
    'POST /api/customers/2/deactivate': () => { now = { ...spil, isActive: false }; return nothing() },
    'POST /api/customers/2/activate': () => { now = spil; return nothing() },
  })
  const { user } = open('/musteri/2', 'Sales')
  await user.click(await screen.findByRole('button', { name: 'Pasif yap' }))
  expect(await screen.findByText('Müşteri pasif yapıldı.')).toBeInTheDocument()
  await user.click(await screen.findByRole('button', { name: 'Yeniden aktif yap' }))
  await waitFor(() => expect(button('Pasif yap')).toBeEnabled())
  expect(posts()).toHaveLength(2)
})

test.each([
  ['/musteri', 'Purchasing'], ['/musteri/2', 'Warehouse'], ['/musteri/yeni', 'Approver'],
  ['/tedarikci', 'Sales'], ['/tedarikci/4', 'Approver'], ['/tedarikci/yeni', 'Warehouse'],
] as const)('%s shows %s nothing and asks the API nothing', async (path, role) => {
  const { calls } = fakeApi({})
  open(path, role)
  expect(await screen.findByText(/yalnızca/)).toBeInTheDocument()
  expect(screen.queryByRole('textbox')).toBeNull()
  expect(calls.filter((call) => /customers|suppliers/.test(call.path))).toEqual([])
})

test.each([
  ['/fatura', 'Sales', 'Müşteriler', '/musteri'],
  ['/siparis', 'Purchasing', 'Tedarikçiler', '/tedarikci'],
] as const)('%s leads those who keep them to the list', async (path, role, name, to) => {
  fakeApi({ 'GET /api/invoices': { items: [], page: 1, pageSize: 20, totalCount: 0 } })
  open(path, role)
  expect(await screen.findByRole('link', { name })).toHaveAttribute('href', to)
})
