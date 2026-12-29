import { decimalMark } from './format'

/** Amounts in kuruş, as whole numbers. */
export interface Amounts {
  net: number
  vat: number
}

/** Half a kuruş rounds up, like MidpointRounding.AwayFromZero in the API. */
const divideRounded = (value: bigint, by: bigint) => (value * 2n + by) / (by * 2n)

const scaled = (value: number, factor: number) => BigInt(Math.round(value * factor))

/** The API's rule: round the line's net amount, then take VAT from the rounded net and round again. */
export function lineAmounts(quantity: number, unitPrice: number, discountPercent: number, vatRate: number): Amounts {
  const net = divideRounded(
    scaled(quantity, 1000) * scaled(unitPrice, 1000) * (10_000n - scaled(discountPercent, 100)),
    1000n * 1000n * 10_000n / 100n,
  )
  return { net: Number(net), vat: Number(divideRounded(net * BigInt(vatRate), 100n)) }
}

export function totals(lines: { vatRate: number; amounts: Amounts }[]) {
  const byRate = new Map<number, Amounts>()
  for (const { vatRate, amounts } of lines) {
    const sum = byRate.get(vatRate) ?? { net: 0, vat: 0 }
    byRate.set(vatRate, { net: sum.net + amounts.net, vat: sum.vat + amounts.vat })
  }
  const rates = [...byRate].sort(([a], [b]) => a - b).map(([rate, sum]) => ({ rate, ...sum }))
  const net = rates.reduce((sum, rate) => sum + rate.net, 0)
  const vat = rates.reduce((sum, rate) => sum + rate.vat, 0)
  return { net, vat, grand: net + vat, rates }
}

/**
 * Reads a number typed with the decimal mark of the language: a comma in Turkish, a dot in English. The other
 * one is refused: in Turkish "1.500" is fifteen hundred, so guessing could multiply an invoice by a thousand.
 */
export function parseDecimal(text: string, maxDecimals: number): number | null {
  const [whole = '', decimals, ...more] = text.trim().split(decimalMark())
  if (more.length > 0 || !/^\d{1,9}$/.test(whole) || !/^\d+$/.test(decimals ?? '0')) return null
  return (decimals?.length ?? 0) > maxDecimals ? null : Number(`${whole}.${decimals ?? 0}`)
}
