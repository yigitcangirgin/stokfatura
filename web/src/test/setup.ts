import { configure } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import { signOut } from '../api/session'
import { setLanguage } from '../language'

// jsdom does not scroll.
window.scrollTo = () => {}
Element.prototype.scrollIntoView = () => {}
window.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

afterEach(() => {
  cleanup()
  signOut()
  setLanguage('tr')
})

// The overview loads on demand, which takes over a second when other suites run at the same time.
configure({ asyncUtilTimeout: 4000 })
