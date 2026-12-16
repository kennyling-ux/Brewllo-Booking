import { Suspense } from 'react'
import { connection } from 'next/server'
import { getMenu, getSettings } from '@/lib/data'
import { BookingProvider } from './flow'
import type { MenuLite } from '@/components/types'

export const metadata = { title: 'Book a night' }

export default async function BookLayout({ children }: { children: React.ReactNode }) {
  await connection()
  const [settings, menu] = await Promise.all([getSettings(), getMenu()])
  const lite: MenuLite[] = menu.map((m) => ({
    id: m.id, name: m.name, description: m.description, category: m.category, priceCents: m.priceCents,
    imageUrl: m.imageUrl, prepaid: m.prepaid, leadDays: m.leadDays, bookingTypes: m.bookingTypes,
  }))
  return (
    <Suspense>
      <BookingProvider settings={settings} menu={lite}>{children}</BookingProvider>
    </Suspense>
  )
}
