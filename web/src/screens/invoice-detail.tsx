import { Link, useLocation, useParams } from 'react-router'
import { get } from '../api/client'
import type { Invoice } from '../api/types'
import { LoadStatus, PdfButton } from '../components'
import { date, money, quantity, unitName } from '../lib/format'
import { useLoad } from '../lib/useLoad'
import { statusName } from './invoices'

export function InvoiceDetail() {
  const { id = '' } = useParams()
  const justIssued = useLocation().state === 'issued'
  const load = useLoad(() => get<Invoice>(`/api/invoices/${encodeURIComponent(id)}`), id)
  const invoice = load.data

  return (
    <>
      <title>Fatura | Restockline</title>
      <p><Link to="/fatura">Faturalar</Link></p>
      <h1>{invoice?.number ?? 'Fatura'}</h1>
      <LoadStatus loads={[load]} />
      {justIssued && invoice && <p className="done" role="status">Fatura kesildi, stok düşüldü.</p>}
      {invoice && (
        <div className="invoice">
          <section className="card pad">
            <h2>{invoice.customerTitle}</h2>
            <p className="mute">{date(invoice.issuedAt)}, {statusName[invoice.status]}</p>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Ürün</th><th className="right">Miktar</th><th className="right">Fiyat</th>
                    <th className="right">İndirim</th><th className="right">KDV</th><th className="right">Net</th>
                  </tr>
                </thead>
                <tbody>
                  {invoice.lines.map((line, i) => (
                    <tr key={i}>
                      <td>{line.description}</td>
                      <td className="right">{quantity(line.quantity)} {unitName[line.unit]}</td>
                      <td className="right">{money(line.unitPrice)}</td>
                      <td className="right">%{quantity(line.discountPercent)}</td>
                      <td className="right">%{line.vatRate}</td>
                      <td className="right"><b>{money(line.netAmount)}</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <aside className="card pad">
            <Summary net={invoice.netTotal} grand={invoice.grandTotal}
              rates={invoice.vatBreakdown.map((r) => ({ rate: r.rate, net: r.base, vat: r.vat }))} />
            <div className="actions"><PdfButton id={invoice.id} number={invoice.number} /></div>
          </aside>
        </div>
      )}
    </>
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
      <h2>Özet</h2>
      <p className="sum"><span>Net toplam</span><b>{money(net)}</b></p>
      {rates.map((r) => (
        <p key={r.rate} className="sum"><span>KDV %{r.rate} ({money(r.net)})</span><b>{money(r.vat)}</b></p>
      ))}
      <p className="sum grand"><span>Genel toplam</span><b>{money(grand)} TL</b></p>
    </>
  )
}
