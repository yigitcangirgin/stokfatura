import type { Role } from './api/types'
import type { Text } from './language'

export const roleName: Record<Role, Text> = {
  Admin: ['Yönetici', 'Administrator'],
  Purchasing: ['Satın almacı', 'Purchaser'],
  Approver: ['Onaylayan', 'Approver'],
  Warehouse: ['Depocu', 'Warehouse'],
  Sales: ['Satışçı', 'Sales'],
}
