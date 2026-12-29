/** The check digits of a 10-digit VKN or an 11-digit TCKN, as the API checks them (TaxNumbers.cs). */
export function isTaxNumber(value: string): boolean {
  if (!/^(\d{10}|[1-9]\d{10})$/.test(value)) return false
  const d = [...value].map(Number)
  const sum = (digits: number[]) => digits.reduce((total, digit) => total + digit, 0)
  if (d.length === 11) {
    const odd = sum(d.filter((_, i) => i < 9 && i % 2 === 0))
    const even = sum(d.filter((_, i) => i < 9 && i % 2 === 1))
    return d[9] === (((7 * odd - even) % 10) + 10) % 10 && d[10] === sum(d.slice(0, 10)) % 10
  }
  const parts = d.slice(0, 9).map((digit, i) => {
    const v = (digit + 9 - i) % 10
    return v === 0 ? 0 : (v * 2 ** (9 - i)) % 9 || 9
  })
  return d[9] === (10 - (sum(parts) % 10)) % 10
}
