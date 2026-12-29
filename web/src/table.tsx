import type { ReactNode } from 'react'

export interface Column<T> {
  header: string
  cell: (row: T) => ReactNode
  /** The column that names the row: on phones it becomes the row's heading. */
  heading?: boolean
  right?: boolean
  /** The content explains itself, so the header is only for screen readers. */
  quiet?: boolean
}

/**
 * A table on wide screens. On phones every row becomes a small block with its labels, so nothing has to be
 * scrolled sideways. That layout makes browsers forget the table semantics, hence the explicit roles.
 */
export function Table<T>({ columns, rows, id, rowClass }: {
  columns: Column<T>[]
  rows: T[]
  id: (row: T) => string | number
  rowClass?: (row: T) => string
}) {
  return (
    <table role="table">
      <thead role="rowgroup">
        <tr role="row">
          {columns.map((column) => (
            <th key={column.header} role="columnheader" className={column.right ? 'right' : ''}>
              {column.quiet ? <span className="hidden">{column.header}</span> : column.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup">
        {rows.map((row) => (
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
