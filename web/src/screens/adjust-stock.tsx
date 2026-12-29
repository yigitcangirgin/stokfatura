import { useState } from 'react'
import { ApiError, post } from '../api/client'
import type { StockRow } from '../api/types'
import { Choice } from '../choice'
import { Problem } from '../components'
import { t, type Text } from '../language'
import { quantity } from '../lib/format'
import { parseDecimal } from '../lib/invoice'
import { describe, isUnanswered } from '../lib/messages'
import { useSave } from '../lib/useSave'

const directions: Record<'out' | 'in', Text> = { out: ['Stoktan düş', 'Take out'], in: ['Stoğa ekle', 'Add'] }

/** Corrects a balance after a count or a loss. It sends the difference, so a sale made meanwhile still counts. */
export function AdjustStock({ row, unit, onSent, onDone }: {
  row: StockRow
  unit: string
  /** The balance may have changed, whatever the answer was. */
  onSent: () => void
  onDone: (message: Text) => void
}) {
  const [direction, setDirection] = useState<keyof typeof directions>('out')
  const [text, setText] = useState('')
  const [reason, setReason] = useState('')
  const { save, busy, error } = useSave((e) =>
    e instanceof ApiError && e.code === 'insufficient_stock' ? ['Düzeltilmedi. Stokta bu kadar kalmamış, son miktar yüklendi.', 'Nothing was corrected. There is not that much left, so the current quantity was loaded.']
    : isUnanswered(e) ? ['Yanıt gelmedi, stok düzeltilmiş olabilir. Yeniden kaydetmeden önce son hareketlere bak.', 'No answer came, so the stock may have been corrected. Check the recent movements before you save again.']
    : describe(e), true)

  const amount = parseDecimal(text, 3)
  const change = direction === 'in' ? amount ?? 0 : -(amount ?? 0)
  const after = Math.round((row.quantity + change) * 1000) / 1000
  const missing =
    !amount ? t('Miktarı 0’dan büyük yaz. Ondalık için virgül kullan.', 'Enter a quantity above 0. Use a dot for decimals.')
    : after < 0 ? t(`Stokta yalnızca ${quantity(row.quantity)} ${unit} var.`, `Only ${quantity(row.quantity)} ${unit} in stock.`)
    : reason.trim() === '' ? t('Nedenini yaz, örneğin sayım farkı.', 'Enter the reason, for example a stock count.')
    : null

  const send = () => save(async () => {
    try {
      await post('/api/stock/adjustments', { productId: row.productId, quantity: change, reason: reason.trim() })
    } finally {
      onSent()
    }
    setText('')
    setReason('')
    const signed = `${change > 0 ? '+' : ''}${quantity(change)} ${unit}`
    onDone([`${row.name} stoğu düzeltildi: ${signed}.`, `Stock of ${row.name} corrected: ${signed}.`])
  })

  return (
    <details className="card pad adjust">
      <summary>{t('Stoğu düzelt', 'Correct the stock')}</summary>
      <form onSubmit={(e) => { e.preventDefault(); if (!missing) void send() }}>
        <p className="mute">{t('Sayım farkı, kırık ya da kayıp ürün için. Neden, hareketlerde görünür.', 'For count differences, broken or lost goods. The reason shows in the movements.')}</p>
        <fieldset disabled={busy}>
          <Choice label={t('Düzeltmenin yönü', 'Direction of the correction')} options={directions} value={direction} onChange={setDirection} />
          <label className="field">
            {t('Miktar', 'Quantity')}{unit && ` (${unit})`}
            <input inputMode="decimal" autoComplete="off" value={text} aria-describedby="adjust-hint" aria-invalid={text !== '' && (!amount || after < 0)}
              onChange={(e) => setText(e.target.value)} />
          </label>
          <label className="field">{t('Neden', 'Reason')}<input value={reason} maxLength={200} autoComplete="off" onChange={(e) => setReason(e.target.value)} /></label>
        </fieldset>
        <div className="actions" aria-live="polite">
          {error && <Problem>{t(...error)}</Problem>}
          <button className="primary" disabled={missing !== null || busy} aria-describedby="adjust-hint">{busy ? t('Kaydediliyor…', 'Saving…') : t('Düzeltmeyi kaydet', 'Save correction')}</button>
          <p className="mute" id="adjust-hint">{missing ?? t(`Kaydedince stokta ${quantity(after)} ${unit} olur.`, `Leaves ${quantity(after)} ${unit} in stock.`)}</p>
        </div>
      </form>
    </details>
  )
}
