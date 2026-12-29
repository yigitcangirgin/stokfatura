import * as m from 'motion/react-m'
import { useId } from 'react'
import { t, type Text } from './language'

/** A few options of which one is on: radio buttons for keyboards and screen readers, one sliding mark to look at. */
export function Choice<T extends string>({ label, options, value, onChange }: {
  label: string
  options: Record<T, Text>
  value: T
  onChange: (value: T) => void
}) {
  const name = useId()
  return (
    <fieldset className="choice">
      <legend className="hidden">{label}</legend>
      {(Object.entries(options) as [T, Text][]).map(([option, text]) => (
        <label key={option}>
          <input type="radio" name={name} checked={option === value} onChange={() => onChange(option)} />
          {option === value && <m.i layoutId={name} transition={{ type: 'spring', duration: 0.35, bounce: 0.1 }} />}
          <span>{t(...text)}</span>
        </label>
      ))}
    </fieldset>
  )
}
