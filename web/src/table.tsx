import { useState, type ReactNode } from 'react'

export interface Column<T> {
  header: string
  cell: (row: T) => ReactNode
  /** The column that names the row: on phones it becomes the row's heading. */
  heading?: boolean
  right?: boolean
  /** The content explains itself, so the header is only for screen readers. */
  quiet?: boolean
  /** Makes the header a sort button. Only for tables that hold the complete list, never for one page of it. */
  sort?: (row: T) => string | number
}

interface Sorting {
  /** Its index, because the header text depends on the language. */
  column: number
  descending: boolean
}

function sorted<T>(rows: T[], columns: Column<T>[], { column, descending }: Sorting) {
  const value = columns[column]?.sort
  if (!value) return rows
  const compare = (a: string | number, b: string | number) => {
    if (typeof a === 'string' || typeof b === 'string') return String(a).localeCompare(String(b), 'tr')
    // Not a subtraction: rows without a line are Infinity, and Infinity - Infinity is NaN.
    return a === b ? 0 : a < b ? -1 : 1
  }
  return rows.toSorted((a, b) => (descending ? -1 : 1) * compare(value(a), value(b)))
}

/**
 * A table on wide screens. On phones every row becomes a small block with its labels, so nothing has to be
 * scrolled sideways. That layout makes browsers forget the table semantics, hence the explicit roles.
 */
export function Table<T>({ columns, rows, id, rowClass, className, sortedBy = '', label }: {
  columns: Column<T>[]
  rows: T[]
  id: (row: T) => string | number
  rowClass?: (row: T) => string
  /** Names a phone layout in styles.css, for lists that need less room than labelled blocks. */
  className?: string
  label?: string
  /** Header of the column that is sorted at first. */
  sortedBy?: string
}) {
  const [sorting, setSorting] = useState<Sorting>(() => ({ column: columns.findIndex(({ header }) => header === sortedBy), descending: false }))
  return (
    <table role="table" className={className} aria-label={label}>
      <thead role="rowgroup">
        <tr role="row">
          {columns.map(({ header, right, quiet, sort }, column) => {
            const active = sorting.column === column
            const direction = !sort ? undefined : !active ? 'none' : sorting.descending ? 'descending' : 'ascending'
            return (
              <th key={header} role="columnheader" className={right ? 'right' : ''} aria-sort={direction}>
                {quiet ? <span className="hidden">{header}</span> : !sort ? header : (
                  <button className="sort" onClick={() => setSorting({ column, descending: active && !sorting.descending })}>
                    {header}
                  </button>
                )}
              </th>
            )
          })}
        </tr>
      </thead>
      <tbody role="rowgroup">
        {sorted(rows, columns, sorting).map((row) => (
          <tr key={id(row)} role="row" className={rowClass?.(row) ?? ''}>
            {columns.map((column) => (
              <td key={column.header} role="cell" data-label={column.quiet || column.heading ? undefined : column.header}
                className={[column.right && 'right', column.heading && 'row-title'].filter(Boolean).join(' ')}>
                {column.cell(row)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
