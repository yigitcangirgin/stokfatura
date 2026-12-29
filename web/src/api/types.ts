export type Role = 'Admin' | 'Purchasing' | 'Warehouse' | 'Sales' | 'Approver'
export type Unit = 'Piece' | 'Kg' | 'Box'

export interface Session {
  accessToken: string
  expiresAt: string
  userId: number
  fullName: string
  roles: Role[]
}

export interface User {
  id: number
  email: string
  fullName: string
  isActive: boolean
  roles: Role[]
}

export interface Paged<T> {
  items: T[]
  page: number
  pageSize: number
  totalCount: number
}

export interface StockRow {
  productId: number
  sku: string
  name: string
  quantity: number
  criticalStockLevel: number
  isCritical: boolean
  isActive: boolean
}

export interface SalesReport {
  invoiceCount: number
  net: number
  byRate: { rate: number; base: number; vat: number }[]
}

export interface SalesGroupRow {
  key: string
  label: string
  invoiceCount: number
  net: number
}

export interface SupplierPurchaseRow {
  supplierId: number
  title: string
  orderCount: number
  total: number
}

export interface StockMovement {
  id: number
  type: 'PurchaseReceipt' | 'Sale' | 'InvoiceCancellation' | 'Adjustment'
  quantity: number
  sourceType: string | null
  sourceId: number | null
  reason: string | null
  createdAt: string
}

export interface AuditEntry {
  id: number
  entityType: string
  entityId: string
  action: 'Created' | 'Updated' | 'Deleted'
  /** JSON: the old and the new value of every field that changed. */
  changes: string
  userId: number | null
  timestamp: string
}

export interface Product {
  id: number
  sku: string
  name: string
  unit: Unit
  vatRate: number
  salesPrice: number
  criticalStockLevel: number
  isActive: boolean
  /** Sent back with a change, so that the API can refuse it when someone else was faster. */
  version: string
}

/** A customer or a supplier. */
export interface Party {
  id: number
  title: string
  taxNumber: string
  address: string
  email: string | null
  isActive: boolean
  version: string
}

export type PurchaseStatus =
  | 'Draft' | 'PendingApproval' | 'Approved' | 'Rejected' | 'Ordered' | 'PartiallyReceived' | 'Received' | 'Closed' | 'Cancelled'

export interface PurchaseOrder {
  id: number
  supplierId: number
  supplierTitle: string
  status: PurchaseStatus
  total: number
  createdByUserId: number
  createdByName: string
  approvedByName: string | null
  createdAt: string
  version: string
  lines: {
    productId: number
    sku: string
    name: string
    unit: Unit
    quantity: number
    unitCost: number
    receivedQuantity: number
  }[]
}

export interface Invoice {
  id: number
  number: string
  customerTitle: string
  issuedAt: string
  status: 'Issued' | 'Cancelled'
  cancelledAt?: string | null
  netTotal: number
  vatTotal: number
  grandTotal: number
  lines: {
    productId: number
    description: string
    unit: Unit
    quantity: number
    unitPrice: number
    discountPercent: number
    vatRate: number
    netAmount: number
  }[]
  vatBreakdown: { rate: number; base: number; vat: number }[]
}
