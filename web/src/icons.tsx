import type { ReactNode } from 'react'

/** Drawn for this app: one 24px grid, one stroke. Always next to a text label, so hidden from screen readers. */
const icon = (paths: ReactNode) => () => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">{paths}</svg>
)

export const OverviewIcon = icon(<><rect x="3.5" y="3.5" width="17" height="7" rx="2" /><rect x="3.5" y="13.5" width="7" height="7" rx="2" /><rect x="13.5" y="13.5" width="7" height="7" rx="2" /></>)
export const StockIcon = icon(<><path className="icon-bars" d="M5.5 19.5V5M12 19.5v-3M18.5 19.5V8" /><path className="icon-line" d="M2.5 13h19" /></>)
export const ApprovalIcon = icon(<><rect x="4" y="3.5" width="16" height="17" rx="2.5" /><path d="m8.5 12.2 2.5 2.5 4.7-5.2" /></>)
export const InvoiceIcon = icon(<><path d="M5.5 3.5h13v17l-3.25-2-3.25 2-3.25-2-3.25 2z" /><path d="M9 8.5h6M9 12.5h6" /></>)
export const AlertIcon = icon(<><circle cx="12" cy="12" r="8.5" /><path d="M12 7.8v5M12 16.2v.1" /></>)
export const CheckIcon = icon(<path className="icon-check" pathLength="1" d="m5 12.5 4.7 4.7L19 7.5" />)
