import { LazyMotion, MotionConfig } from 'motion/react'
import * as m from 'motion/react-m'
import { useEffect, useRef, type ReactNode } from 'react'
import { Link, NavLink, Outlet, ScrollRestoration, useLocation, useOutletContext } from 'react-router'
import { getAll } from './api/client'
import { signOut, useSession } from './api/session'
import type { PurchaseOrder, Role } from './api/types'
import { ApprovalIcon, InvoiceIcon, OrderIcon, OverviewIcon, StockIcon } from './icons'
import { LanguageButton, t, useLanguage, type Text } from './language'
import { useLoad, type Load } from './lib/useLoad'
import { ThemeButton } from './theme'

const motion = () => import('./motion').then((file) => file.default)

const roleName: Record<Role, Text> = {
  Admin: ['Yönetici', 'Administrator'],
  Purchasing: ['Satın almacı', 'Purchaser'],
  Approver: ['Onaylayan', 'Approver'],
  Warehouse: ['Depocu', 'Warehouse'],
  Sales: ['Satışçı', 'Sales'],
}

/** Orders waiting for approval: the menu counts them and two screens show them. */
export const usePendingOrders = () => useOutletContext<Load<PurchaseOrder[]>>()

/** The mark of the open screen slides from one menu item to the next. */
const Tab = ({ to, children }: { to: string; children: ReactNode }) => (
  <NavLink to={to}>
    {({ isActive }) => (
      <>
        {isActive && <m.i className="mark" layoutId="open-screen" layoutDependency={to} transition={{ type: 'spring', duration: 0.4, bounce: 0.12 }} />}
        {children}
      </>
    )}
  </NavLink>
)

export function Shell() {
  useLanguage()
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
    <LazyMotion features={motion} strict>
      <MotionConfig reducedMotion="user">
      <a className="skip" href="#icerik" onClick={(e) => { e.preventDefault(); main.current?.focus() }}>{t('İçeriğe geç', 'Skip to content')}</a>
      <header>
        <Link className="logo" to="/"><span>Restockline</span></Link>
        <nav aria-label={t('Ekranlar', 'Screens')}>
          <Tab to="/ozet"><OverviewIcon /><span>{t('Özet', 'Overview')}</span></Tab>
          <Tab to="/stok"><StockIcon /><span>{t('Stok', 'Stock')}</span></Tab>
          <Tab to="/siparis"><OrderIcon /><span>{t('Sipariş', 'Orders')}</span></Tab>
          <Tab to="/onay">
            <ApprovalIcon />
            <span className="wide">{t('Satın alma onayı', 'Purchase approval')}</span>
            <span className="narrow">{t('Onay', 'Approval')}</span>
            {count > 0 && <b className="badge" aria-label={t(`${count} bekleyen`, `${count} waiting`)}>{count}</b>}
          </Tab>
          <Tab to="/fatura"><InvoiceIcon /><span>{t('Fatura', 'Invoices')}</span></Tab>
        </nav>
        <div className="who">
          {user.fullName}
          <span>{user.roles.map((role) => t(...roleName[role])).join(', ')}</span>
        </div>
        <LanguageButton />
        <ThemeButton />
        <button className="link" onClick={signOut}>{t('Çıkış', 'Sign out')}</button>
      </header>
      <main id="icerik" ref={main} tabIndex={-1}>
        <div key={pathname} className="screen"><Outlet context={pending} /></div>
      </main>
      <ScrollRestoration />
      </MotionConfig>
    </LazyMotion>
  )
}
