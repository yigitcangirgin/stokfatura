import { Link, useLocation, useParams } from 'react-router'
import { get } from '../api/client'
import type { Invoice } from '../api/types'
import { Done, LoadStatus, PdfButton } from '../components'
import { t, useLanguage } from '../language'
import { date, money, percent, quantity, unitName } from '../lib/format'
import { useLoad } from '../lib/useLoad'
import { Table } from '../table'
import { Status } from './invoices'

export function InvoiceDetail() {
  useLanguage()
  const { id = '' } = useParams()
  const justIssued = useLocation().state === 'issued'
  const load = useLoad(() => get<Invoice>(`/api/invoices/${encodeURIComponent(id)}`), id)
  const invoice = load.data

  return (
    <div className="document">
      <title>{`${invoice?.number ?? t('Fatura', 'Invoice')} | Restockline`}</title>
      <p><Link className="back" to="/fatura">{t('Faturalar', 'Invoices')}</Link></p>
      <div className="heading">
        <h1>{invoice?.number ?? t('Fatura', 'Invoice')}</h1>
        {invoice && <PdfButton id={invoice.id} number={invoice.number} />}
      </div>
      <LoadStatus loads={[load]} bars={10} />
      {justIssued && invoice && <Done>{t('Fatura kesildi, stok düşüldü.', 'Invoice issued and stock reduced.')}</Done>}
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
