'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { IconCalendar, IconHome, IconMenu, IconPlus, IconSettings } from '@/components/icons'

const LINKS = [
  { href: '/admin', label: 'Tonight', icon: IconHome },
  { href: '/admin/calendar', label: 'Calendar', icon: IconCalendar },
  { href: '/admin/new', label: 'New', icon: IconPlus },
  { href: '/admin/menu', label: 'Menu', icon: IconMenu },
  { href: '/admin/settings', label: 'Settings', icon: IconSettings },
]

export function AdminNav() {
  const path = usePathname()
  return (
    <nav className="admin-nav" aria-label="Admin">
      {LINKS.map(({ href, label, icon: Icon }) => {
        const on = href === '/admin' ? path === '/admin' || path.startsWith('/admin/booking') : path.startsWith(href)
        return (
          <Link key={href} href={href} aria-current={on ? 'page' : undefined}>
            <Icon size={22} />
            {label}
          </Link>
        )
      })}
    </nav>
  )
}
