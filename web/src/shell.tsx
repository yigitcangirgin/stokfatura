import { useEffect, useRef } from 'react'
import { Link, NavLink, Outlet, ScrollRestoration, useLocation, useOutletContext } from 'react-router'
import { getAll } from './api/client'
import { signOut, useSession } from './api/session'
import type { PurchaseOrder, Role } from './api/types'
import { ApprovalIcon, InvoiceIcon, StockIcon } from './icons'
import { useLoad, type Load } from './lib/useLoad'

const roleName: Record<Role, string> = {
  Admin: 'Yönetici',
  Purchasing: 'Satın almacı',
  Approver: 'Onaylayan',
  Warehouse: 'Depocu',
  Sales: 'Satışçı',
}

/** Orders waiting for approval: the menu counts them and two screens show them. */
export const usePendingOrders = () => useOutletContext<Load<PurchaseOrder[]>>()

export function Shell() {
  const user = useSession()!
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  const shown = useRef(pathname)
  const pending = useLoad(
    () => getAll<PurchaseOrder>('/api/purchase-orders?status=PendingApproval'),
    pathname,
  )
  const count = pending.data?.length ?? 0

  // A link leaves the focus on something that is gone. The new screen gets it, as after a page load.
  useEffect(() => {
    if (shown.current !== pathname) main.current?.focus({ preventScroll: true })
    shown.current = pathname
  }, [pathname])

  return (
    <>
      <a className="skip" href="#icerik" onClick={(e) => { e.preventDefault(); main.current?.focus() }}>İçeriğe geç</a>
      <header>
        <Link className="logo" to="/"><span>Restockline</span></Link>
        <nav aria-label="Ekranlar">
          <NavLink to="/stok"><StockIcon />Stok</NavLink>
          <NavLink to="/onay">
            <ApprovalIcon />
            <span className="wide">Satın alma onayı</span>
            <span className="narrow">Onay</span>
            {count > 0 && <b className="badge" aria-label={`${count} bekleyen`}>{count}</b>}
          </NavLink>
          <NavLink to="/fatura"><InvoiceIcon />Fatura</NavLink>
        </nav>
        <div className="who">
          {user.fullName}
          <span>{user.roles.map((role) => roleName[role]).join(', ')}</span>
        </div>
        <button className="link" onClick={signOut}>Çıkış</button>
      </header>
      <main id="icerik" ref={main} tabIndex={-1}>
        <div key={pathname} className="screen"><Outlet context={pending} /></div>
      </main>
      <ScrollRestoration />
    </>
  )
}
