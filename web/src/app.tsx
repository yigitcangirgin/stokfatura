import { Link, Navigate, Outlet, type RouteObject } from 'react-router'
import { useSession } from './api/session'
import { Crash } from './crash'
import { homeFor } from './home'
import { Approvals } from './screens/approvals'
import { InvoiceDetail } from './screens/invoice-detail'
import { Invoices } from './screens/invoices'
import { Login } from './screens/login'
import { NewInvoice } from './screens/new-invoice'
import { Stock } from './screens/stock'
import { Shell } from './shell'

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
