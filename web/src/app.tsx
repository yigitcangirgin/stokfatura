import { lazy, Suspense } from 'react'
import { Link, Navigate, Outlet, type RouteObject } from 'react-router'
import { useSession } from './api/session'
import { Loading } from './components'
import { Crash } from './crash'
import { homeFor } from './home'
import { Approvals } from './screens/approvals'
import { InvoiceDetail } from './screens/invoice-detail'
import { Invoices } from './screens/invoices'
import { Login } from './screens/login'
import { NewInvoice } from './screens/new-invoice'
import { Stock } from './screens/stock'
import { Shell } from './shell'

/** Brings the chart code with it, which daily work on the other screens does not need. */
const Overview = lazy(() => import('./screens/overview').then(({ Overview }) => ({ default: Overview })))

function SignedIn() {
  return useSession() ? <Outlet /> : <Navigate to="/giris" replace />
}

function Home() {
  return <Navigate to={homeFor(useSession()!)} replace />
}

function NotFound() {
  return (
    <>
      <h1>Bu sayfa yok</h1>
      <p><Link to="/">Ana sayfaya dön</Link></p>
    </>
  )
}

export const routes: RouteObject[] = [
  { path: '/giris', element: <Login />, errorElement: <Crash /> },
  {
    errorElement: <Crash />,
    element: <SignedIn />,
    children: [
      { path: '/', element: <Home /> },
      {
        element: <Shell />,
        children: [
          { path: '/ozet', element: <Suspense fallback={<Loading bars={9} />}><Overview /></Suspense> },
          { path: '/stok', element: <Stock /> },
          { path: '/onay', element: <Approvals /> },
          { path: '/fatura', element: <Invoices /> },
          { path: '/fatura/yeni', element: <NewInvoice /> },
          { path: '/fatura/:id', element: <InvoiceDetail /> },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
]
