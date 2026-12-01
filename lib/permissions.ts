export const RESOURCES = [
  { key: 'vouchers', label: 'Vouchers and entries' },
  { key: 'accounts', label: 'Chart of accounts' },
  { key: 'reports', label: 'Reports' },
  { key: 'banking', label: 'Bank reconciliation' },
  { key: 'financial_years', label: 'Financial years' },
  { key: 'parties', label: 'Customers and suppliers' },
  { key: 'inventory', label: 'Products and stock' },
  { key: 'sales', label: 'Sales' },
  { key: 'purchases', label: 'Purchases' },
  { key: 'branches', label: 'Branches' },
  { key: 'team', label: 'Team' },
  { key: 'audit', label: 'Activity log' },
] as const

export const ACTIONS = ['view', 'create', 'edit', 'delete', 'approve', 'export', 'print'] as const

export type Access = {
  role: string
  is_owner: boolean
  permissions: Record<string, string[]>
  branch_ids: string[] | null
}

export function can(access: Access | null | undefined, resource: string, action: string): boolean {
  if (!access) return false
  if (access.is_owner) return true
  return (access.permissions[resource] ?? []).includes(action)
}
