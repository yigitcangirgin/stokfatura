import { useSyncExternalStore } from 'react'
import { MoonIcon, SunIcon } from './icons'
import { t } from './language'

type Theme = 'light' | 'dark'

/** Also read by public/theme.js, which sets the theme before the first paint. */
const KEY = 'restockline.theme'
const listeners = new Set<() => void>()
const current = (): Theme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')

function show(theme: Theme) {
  document.documentElement.dataset.theme = theme
  listeners.forEach((notify) => notify())
}

function chosen() {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

/** Until someone chooses, the app goes along when the device changes, for example in the evening. */
window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', ({ matches }) => {
  if (!chosen()) show(matches ? 'dark' : 'light')
})

export function ThemeButton() {
  const theme = useSyncExternalStore((notify) => {
    listeners.add(notify)
    return () => listeners.delete(notify)
  }, current)
  const next = theme === 'dark' ? 'light' : 'dark'
  const label = next === 'dark' ? t('Karanlık moda geç', 'Switch to dark mode') : t('Aydınlık moda geç', 'Switch to light mode')

  const change = () => {
    show(next)
    try {
      localStorage.setItem(KEY, next)
    } catch {
      // The choice then lasts until the page is closed.
    }
  }
  return (
    <button className="theme" aria-label={label} title={label} onClick={change}>
      {next === 'dark' ? <MoonIcon key="moon" /> : <SunIcon key="sun" />}
    </button>
  )
}
