export const ACCOUNTING_ROLES = ['owner', 'manager', 'accountant']

export const VOUCHER_TYPES = [
  { value: 'journal', label: 'Journal voucher', prefix: 'JV', hint: 'Any adjusting entry between accounts.' },
  { value: 'payment', label: 'Payment voucher', prefix: 'PV', hint: 'Money paid out. Debit the expense or supplier, credit Cash or Bank.' },
  { value: 'receipt', label: 'Receipt voucher', prefix: 'RV', hint: 'Money received. Debit Cash or Bank, credit the income or customer.' },
  { value: 'contra', label: 'Contra voucher', prefix: 'CV', hint: 'Transfer between cash and bank accounts.' },
  { value: 'sales', label: 'Sales voucher', prefix: 'SV', hint: 'Debit Accounts Receivable or Cash, credit Sales Revenue.' },
  { value: 'purchase', label: 'Purchase voucher', prefix: 'PUR', hint: 'Debit Inventory or an expense, credit Accounts Payable or Cash.' },
  { value: 'debit_note', label: 'Debit note', prefix: 'DN', hint: 'Adjustment that increases what a customer owes or reduces what you owe.' },
  { value: 'credit_note', label: 'Credit note', prefix: 'CN', hint: 'Adjustment that reduces what a customer owes or increases what you owe.' },
] as const

export function voucherLabel(type: string): string {
  return VOUCHER_TYPES.find((t) => t.value === type)?.label ?? type
}

export function formatVoucherNo(type: string, no: number): string {
  const prefix = VOUCHER_TYPES.find((t) => t.value === type)?.prefix ?? 'V'
  return `${prefix}-${String(no).padStart(5, '0')}`
}

export const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  asset: 'Asset',
  liability: 'Liability',
  equity: 'Equity',
  income: 'Income',
  expense: 'Expense',
}

export function formatInvoiceNo(kind: string, no: number): string {
  return `${kind === 'sale' ? 'SI' : 'PI'}-${String(no).padStart(5, '0')}`
}
