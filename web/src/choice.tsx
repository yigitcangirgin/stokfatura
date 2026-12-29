import * as m from 'motion/react-m'
import { useId } from 'react'

/** A few options of which one is on: radio buttons for keyboards and screen readers, one sliding mark to look at. */
export function Choice<T extends string>({ label, options, value, onChange }: {
  label: string
  options: Record<T, string>
  value: T
  onChange: (value: T) => void
}) {
  const name = useId()
  return (
    <fieldset className="choice">
      <legend className="hidden">{label}</legend>
      {(Object.keys(options) as T[]).map((option) => (
        <label key={option}>
          <input type="radio" name={name} checked={option === value} onChange={() => onChange(option)} />
          {option === value && <m.i layoutId={name} transition={{ type: 'spring', duration: 0.35, bounce: 0.1 }} />}
          <span>{options[option]}</span>
        </label>
      ))}
    </fieldset>
  )
}
