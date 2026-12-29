import { NavLink, Outlet, useLocation, useOutletContext } from 'react-router'
import { getAll } from './api/client'
import { signOut, useSession } from './api/session'
import type { PurchaseOrder, Role } from './api/types'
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
  const pending = useLoad(
    () => getAll<PurchaseOrder>('/api/purchase-orders?status=PendingApproval'),
    useLocation().pathname,
  )
  const count = pending.data?.length ?? 0

  return (
    <>
      <header>
        <span className="logo">Restockline</span>
        <nav aria-label="Ekranlar">
          <NavLink to="/stok">Stok</NavLink>
          <NavLink to="/onay">
            Satın alma onayı {count > 0 && <b className="badge" aria-label={`${count} bekleyen`}>{count}</b>}
          </NavLink>
          <NavLink to="/fatura">Fatura</NavLink>
        </nav>
        <div className="who">
          {user.fullName}
          <span>{user.roles.map((role) => roleName[role]).join(', ')}</span>
        </div>
        <button className="link" onClick={signOut}>Çıkış</button>
      </header>
      <main>
        <Outlet context={pending} />
      </main>
    </>
  )
}
