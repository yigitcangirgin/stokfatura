import { useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import type { Product } from './api/types'
import { t } from './language'
import { matches } from './lib/stock'

/** A search field with its results below. Enter adds the first one, the arrow keys walk through them. */
export function ProductPicker({ products, detail, none, field, onAdd }: {
  products: Product[]
  /** What helps to choose, in small print under the name. */
  detail: (product: Product) => string
  /** What to say when nothing matches. */
  none: string
  field: RefObject<HTMLInputElement | null>
  onAdd: (product: Product) => void
}) {
  const [search, setSearch] = useState('')
  const picker = useRef<HTMLDivElement>(null)
  const found = search.trim()
    ? products.filter((product) => product.isActive && matches(product, search)).slice(0, 8)
    : []

  const add = (product: Product) => {
    setSearch('')
    onAdd(product)
  }
  const walk = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      setSearch('')
      field.current?.focus()
    }
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    if (step === 0) return
    event.preventDefault()
    const stops = [...picker.current!.querySelectorAll<HTMLElement>('input, .results button')]
    stops[stops.indexOf(document.activeElement as HTMLElement) + step]?.focus()
  }

  return (
    <div className="picker" ref={picker} onKeyDown={walk}>
      <label className="field">
        {t('Ürün ekle', 'Add a product')}
        <input ref={field} type="search" placeholder={t('Ürün ya da kod ara', 'Search by product or code')} value={search}
          autoComplete="off" aria-describedby="picker-hint"
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && found[0]) { e.preventDefault(); add(found[0]) } }} />
      </label>
      <p className="hidden" id="picker-hint">{t('Enter ilk sonucu ekler, ok tuşları sonuçlarda gezer.', 'Enter adds the first result, the arrow keys move through the results.')}</p>
      {search.trim() && (
        <ul className="results">
          {found.map((product) => (
            <li key={product.id}>
              <button type="button" onClick={() => add(product)}>
                {product.name}
                <span>{detail(product)}</span>
              </button>
            </li>
          ))}
          {found.length === 0 && <li className="empty">{none}</li>}
        </ul>
      )}
    </div>
  )
}
