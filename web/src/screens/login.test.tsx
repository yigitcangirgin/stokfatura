import { screen, waitFor } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { getSession } from '../api/session'
import type { Role } from '../api/types'
import { fakeApi, open, paged, problem, sessionOf } from '../test/app'

async function signInAs(roles: Role[]) {
  fakeApi({ 'POST /api/auth/login': sessionOf(roles), 'GET /api/invoices': paged([]) })
  const app = open('/giris')
  await app.user.type(screen.getByLabelText('E-posta'), 'a@b.example')
  await app.user.type(screen.getByLabelText('Şifre'), 'secret')
  await app.user.click(screen.getByRole('button', { name: 'Giriş yap' }))
  return app
}

test.each<[Role, string]>([
  ['Purchasing', '/siparis'], ['Approver', '/onay'], ['Sales', '/fatura'], ['Warehouse', '/stok'], ['Admin', '/ozet'],
])('%s starts at %s', async (role, path) => {
  const app = await signInAs([role])
  await waitFor(() => expect(app.at()).toBe(path))
})

test('a wrong password is explained and leaves the form usable', async () => {
  fakeApi({ 'POST /api/auth/login': () => problem(401) })
  const { user } = open('/giris')
  await user.type(screen.getByLabelText('E-posta'), 'a@b.example')
  await user.type(screen.getByLabelText('Şifre'), 'wrong')
  await user.click(screen.getByRole('button', { name: 'Giriş yap' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('E-posta ya da şifre hatalı.')
  expect(screen.getByRole('button', { name: 'Giriş yap' })).toBeEnabled()
})

test('too many attempts say how long to wait', async () => {
  fakeApi({ 'POST /api/auth/login': () => problem(429) })
  const { user } = open('/giris')
  await user.type(screen.getByLabelText('E-posta'), 'a@b.example')
  await user.type(screen.getByLabelText('Şifre'), 'wrong')
  await user.click(screen.getByRole('button', { name: 'Giriş yap' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Bir dakika bekleyip yeniden dene.')
})

test('a screen that fails to draw offers a reload', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  fakeApi({ 'GET /api/stock': [null] })
  open('/stok', 'Warehouse')
  expect(await screen.findByRole('heading', { name: 'Bu ekran açılamadı' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Sayfayı yenile' })).toBeInTheDocument()
})

test('an expired session goes back to sign-in and says why', async () => {
  fakeApi({ 'GET /api/stock': () => problem(401) })
  const app = open('/stok', 'Warehouse')

  expect(await screen.findByText('Oturumun doldu, yeniden giriş yap.')).toBeInTheDocument()
  expect(app.at()).toBe('/giris')
  expect(getSession()).toBeNull()
})

test('screens need a session', async () => {
  fakeApi({})
  const app = open('/fatura')
  await waitFor(() => expect(app.at()).toBe('/giris'))
})

test('demo buttons only exist when the demo is on', () => {
  fakeApi({})
  vi.stubEnv('DEV', false)
  vi.stubEnv('VITE_DEMO', '')
  open('/giris')
  expect(screen.queryByRole('button', { name: /Onaylayan/ })).toBeNull()
})

test('a demo button signs that user in', async () => {
  const { posts } = fakeApi({ 'POST /api/auth/login': sessionOf(['Approver']) })
  vi.stubEnv('DEV', false)
  vi.stubEnv('VITE_DEMO', 'true')
  const app = open('/giris')
  await app.user.click(screen.getByRole('button', { name: /Onaylayan/ }))

  await waitFor(() => expect(app.at()).toBe('/onay'))
  expect(posts()[0]!.body).toMatchObject({ email: 'onay@ornek-toptan.example' })
})
