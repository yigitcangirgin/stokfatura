import type { Unit } from '../api/types'

const moneyFormat = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const quantityFormat = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 })
const dateFormat = new Intl.DateTimeFormat('tr-TR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Europe/Istanbul',
})

export const money = (value: number) => moneyFormat.format(value)
/** With a real minus sign, which is as wide as the plus and does not break off at a line end. */
export const quantity = (value: number) => quantityFormat.format(value).replace('-', '−')
export const date = (value: string) => dateFormat.format(new Date(value))

export const unitName: Record<Unit, string> = { Piece: 'adet', Kg: 'kg', Box: 'kutu' }
