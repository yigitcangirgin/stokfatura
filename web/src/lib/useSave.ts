import { useRef, useState } from 'react'
import type { Text } from '../language'
import { describe } from './messages'

/**
 * Sends a form once, however often the button is pressed, and words what went wrong. A form that `stays` can be
 * used again after a success. Any other leaves the page then, and a late second click must not send it again.
 */
export function useSave(wording: (error: unknown) => Text = describe, stays = false) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Text>()
  // A ref, because a double click arrives before the next render.
  const sending = useRef(false)

  const save = async (work: () => Promise<unknown>) => {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setError(undefined)
    try {
      await work()
      if (!stays) return
    } catch (e) {
      setError(wording(e))
    }
    sending.current = false
    setBusy(false)
  }
  return { save, busy, error }
}
