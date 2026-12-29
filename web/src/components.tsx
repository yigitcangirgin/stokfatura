import { useState } from 'react'
import { ApiError, download } from './api/client'
import { CheckIcon } from './icons'
import { describe } from './lib/messages'
import type { Load } from './lib/useLoad'

/** Shows the loading or error state of the given loads; renders nothing once all have data. */
export function LoadStatus({ loads }: { loads: Load<unknown>[] }) {
  const failed = loads.filter((load) => load.error)
  if (failed.length > 0) {
    const missing = failed[0]!.error instanceof ApiError && failed[0]!.error.status === 404
    return (
      <div className="note" role="alert">
        <p>{describe(failed[0]!.error)}</p>
        {!missing && (
          <button className="link" onClick={() => failed.forEach((load) => load.reload())}>
            Yeniden dene
          </button>
        )}
      </div>
    )
  }
  return loads.some((load) => load.data === undefined) ? (
    <div className="card pad skeleton" role="status">
      <span className="hidden">Yükleniyor…</span>
      <i /><i /><i />
    </div>
  ) : null
}

/** Confirms something important that just happened. */
export const Done = ({ children }: { children: string }) => (
  <p className="done confirmed" role="status"><CheckIcon />{children}</p>
)

export function PdfButton({ id, number }: { id: number; number: string }) {
  const [state, setState] = useState<{ busy: boolean; error?: unknown }>({ busy: false })
  const save = async () => {
    setState({ busy: true })
    try {
      await download(`/api/invoices/${id}/pdf`, `${number}.pdf`)
      setState({ busy: false })
    } catch (error) {
      setState({ busy: false, error })
    }
  }
  return (
    <>
      <button className="primary" disabled={state.busy} onClick={save}>
        {state.busy ? 'Hazırlanıyor…' : 'PDF indir'}
      </button>
      {state.error !== undefined && <p className="note" role="alert">{describe(state.error)}</p>}
    </>
  )
}
