import type { Session } from './api/types'

/** The screen where this user's daily work is. */
export function homeFor({ roles }: Session): string {
  if (roles.includes('Admin')) return '/stok'
  if (roles.includes('Purchasing') || roles.includes('Approver')) return '/onay'
  return roles.includes('Sales') ? '/fatura' : '/stok'
}
