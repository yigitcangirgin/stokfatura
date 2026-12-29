import { screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { fakeApi, open } from './test/app'

afterEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.theme
})

test.each([['/giris', undefined], ['/fatura/yeni', 'Sales' as const]])('the theme can be changed and is remembered on %s', async (path, role) => {
  fakeApi({})
  const { user } = open(path, ...(role ? [role] : []))
  await user.click(await screen.findByRole('button', { name: 'Karanlık moda geç' }))
  expect(document.documentElement.dataset.theme).toBe('dark')
  expect(localStorage.getItem('restockline.theme')).toBe('dark')

  await user.click(screen.getByRole('button', { name: 'Aydınlık moda geç' }))
  expect(document.documentElement.dataset.theme).toBe('light')
  expect(localStorage.getItem('restockline.theme')).toBe('light')
})
