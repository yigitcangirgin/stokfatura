import { useCallback, useEffect, useState } from 'react'

export interface Load<T> {
  data: T | undefined
  error: unknown
  reload: () => void
}

/** Loads when `key` changes or `reload` is called. Old data stays visible until new data arrives. */
export function useLoad<T>(load: () => Promise<T>, key: string): Load<T> {
  const [state, setState] = useState<{ key: string; data?: T; error?: unknown }>({ key })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    load().then(
      (data) => current && setState({ key, data }),
      (error: unknown) => current && setState((old) => ({ ...old, key, error })),
    )
    return () => {
      current = false
    }
    // `load` is a new function on every render; `key` says when its result changes.
  }, [key, attempt])

  return {
    data: state.data,
    error: state.error,
    reload: useCallback(() => setAttempt((n) => n + 1), []),
  }
}
