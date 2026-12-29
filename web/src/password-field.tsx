import { useState } from 'react'
import { t } from './language'

export const PASSWORD_LENGTH = { min: 8, max: 100 }
export const isPassword = (text: string) => text.length >= PASSWORD_LENGTH.min

/** A new password. It can be shown, which prevents more mistakes than typing it twice. */
export function NewPassword({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const [shown, setShown] = useState(false)
  return (
    <>
      <label className="field">
        {label}
        <input type={shown ? 'text' : 'password'} autoComplete="new-password" maxLength={PASSWORD_LENGTH.max} spellCheck={false}
          autoCapitalize="none" value={value} onChange={(e) => onChange(e.target.value)} />
      </label>
      <label className="check">
        <input type="checkbox" checked={shown} onChange={(e) => setShown(e.target.checked)} />
        {t('Şifreyi göster', 'Show password')}
      </label>
    </>
  )
}
