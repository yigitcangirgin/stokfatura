import { expect, test, type Page } from '@playwright/test'

/** Starts over as another demo user, the way a colleague at the next desk would. */
async function signIn(page: Page, role: string) {
  await page.goto('/giris')
  await page.evaluate(() => sessionStorage.clear())
  await page.goto('/giris')
  await page.getByRole('button', { name: role }).click()
  await expect(page.getByRole('link', { name: 'Çıkış' }).or(page.getByRole('button', { name: 'Çıkış' }))).toBeVisible()
}

/** The number a product's stock stands at, from the stock screen. */
async function openStock(page: Page, product: string) {
  await page.goto('/stok')
  await page.getByRole('searchbox').fill(product)
  const amount = page.locator('.amount b')
  await expect(amount).toBeVisible()
  return Number((await amount.innerText()).replace('.', '').replace(',', '.'))
}

test('goods are requested, approved, ordered and received by three people', async ({ page }) => {
  await signIn(page, 'Depocu')
  const before = await openStock(page, 'TNR-85A')

  await signIn(page, 'Satın almacı')
  await page.goto('/siparis/yeni')
  await page.getByLabel('Tedarikçi').selectOption({ label: 'Marmara Toner ve Sarf Malz. Ltd. Şti.' })
  await page.getByLabel('Ürün ekle').fill('TNR-85A')
  await page.keyboard.press('Enter')
  await page.getByLabel(/miktarı$/).fill('200')
  await page.getByLabel(/birim fiyatı$/).fill('460,50')
  await page.getByRole('button', { name: 'Taslağı kaydet' }).click()
  await page.getByRole('button', { name: 'Gönder' }).click()
  await expect(page.getByText('Talep onaya gönderildi.')).toBeVisible()
  const order = new URL(page.url()).pathname

  await signIn(page, 'Onaylayan')
  await page.goto(`/onay?siparis=${order.split('/').pop()}`)
  await page.getByRole('button', { name: 'Onayla', exact: true }).click()
  await expect(page.getByText(/onaylandı\. Satın almacı siparişi verebilir/)).toBeVisible()

  await signIn(page, 'Satın almacı')
  await page.goto(order)
  await page.getByRole('button', { name: 'Sipariş verildi' }).click()
  await expect(page.getByText('Sipariş verildi olarak işaretlendi.')).toBeVisible()

  await signIn(page, 'Depocu')
  await page.goto(order)
  await page.getByRole('button', { name: 'Mal kabulü kaydet' }).click()
  await expect(page.getByText('Siparişin tamamı geldi.')).toBeVisible()
  expect(await openStock(page, 'TNR-85A')).toBe(before + 200)
})

test('a sale keeps to the discount limit, takes the goods out and is on record', async ({ page }) => {
  await signIn(page, 'Depocu')
  const before = await openStock(page, 'KLM-TKN-MV')
  await page.getByText('Stoğu düzelt').click()
  await page.getByText('Stoğa ekle').click()
  await page.getByLabel(/^Miktar/).fill('10')
  await page.getByLabel('Neden').fill('Sayım farkı')
  await page.getByRole('button', { name: 'Düzeltmeyi kaydet' }).click()
  await expect(page.getByText(/stoğu düzeltildi: \+10 adet/)).toBeVisible()

  await signIn(page, 'Satışçı')
  await page.goto('/fatura/yeni')
  await page.getByLabel('Müşteri').selectOption({ label: 'Spil Eğitim Kurumları A.Ş.' })
  await page.getByLabel('Ürün ekle').fill('KLM-TKN-MV')
  await page.keyboard.press('Enter')
  await page.getByLabel(/miktarı$/).fill('4')
  const issue = page.getByRole('button', { name: 'Faturayı kes' })
  await page.getByLabel(/indirimi$/).fill('25')
  await expect(page.getByText(/İndirimi 0 ile 20 arasında yaz/)).toBeVisible()
  await expect(issue).toBeDisabled()
  await page.getByLabel(/indirimi$/).fill('20')
  await issue.click()
  await expect(page.getByText('Fatura kesildi, stok düşüldü.')).toBeVisible()
  const invoice = new URL(page.url()).pathname.split('/').pop()

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'PDF indir' }).click()
  expect((await download).suggestedFilename()).toMatch(/^MRP\d{13}\.pdf$/)
  const xml = page.waitForEvent('download')
  await page.getByRole('button', { name: 'XML indir' }).click()
  expect((await xml).suggestedFilename()).toMatch(/^MRP\d{13}\.xml$/)

  await signIn(page, 'Yönetici')
  expect(await openStock(page, 'KLM-TKN-MV')).toBe(before + 10 - 4)
  await page.goto('/gecmis')
  const row = page.getByRole('row').filter({ has: page.getByRole('link', { name: `Fatura #${invoice}`, exact: true }) })
  await expect(row).toContainText('Selin Aydın')
})

test('two people editing the same customer do not undo each other', async ({ page, context }) => {
  await signIn(page, 'Satışçı')
  await page.goto('/musteri')
  await page.getByRole('link', { name: 'Spil Eğitim Kurumları A.Ş.' }).click()
  const url = page.url()
  const address = page.getByLabel('Adres')
  await expect(address).toHaveValue(/./)
  const old = await address.inputValue()

  const other = await context.newPage()
  await signIn(other, 'Yönetici')
  await other.goto(url)
  await other.getByLabel('Adres').fill(`${old} Kat 2`)
  await other.getByRole('button', { name: 'Kaydet' }).click()
  await expect(other.getByText('Spil Eğitim Kurumları A.Ş. kaydedildi.')).toBeVisible()

  await address.fill('Eski ekrandan gelen adres')
  await page.getByRole('button', { name: 'Kaydet' }).click()
  await expect(page.getByRole('alert')).toContainText('bu kaydı başkası değiştirmiş')
  await page.reload()
  await expect(address).toHaveValue(`${old} Kat 2`)

  await address.fill(old)
  await page.getByRole('button', { name: 'Kaydet' }).click()
  await expect(page.getByText('Spil Eğitim Kurumları A.Ş. kaydedildi.')).toBeVisible()
})

test('nothing has to be scrolled sideways on a small phone', async ({ page }) => {
  await signIn(page, 'Yönetici')
  await page.setViewportSize({ width: 320, height: 640 })
  for (const path of ['/ozet', '/stok', '/siparis', '/siparis/1', '/onay', '/fatura', '/fatura/yeni', '/fatura/1', '/urun', '/musteri', '/tedarikci', '/kullanici', '/gecmis', '/hesap']) {
    await page.goto(path)
    await expect(page.locator('main h1')).toBeVisible()
    await expect(page.locator('.skeleton')).toHaveCount(0)
    await page.evaluate(() => document.querySelectorAll('details').forEach((details) => { details.open = true }))
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth), { message: path }).toBeLessThanOrEqual(320)
  }
})
