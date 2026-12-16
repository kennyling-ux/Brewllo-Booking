import type { Metadata, Viewport } from 'next'
import { connection } from 'next/server'
import { requireOwner } from '@/lib/auth'
import { env } from '@/lib/env'
import { AdminNav } from './nav'
import { InstallSW } from './ui'

export const metadata: Metadata = {
  title: { default: 'Admin', template: '%s · Brewllo admin' },
  manifest: '/admin/manifest.webmanifest',
  robots: { index: false },
  appleWebApp: { capable: true, title: 'Brewllo admin', statusBarStyle: 'black-translucent' },
}
export const viewport: Viewport = { themeColor: '#14100d' }

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await connection()
  await requireOwner()
  return (
    <>
      {env.adminDevBypass && <p className="notice amber" style={{ borderRadius: 0, justifyContent: 'center' }}>Dev mode: admin sign-in bypassed</p>}
      {children}
      <AdminNav />
      <InstallSW />
    </>
  )
}
