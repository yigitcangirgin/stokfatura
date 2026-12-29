import { useState, type ReactNode } from 'react'
import { ApiError, download } from './api/client'
import { AlertIcon, CheckIcon } from './icons'
import { t } from './language'
import { describe } from './lib/messages'
import type { Load } from './lib/useLoad'

/** Something went wrong and the user has to know now. */
export const Problem = ({ children }: { children: ReactNode }) => (
  <div className="note" role="alert"><AlertIcon /><div>{children}</div></div>
)

/**
 * Shows the loading or error state of the given loads; renders nothing once all have data.
 * `bars` is about as many text lines as the content will have, so the page does not jump when it arrives.
 */
export function LoadStatus({ loads, bars = 3 }: { loads: Load<unknown>[]; bars?: number }) {
  const failed = loads.filter((load) => load.error)
  if (failed.length > 0) {
    const missing = failed[0]!.error instanceof ApiError && failed[0]!.error.status === 404
    return (
      <Problem>
        <p>{t(...describe(failed[0]!.error))}</p>
        {!missing && (
          <button className="link" onClick={() => failed.forEach((load) => load.reload())}>
            {t('Yeniden dene', 'Try again')}
          </button>
        )}
      </Problem>
    )
  }
  return loads.some((load) => load.data === undefined) ? <Loading bars={bars} /> : null
}

export const Loading = ({ bars }: { bars: number }) => (
  <div className="card pad skeleton" role="status">
    <span className="hidden">{t('Yükleniyor…', 'Loading…')}</span>
    {Array.from({ length: bars }, (_, i) => <i key={i} />)}
  </div>
)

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
        {state.busy ? t('Hazırlanıyor…', 'Preparing…') : t('PDF indir', 'Download PDF (Turkish)')}
      </button>
      {state.error !== undefined && <Problem>{t(...describe(state.error))}</Problem>}
    </>
  )
}
