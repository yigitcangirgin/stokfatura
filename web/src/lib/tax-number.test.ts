import { expect, test } from 'vitest'
import { isTaxNumber } from './tax-number'

test.each(['1234567890', '1111111114', '2222222224', '3333333339', '9876543217', '10000000146'])('%s is valid', (value) => {
  expect(isTaxNumber(value)).toBe(true)
})

test.each(['', '1234567891', '123456789', '10000000147', '01234567890', '12345678a0', '12345 67890', '١٢٣٤٥٦٧٨٩٠'])('"%s" is not valid', (value) => {
  expect(isTaxNumber(value)).toBe(false)
})
