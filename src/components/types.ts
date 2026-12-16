import type { BookingType } from '@/lib/settings-schema'

// Client-safe shapes passed from server components.
export type MenuLite = {
  id: string
  name: string
  description: string | null
  category: string
  priceCents: number
  imageUrl: string | null
  prepaid: boolean
  leadDays: number
  bookingTypes: BookingType[]
}

export type Cart = Record<string, number>

export const cartLines = (cart: Cart) =>
  Object.entries(cart).filter(([, q]) => q > 0).map(([menuItemId, qty]) => ({ menuItemId, qty }))

export const cartTotal = (cart: Cart, menu: MenuLite[]) =>
  menu.reduce((t, m) => t + (cart[m.id] ?? 0) * m.priceCents, 0)

export const cartCount = (cart: Cart) => Object.values(cart).reduce((t, q) => t + q, 0)

export type ActionResult = { ok: true; url?: string; message?: string } | { ok: false; error: string; code?: string }
