import { useSyncExternalStore } from 'react'

type Language = 'tr' | 'en'

/** The same text in both languages, side by side, so that neither is forgotten when one changes. */
export type Text = readonly [tr: string, en: string]

const KEY = 'restockline.language'
const listeners = new Set<() => void>()
let language: Language = 'tr'
try {
  if (localStorage.getItem(KEY) === 'en') language = 'en'
} catch {
  // Storage can be blocked. The app then opens in Turkish.
}
document.documentElement.lang = language

export const currentLanguage = () => language
export const t = (...[tr, en]: Text) => (language === 'en' ? en : tr)

/** "1 order", "2 orders". Turkish has no plural after a number. */
export const plural = (count: number, noun: string, many = `${noun}s`) => `${count} ${count === 1 ? noun : many}`

export function setLanguage(next: Language) {
  language = next
  document.documentElement.lang = next
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // The choice then lasts until the page is closed.
  }
  listeners.forEach((notify) => notify())
}

/** Every screen calls this, so it is drawn again, with what was typed in it, when the language changes. */
export const useLanguage = () =>
  useSyncExternalStore((notify) => {
    listeners.add(notify)
    return () => listeners.delete(notify)
  }, currentLanguage)

/** Names the other language in that language, for people who cannot read the current one. */
export function LanguageButton() {
  const next = useLanguage() === 'tr' ? 'en' : 'tr'
  const label = next === 'en' ? 'Switch to English (EN)' : 'Türkçeye geç (TR)'
  return (
    <button className="theme" lang={next} aria-label={label} title={label} onClick={() => setLanguage(next)}>
      <b>{next.toUpperCase()}</b>
    </button>
  )
}
