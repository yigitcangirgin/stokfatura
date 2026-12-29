import { useEffect, useState, type ReactNode } from 'react'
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

export function Pager({ page, total, size, onTurn }: { page: number; total: number; size: number; onTurn: (page: number) => void }) {
  const pages = Math.ceil(total / size)
  if (pages <= 1) return null
  return (
    <div className="pager">
      <button className="ghost" disabled={page === 1} onClick={() => onTurn(page - 1)}>{t('Önceki', 'Previous')}</button>
      <span>{page} / {pages}</span>
      <button className="ghost" disabled={page >= pages} onClick={() => onTurn(page + 1)}>{t('Sonraki', 'Next')}</button>
    </div>
  )
}

/** Asks before something that cannot be undone. The safe answer has the focus and is also what Escape means. */
export function Confirm({ title, text, stay, go, onStay, onGo }: {
  title: string
  text: string
  stay: string
  go: string
  onStay: () => void
  onGo: () => void
}) {
  const [before] = useState(() => document.activeElement)
  useEffect(() => () => {
    if (before instanceof HTMLElement) before.focus()
  }, [before])
  return (
    <div className="leave" role="alertdialog" aria-labelledby="leave-title" aria-describedby="leave-text"
      onKeyDown={(e) => { if (e.key === 'Escape') onStay() }}>
      <h2 id="leave-title">{title}</h2>
      <p id="leave-text">{text}</p>
      <div className="actions">
        <button className="primary" autoFocus onClick={onStay}>{stay}</button>
        <button className="ghost" onClick={onGo}>{go}</button>
      </div>
    </div>
  )
}

/** The invoice as a page to print and as the XML that accounting programs read. */
export function InvoiceFiles({ id, number }: { id: number; number: string }) {
  const [state, setState] = useState<{ busy?: 'pdf' | 'ubl'; error?: unknown }>({})
  const save = async (kind: 'pdf' | 'ubl', extension: string) => {
    setState({ busy: kind })
    try {
      await download(`/api/invoices/${id}/${kind}`, `${number}.${extension}`)
      setState({})
    } catch (error) {
      setState({ error })
    }
  }
  const preparing = t('Hazırlanıyor…', 'Preparing…')
  return (
    <>
      <div className="links">
        <button className="ghost" disabled={state.busy !== undefined} onClick={() => save('ubl', 'xml')}>
          {state.busy === 'ubl' ? preparing : t('XML indir', 'Download XML')}
        </button>
        <button className="primary" disabled={state.busy !== undefined} onClick={() => save('pdf', 'pdf')}>
          {state.busy === 'pdf' ? preparing : t('PDF indir', 'Download PDF (Turkish)')}
        </button>
      </div>
      {state.error !== undefined && <Problem>{t(...describe(state.error))}</Problem>}
    </>
  )
}
