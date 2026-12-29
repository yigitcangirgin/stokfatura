import { useRef, useState } from 'react'
import { ApiError, post } from '../api/client'
import type { Text } from '../language'
import { describe, isUnanswered } from './messages'
import type { Load } from './useLoad'

/**
 * Changes the loaded record, one change at a time, and loads it again whatever the outcome.
 * `locked` stays on until that new state is here: after a request without an answer nobody can tell from the
 * old one whether the work was done, and doing it again could count the same goods twice.
 */
export function useChange<T>(load: Load<T>, first?: Text) {
  const [message, setMessage] = useState<{ text: Text; bad: boolean } | undefined>(first && { text: first, bad: false })
  const [busy, setBusy] = useState(false)
  const [old, setOld] = useState<T>()
  const running = useRef(false)

  const change = async (path: string, done: (result: T) => Text, body?: unknown) => {
    if (running.current) return
    running.current = true
    setBusy(true)
    setMessage(undefined)
    try {
      setMessage({ text: done(await post<T>(path, body)), bad: false })
    } catch (error) {
      setMessage({ text: failure(error), bad: true })
    }
    setOld(load.data)
    load.reload()
    running.current = false
    setBusy(false)
  }
  return { change, message, locked: busy || (old !== undefined && old === load.data) }
}

const failure = (error: unknown): Text =>
  isUnanswered(error) ? ['Yanıt gelmedi, işlem yapılmış olabilir. Tekrar denemeden önce son duruma bak.', 'No answer came, so it may have been done. Check the current state before you try again.']
  : error instanceof ApiError && error.status === 409 && error.code !== 'inactive' ? ['İşlem yapılmadı. Kayıt bu arada değişmiş, son durumu yüklendi.', 'Nothing was done. The record had changed, so its current state was loaded.']
  : describe(error)
