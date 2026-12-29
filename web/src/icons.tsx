import type { ReactNode } from 'react'

/** Drawn for this app: one 24px grid, one stroke. Always next to a text label, so hidden from screen readers. */
const icon = (paths: ReactNode) => () => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">{paths}</svg>
)

export const OverviewIcon = icon(<><rect x="3.5" y="3.5" width="17" height="7" rx="2" /><rect x="3.5" y="13.5" width="7" height="7" rx="2" /><rect x="13.5" y="13.5" width="7" height="7" rx="2" /></>)
export const StockIcon = icon(<><path className="icon-bars" d="M5.5 19.5V5M12 19.5v-3M18.5 19.5V8" /><path className="icon-line" d="M2.5 13h19" /></>)
export const OrderIcon = icon(<><path d="M4 8.2 12 4l8 4.2v7.6L12 20l-8-4.2z" /><path d="m4 8.2 8 4.2 8-4.2M12 12.4V20" /></>)
export const ApprovalIcon = icon(<><rect x="4" y="3.5" width="16" height="17" rx="2.5" /><path d="m8.5 12.2 2.5 2.5 4.7-5.2" /></>)
export const InvoiceIcon = icon(<><path d="M5.5 3.5h13v17l-3.25-2-3.25 2-3.25-2-3.25 2z" /><path d="M9 8.5h6M9 12.5h6" /></>)
export const PersonIcon = icon(<><circle cx="12" cy="8.2" r="3.7" /><path d="M4.8 19.8c.9-3.6 3.7-5.3 7.2-5.3s6.3 1.7 7.2 5.3" /></>)
export const MoonIcon = icon(<path d="M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7z" />)
export const SunIcon = icon(<><circle cx="12" cy="12" r="3.8" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" /></>)
export const AlertIcon = icon(<><circle cx="12" cy="12" r="8.5" /><path d="M12 7.8v5M12 16.2v.1" /></>)
export const CheckIcon = icon(<path className="icon-check" pathLength="1" d="m5 12.5 4.7 4.7L19 7.5" />)
