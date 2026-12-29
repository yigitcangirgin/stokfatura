import type { Unit } from '../api/types'
import { currentLanguage, t, type Text } from '../language'

const formats = (locale: string, length: 'long' | 'short') => ({
  money: new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  quantity: new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }),
  rounded: new Intl.NumberFormat(locale, { notation: 'compact', compactDisplay: length, maximumFractionDigits: 1 }),
  percent: new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 }),
  date: new Intl.DateTimeFormat(locale, { day: 'numeric', month: length, year: 'numeric', timeZone: 'Europe/Istanbul' }),
  dateTime: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' }),
  day: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }),
  month: new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' }),
})
const byLanguage = { tr: formats('tr-TR', 'long'), en: formats('en-GB', 'short') }
const format = () => byLanguage[currentLanguage()]

export const money = (value: number) => format().money.format(value)
/** With a real minus sign, which is as wide as the plus and does not break off at a line end. */
export const quantity = (value: number) => format().quantity.format(value).replace('-', '−')
export const date = (value: string) => format().date.format(new Date(value))
export const dateTime = (value: string) => format().dateTime.format(new Date(value))

/** For places without room for every digit: "12,5 bin" or "12.5k". */
export const rounded = (value: number) => format().rounded.format(value)
/** `value` is out of 100: 20 gives "%20" or "20%". */
export const percent = (value: number) => format().percent.format(value / 100)
/** `day` is yyyy-MM-dd. */
export const shortDate = (day: string, onlyMonth = false) => (onlyMonth ? format().month : format().day).format(new Date(day))

export const decimalMark = () => t(',', '.')
/** A number the way it is typed: without grouping, because "1.500" cannot be read back. */
export const typed = (value: number) => String(value).replace('.', decimalMark())

const units: Record<Unit, Text> = { Piece: ['adet', 'pcs'], Kg: ['kg', 'kg'], Box: ['kutu', 'box'] }
export const unitName = (unit: Unit) => t(...units[unit])
