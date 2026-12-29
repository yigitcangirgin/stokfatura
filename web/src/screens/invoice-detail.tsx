import { Link, useLocation, useParams } from 'react-router'
import { get } from '../api/client'
import type { Invoice } from '../api/types'
import { Done, LoadStatus, PdfButton } from '../components'
import { date, money, quantity, unitName } from '../lib/format'
import { useLoad } from '../lib/useLoad'
import { Table } from '../table'
import { Status } from './invoices'

export function InvoiceDetail() {
  const { id = '' } = useParams()
  const justIssued = useLocation().state === 'issued'
  const load = useLoad(() => get<Invoice>(`/api/invoices/${encodeURIComponent(id)}`), id)
  const invoice = load.data

  return (
    <div className="document">
      <title>{`${invoice?.number ?? 'Fatura'} | Restockline`}</title>
      <p><Link className="back" to="/fatura">Faturalar</Link></p>
      <div className="heading">
        <h1>{invoice?.number ?? 'Fatura'}</h1>
        {invoice && <PdfButton id={invoice.id} number={invoice.number} />}
      </div>
      <LoadStatus loads={[load]} bars={10} />
      {justIssued && invoice && <Done>Fatura kesildi, stok düşüldü.</Done>}
      {invoice && (
        <article className="card sheet" aria-label={`Fatura ${invoice.number}`}>
          {invoice.status === 'Cancelled' && (
            <p className="info">
              <b>Bu fatura iptal edildi.</b>{invoice.cancelledAt && ` İptal tarihi: ${date(invoice.cancelledAt)}.`}
            </p>
          )}
          <dl className="parties">
            <div><dt>Müşteri</dt><dd>{invoice.customerTitle}</dd></div>
            <div><dt>Fatura no</dt><dd>{invoice.number}</dd></div>
            <div><dt>Düzenlenme tarihi</dt><dd>{date(invoice.issuedAt)}</dd></div>
            <div><dt>Durum</dt><dd><Status of={invoice} /></dd></div>
          </dl>
          <Table rows={invoice.lines.map((line, i) => ({ ...line, i }))} id={(line) => line.i} columns={[
            { header: 'Ürün', heading: true, cell: (line) => line.description },
            { header: 'Miktar', right: true, cell: (line) => `${quantity(line.quantity)} ${unitName[line.unit]}` },
            { header: 'Fiyat', right: true, cell: (line) => money(line.unitPrice) },
            { header: 'İndirim', right: true, cell: (line) => (line.discountPercent > 0 ? `%${quantity(line.discountPercent)}` : <span className="mute">–</span>) },
            { header: 'KDV', right: true, cell: (line) => `%${line.vatRate}` },
            { header: 'Net', right: true, cell: (line) => <b>{money(line.netAmount)}</b> },
          ]} />
          <section className="totals" aria-label="Toplamlar">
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
      <p className="sum"><span>Net toplam</span><b>{money(net)}</b></p>
      {rates.map((r) => (
        <p key={r.rate} className="sum"><span>KDV %{r.rate} <small>matrah {money(r.net)}</small></span><b>{money(r.vat)}</b></p>
      ))}
      <p className="sum grand"><span>Genel toplam</span><b>{money(grand)} TL</b></p>
    </>
  )
}
