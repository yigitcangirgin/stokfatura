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

const roundedFormat = new Intl.NumberFormat('tr-TR', { notation: 'compact', compactDisplay: 'long', maximumFractionDigits: 1 })
const percentFormat = new Intl.NumberFormat('tr-TR', { style: 'percent', maximumFractionDigits: 0 })
const dayFormat = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const monthFormat = new Intl.DateTimeFormat('tr-TR', { month: 'short', timeZone: 'UTC' })

/** For places without room for every digit: "12,5 bin". */
export const rounded = (value: number) => roundedFormat.format(value)
export const percent = (value: number) => percentFormat.format(value)
/** `day` is yyyy-MM-dd. */
export const shortDate = (day: string, onlyMonth = false) => (onlyMonth ? monthFormat : dayFormat).format(new Date(day))

export const unitName: Record<Unit, string> = { Piece: 'adet', Kg: 'kg', Box: 'kutu' }
