import { useEffect, useRef, useState } from 'react'
import { useBlocker } from 'react-router'
import { ApiError, post } from '../api/client'
import type { Invoice } from '../api/types'

export interface InvoiceRequest {
  customerId: number
  lines: { productId: number; quantity: number; discountPercent: number }[]
}

/** randomUUID() is missing when the page is opened over plain http from another machine. */
const newKey = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')

/** The API said no, so no invoice exists. Anything else leaves that open. */
const isRefusal = (error: unknown): error is ApiError =>
  error instanceof ApiError && error.status >= 400 && error.status < 500 && error.code !== 'request_in_progress'

/**
 * Issues an invoice at most once.
 *
 * editing -> sending -> issued, or refused and back to editing, or unknown.
 * From unknown the only way on is `retry`, which repeats the same body with the same key, so the API
 * answers with the first invoice instead of issuing a second one. Leaving the page asks first.
 */
export function useIssueInvoice(onIssued: (invoice: Invoice) => void, onRefused: (error: ApiError) => void) {
  const [phase, setPhase] = useState<'editing' | 'sending' | 'unknown'>('editing')
  const attempt = useRef<{ key: string; body: InvoiceRequest } | null>(null)
  const sending = useRef(false)

  const blocker = useBlocker(() => attempt.current !== null)
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (attempt.current) event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  const send = async () => {
    // A ref, because a double click arrives before the next render.
    if (sending.current || !attempt.current) return
    sending.current = true
    setPhase('sending')
    try {
      const { key, body } = attempt.current
      const invoice = await post<Invoice>('/api/invoices', body, { 'Idempotency-Key': key })
      attempt.current = null
      onIssued(invoice)
    } catch (error) {
      if (isRefusal(error)) {
        attempt.current = null
        setPhase('editing')
        onRefused(error)
      } else {
        setPhase('unknown')
      }
    } finally {
      sending.current = false
    }
  }

  return {
    phase,
    blocker,
    issue: (body: InvoiceRequest) => {
      attempt.current ??= { key: newKey(), body }
      return send()
    },
    retry: send,
  }
}
