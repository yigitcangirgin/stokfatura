import { lazy, Suspense } from 'react'
import { Link, Navigate, Outlet, type RouteObject } from 'react-router'
import { useSession } from './api/session'
import { Loading } from './components'
import { Crash } from './crash'
import { homeFor } from './home'
import { t, useLanguage } from './language'
import { Account } from './screens/account'
import { Approvals } from './screens/approvals'
import { Audit } from './screens/audit'
import { InvoiceDetail } from './screens/invoice-detail'
import { Invoices } from './screens/invoices'
import { Login } from './screens/login'
import { NewInvoice } from './screens/new-invoice'
import { OrderDetail } from './screens/order-detail'
import { OrderForm } from './screens/order-form'
import { Orders } from './screens/orders'
import { Parties, PartyEditor } from './screens/parties'
import { ProductEditor, Products } from './screens/products'
import { Stock } from './screens/stock'
import { UserEditor, Users } from './screens/users'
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
  useLanguage()
  return (
    <>
      <h1>{t('Bu sayfa yok', 'This page does not exist')}</h1>
      <p><Link to="/">{t('Ana sayfaya dön', 'Go to the home page')}</Link></p>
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
          { path: '/siparis', element: <Orders /> },
          { path: '/siparis/yeni', element: <OrderForm key="new" /> },
          { path: '/siparis/:id', element: <OrderDetail /> },
          { path: '/siparis/:id/duzenle', element: <OrderForm key="edit" /> },
          { path: '/onay', element: <Approvals /> },
          { path: '/fatura', element: <Invoices /> },
          { path: '/fatura/yeni', element: <NewInvoice /> },
          { path: '/fatura/:id', element: <InvoiceDetail /> },
          { path: '/urun', element: <Products /> },
          { path: '/urun/yeni', element: <ProductEditor key="new" /> },
          { path: '/urun/:id', element: <ProductEditor key="edit" /> },
          { path: '/musteri', element: <Parties key="customer" kind="customer" /> },
          { path: '/musteri/yeni', element: <PartyEditor key="new-customer" kind="customer" /> },
          { path: '/musteri/:id', element: <PartyEditor key="edit-customer" kind="customer" /> },
          { path: '/tedarikci', element: <Parties key="supplier" kind="supplier" /> },
          { path: '/tedarikci/yeni', element: <PartyEditor key="new-supplier" kind="supplier" /> },
          { path: '/tedarikci/:id', element: <PartyEditor key="edit-supplier" kind="supplier" /> },
          { path: '/kullanici', element: <Users /> },
          { path: '/kullanici/yeni', element: <UserEditor key="new" /> },
          { path: '/kullanici/:id', element: <UserEditor key="edit" /> },
          { path: '/gecmis', element: <Audit /> },
          { path: '/hesap', element: <Account /> },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
]
