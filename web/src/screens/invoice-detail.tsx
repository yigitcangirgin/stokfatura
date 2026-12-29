import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { get } from '../api/client'
import { hasRole, useSession } from '../api/session'
import type { Invoice } from '../api/types'
import { Confirm, Done, InvoiceFiles, LoadStatus, Problem } from '../components'
import { t, useLanguage, type Text } from '../language'
import { date, money, percent, quantity, unitName } from '../lib/format'
import { useChange } from '../lib/useChange'
import { useLoad } from '../lib/useLoad'
import { Table } from '../table'
import { Status } from './invoices'

const ISSUED: Text = ['Fatura kesildi, stok düşüldü.', 'Invoice issued and stock reduced.']

export function InvoiceDetail() {
  useLanguage()
  const { id = '' } = useParams()
  return <Document key={id} id={id} />
}

function Document({ id }: { id: string }) {
  const user = useSession()!
  const justIssued = useLocation().state === 'issued'
  const load = useLoad(() => get<Invoice>(`/api/invoices/${encodeURIComponent(id)}`), id)
  const { change, message, locked } = useChange(load, justIssued ? ISSUED : undefined)
  const [asking, setAsking] = useState(false)
  const invoice = load.data

  return (
    <div className="document">
      <title>{`${invoice?.number ?? t('Fatura', 'Invoice')} | Restockline`}</title>
      <p><Link className="back" to="/fatura">{t('Faturalar', 'Invoices')}</Link></p>
      <div className="heading">
        <h1>{invoice?.number ?? t('Fatura', 'Invoice')}</h1>
        {invoice && hasRole(user, 'Sales') && <InvoiceFiles id={invoice.id} number={invoice.number} />}
      </div>
      <LoadStatus loads={[load]} bars={10} />
      {message && invoice && (message.bad ? <Problem>{t(...message.text)}</Problem> : <Done>{t(...message.text)}</Done>)}
      {invoice && (
        <article className="card sheet" aria-label={t(`Fatura ${invoice.number}`, `Invoice ${invoice.number}`)}>
          {invoice.status === 'Cancelled' && (
            <p className="info">
              <b>{t('Bu fatura iptal edildi.', 'This invoice was cancelled.')}</b>{invoice.cancelledAt && t(` İptal tarihi: ${date(invoice.cancelledAt)}.`, ` Cancelled on ${date(invoice.cancelledAt)}.`)}
            </p>
          )}
          <dl className="parties">
            <div><dt>{t('Müşteri', 'Customer')}</dt><dd>{invoice.customerTitle}</dd></div>
            <div><dt>{t('Fatura no', 'Invoice no.')}</dt><dd>{invoice.number}</dd></div>
            <div><dt>{t('Düzenlenme tarihi', 'Issue date')}</dt><dd>{date(invoice.issuedAt)}</dd></div>
            <div><dt>{t('Durum', 'Status')}</dt><dd><Status of={invoice} /></dd></div>
          </dl>
          <Table rows={invoice.lines.map((line, i) => ({ ...line, i }))} id={(line) => line.i} columns={[
            { header: t('Ürün', 'Product'), heading: true, cell: (line) => line.description },
            { header: t('Miktar', 'Quantity'), right: true, cell: (line) => `${quantity(line.quantity)} ${unitName(line.unit)}` },
            { header: t('Fiyat', 'Price'), right: true, cell: (line) => money(line.unitPrice) },
            { header: t('İndirim', 'Discount'), right: true, cell: (line) => (line.discountPercent > 0 ? percent(line.discountPercent) : <span className="mute">–</span>) },
            { header: t('KDV', 'VAT'), right: true, cell: (line) => percent(line.vatRate) },
            { header: t('Net', 'Net'), right: true, cell: (line) => <b>{money(line.netAmount)}</b> },
          ]} />
          <section className="totals" aria-label={t('Toplamlar', 'Totals')}>
            <Summary net={invoice.netTotal} grand={invoice.grandTotal}
              rates={invoice.vatBreakdown.map((r) => ({ rate: r.rate, net: r.base, vat: r.vat }))} />
          </section>
        </article>
      )}
      {invoice?.status === 'Issued' && hasRole(user, 'Sales') && (
        <section className="card decide" aria-label={t('Fatura iptali', 'Invoice cancellation')}>
          <p className="mute">{t('Yanlış kesildiyse iptal et. Ürünler stoğa geri eklenir.', 'Cancel it if it was issued by mistake. The products go back to stock.')}</p>
          <div><button className="ghost" disabled={locked} onClick={() => setAsking(true)}>{t('Faturayı iptal et', 'Cancel invoice')}</button></div>
        </section>
      )}
      {asking && invoice && (
        <Confirm title={t('Fatura iptal edilsin mi?', 'Cancel this invoice?')}
          text={t(`${invoice.number} iptal edilir, ürünleri stoğa geri eklenir. Numara yeniden kullanılmaz. Bu geri alınamaz.`, `${invoice.number} is cancelled and its products go back to stock. The number is not used again. This cannot be undone.`)}
          stay={t('Vazgeç', 'Keep it')} go={t('Evet, iptal et', 'Yes, cancel it')} onStay={() => setAsking(false)}
          onGo={() => { setAsking(false); void change(`/api/invoices/${id}/cancel`, () => ['Fatura iptal edildi, ürünler stoğa geri eklendi.', 'The invoice was cancelled and its products are back in stock.']) }} />
      )}
    </div>
  )
}

/** Amounts in TL. */
export function Summary({ net, grand, rates }: {
  net: number
  grand: number
  rates: { rate: number; net: number; vat: number }[]
}) {
  return (
    <>
      <p className="sum"><span>{t('Net toplam', 'Net total')}</span><b>{money(net)}</b></p>
      {rates.map((r) => (
        <p key={r.rate} className="sum"><span>{t('KDV', 'VAT')} {percent(r.rate)} <small>{t('matrah', 'on')} {money(r.net)}</small></span><b>{money(r.vat)}</b></p>
      ))}
      <p className="sum grand"><span>{t('Genel toplam', 'Grand total')}</span><b>{money(grand)} TL</b></p>
    </>
  )
}
