'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

export default function AdminNav({ items }: { items: { href: string; label: string }[] }) {
  const pathname = usePathname()
  const active = items
    .map((i) => i.href)
    .filter((href) => pathname === href || pathname.startsWith(href + '/'))
    .sort((a, b) => b.length - a.length)[0]

  return (
    <nav className="sidenav" aria-label="Admin navigation">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className={item.href === active ? 'active' : undefined}
          aria-current={item.href === active ? 'page' : undefined}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  )
}
