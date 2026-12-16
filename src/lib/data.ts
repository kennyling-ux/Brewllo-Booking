import 'server-only'
import { cache } from 'react'
import { sql } from './db'
import { mergeSettings, type BookingType, type Settings } from './settings-schema'
import type { HeldBooking } from './rules'

export type BookingStatus = 'pending_payment' | 'confirmed' | 'cancelled' | 'expired' | 'completed' | 'no_show'

export type Booking = {
  id: string
  code: string
  type: BookingType
  status: BookingStatus
  night: string
  startsAt: Date
  endsAt: Date
  expectedHeadcount: number
  seatsHeld: number
  wholeSpace: boolean
  hostName: string
  hostPhone: string
  hostEmail: string | null
  occasion: string | null
  notes: string | null
  hostConfirmedAt: Date | null
  arrivedAt: Date | null
  holdExpiresAt: Date | null
  ordersClosedAt: Date | null
  convertedFromGroup: boolean
  payWholeBill: boolean
  requiresPrepay: 'drink_credit' | 'group_order' | null
  source: string | null
  createdBy: 'host' | 'admin'
  cancelledAt: Date | null
  cancelledBy: string | null
  cancelReason: string | null
  createdAt: Date
}

export type Guest = {
  id: string
  bookingId: string
  role: 'host' | 'guest'
  name: string
  phone: string | null
  email: string | null
  token: string
  status: 'joined' | 'ordered' | 'left' | 'removed'
  addedByHost: boolean
  paidAt: Date | null
  paidCents: number | null
  createdAt: Date
}

export type GuestItem = {
  id: string
  bookingId: string
  guestId: string
  menuItemId: string | null
  name: string
  unitPriceCents: number
  qty: number
  note: string | null
  prepaid: boolean
  addedAtCounter: boolean
}

export type MenuItem = {
  id: string
  name: string
  description: string | null
  category: string
  priceCents: number
  imageUrl: string | null
  bookingTypes: BookingType[]
  prepaid: boolean
  leadDays: number
  hidden: boolean
  sort: number
}

export type Payment = {
  id: string
  bookingId: string
  kind: 'catering' | 'cake' | 'drink_credit' | 'group_order' | 'mixed'
  amountCents: number
  status: 'pending' | 'completed' | 'failed' | 'expired'
  hitpayRequestId: string | null
  hitpayPaymentId: string | null
  checkoutUrl: string | null
  refundedCents: number
  breakdown: PaymentBreakdown
  createdAt: Date
  completedAt: Date | null
}

export type PaymentBreakdown = {
  cakeCents?: number
  cateringCents?: number
  drinkCreditCents?: number
  groupOrderCents?: number
  /** Items to add to the host's order once paid (prepaid items added after booking). */
  pendingItems?: { menuItemId: string; name: string; unitPriceCents: number; qty: number; leadDays: number }[]
  cakeLeadDays?: number
}

export const ACTIVE = ['confirmed', 'pending_payment'] as const
export const ACTIVE_GUEST = ['joined', 'ordered'] as const

export const getSettings = cache(async (): Promise<Settings> => {
  const rows = await sql<{ data: unknown }[]>`select data from settings where id = 1`
  return mergeSettings(rows[0]?.data ?? {})
})

export const getMenu = cache(async (includeHidden = false): Promise<MenuItem[]> => {
  return includeHidden
    ? sql<MenuItem[]>`select * from menu_items order by category, sort, name`
    : sql<MenuItem[]>`select * from menu_items where not hidden order by category, sort, name`
})

/** Bookings that hold seats right now, per night, for availability. */
export async function heldBookings(from: string, to: string): Promise<Map<string, HeldBooking[]>> {
  const rows = await sql<{ id: string; type: BookingType; night: string; startsAt: Date; endsAt: Date; seatsHeld: number }[]>`
    select id, type, night, starts_at, ends_at, seats_held from bookings
    where night between ${from} and ${to}
      and (status = 'confirmed' or (status = 'pending_payment' and hold_expires_at > now()))`
  const map = new Map<string, HeldBooking[]>()
  for (const r of rows) {
    const list = map.get(r.night) ?? []
    list.push({ id: r.id, type: r.type, startsAt: r.startsAt, endsAt: r.endsAt, seats: r.seatsHeld })
    map.set(r.night, list)
  }
  return map
}

export async function blackouts(from: string, to: string): Promise<Map<string, string>> {
  const rows = await sql<{ night: string; reason: string | null }[]>`
    select night, reason from blackout_dates where night between ${from} and ${to}`
  return new Map(rows.map((r) => [r.night, r.reason || 'Closed']))
}

export async function bookingById(id: string): Promise<Booking | null> {
  const [b] = await sql<Booking[]>`select * from bookings where id = ${id}`
  return b ?? null
}

export async function bookingByCode(code: string): Promise<Booking | null> {
  const [b] = await sql<Booking[]>`select * from bookings where code = ${code.toUpperCase()}`
  return b ?? null
}

export async function guestByToken(token: string): Promise<Guest | null> {
  if (!/^[A-Za-z0-9]{10,40}$/.test(token)) return null
  const [g] = await sql<Guest[]>`select * from booking_guests where token = ${token}`
  return g ?? null
}

export async function guestsOf(bookingId: string): Promise<Guest[]> {
  return sql<Guest[]>`select * from booking_guests where booking_id = ${bookingId} order by role = 'host' desc, created_at`
}

export async function itemsOf(bookingId: string): Promise<GuestItem[]> {
  return sql<GuestItem[]>`select * from guest_items where booking_id = ${bookingId} order by created_at`
}

export async function paymentsOf(bookingId: string): Promise<Payment[]> {
  return sql<Payment[]>`select * from payments where booking_id = ${bookingId} order by created_at`
}

export async function customerStrikes(phone: string): Promise<number> {
  const [c] = await sql<{ strikes: number }[]>`select strikes from customers where phone = ${phone}`
  return c?.strikes ?? 0
}

export async function audit(bookingId: string | null, actor: string, action: string, data?: Record<string, unknown>) {
  await sql`insert into audit_log (booking_id, actor, action, data) values (${bookingId}, ${actor}, ${action}, ${data ? sql.json(data as never) : null})`
}

/** Everything a booking page needs, loaded in parallel. */
export async function bookingBundle(bookingId: string) {
  const [booking, guests, items, payments] = await Promise.all([
    bookingById(bookingId),
    guestsOf(bookingId),
    itemsOf(bookingId),
    paymentsOf(bookingId),
  ])
  if (!booking) return null
  return { booking, guests, items, payments }
}

export type Bundle = NonNullable<Awaited<ReturnType<typeof bookingBundle>>>

export function headcount(guests: Guest[], items: GuestItem[]) {
  const active = guests.filter((g) => g.status === 'joined' || g.status === 'ordered')
  const ordered = active.filter((g) => items.some((i) => i.guestId === g.id))
  return { joined: active.length, ordered: ordered.length, active }
}
