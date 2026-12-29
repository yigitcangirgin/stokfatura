import type { Session } from './api/types'

/** The screen where this user's daily work is. */
export function homeFor({ roles }: Session): string {
  if (roles.includes('Admin')) return '/ozet'
  if (roles.includes('Approver')) return '/onay'
  if (roles.includes('Purchasing')) return '/siparis'
  return roles.includes('Sales') ? '/fatura' : '/stok'
}
