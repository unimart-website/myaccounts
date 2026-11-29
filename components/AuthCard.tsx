import Link from 'next/link'
import type { ReactNode } from 'react'

export default function AuthCard({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <main className="auth-wrap">
      <div className="auth-card">
        <Link href="/" className="brand">Rising Ledger</Link>
        <h1>{title}</h1>
        {subtitle && <p className="hint" style={{ marginBottom: 20 }}>{subtitle}</p>}
        {children}
        {footer && <div className="auth-footer">{footer}</div>}
      </div>
    </main>
  )
}
