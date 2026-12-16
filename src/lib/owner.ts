import 'server-only'
import { sql } from './db'
import { audit, getMenu, getSettings, type Booking, type Guest, type GuestItem, type Payment } from './data'
import { cancelBooking, UserError } from './bookings'
import { mergeSettings, type Settings } from './settings-schema'
import { formatWhen } from './time'
import { notifyOwners } from './notify'

// Owner-only operations. Every caller must have passed requireOwner().

export async function markArrived(bookingId: string, arrived: boolean) {
  await sql`update bookings set arrived_at = ${arrived ? new Date() : null} where id = ${bookingId} and status = 'confirmed'`
  await audit(bookingId, 'owner', arrived ? 'arrived' : 'arrival_undone')
}

/** No-show: releases the seats and gives the host a strike. Only after the grace period. */
export async function markNoShow(bookingId: string) {
  const s = await getSettings()
  const [b] = await sql<Booking[]>`select * from bookings where id = ${bookingId}`
  if (!b || b.status !== 'confirmed') throw new UserError('This booking is not active.')
  if (Date.now() < b.startsAt.getTime() + s.graceMinutes * 60_000) throw new UserError(`Wait until ${s.graceMinutes} minutes after the start time.`)
  await sql.begin(async (tx) => {
    await tx`update bookings set status = 'no_show' where id = ${b.id}`
    await tx`insert into customers (phone, name, strikes) values (${b.hostPhone}, ${b.hostName}, 1)
      on conflict (phone) do update set strikes = customers.strikes + 1`
  })
  await audit(b.id, 'owner', 'no_show')
}

export async function undoNoShow(bookingId: string) {
  const [b] = await sql<Booking[]>`select * from bookings where id = ${bookingId}`
  if (!b || b.status !== 'no_show') return
  await sql.begin(async (tx) => {
    await tx`update bookings set status = 'confirmed' where id = ${b.id}`
    await tx`update customers set strikes = greatest(strikes - 1, 0) where phone = ${b.hostPhone}`
  })
  await audit(b.id, 'owner', 'no_show_undone')
}

export async function completeBooking(bookingId: string) {
  await sql`update bookings set status = 'completed' where id = ${bookingId} and status = 'confirmed'`
  await audit(bookingId, 'owner', 'completed')
}

// ---------------------------------------------------------------------------
// Counter
// ---------------------------------------------------------------------------
export type GuestBill = { guest: Guest; items: GuestItem[]; dueCents: number; prepaidCents: number }

export function counterBill(guests: Guest[], items: GuestItem[], payments: Payment[]) {
  const people = guests.filter((g) => g.status === 'joined' || g.status === 'ordered' || items.some((i) => i.guestId === g.id && i.addedAtCounter))
  const bills: GuestBill[] = people.map((g) => {
    const mine = items.filter((i) => i.guestId === g.id)
    return {
      guest: g,
      items: mine,
      dueCents: mine.filter((i) => !i.prepaid).reduce((t, i) => t + i.unitPriceCents * i.qty, 0),
      prepaidCents: mine.filter((i) => i.prepaid).reduce((t, i) => t + i.unitPriceCents * i.qty, 0),
    }
  })
  const done = payments.filter((p) => p.status === 'completed')
  // Drink credit and group-order prepay were paid online and come off the counter total.
  const onlineCreditCents = done.reduce((t, p) => t + (p.breakdown.drinkCreditCents ?? 0) + (p.breakdown.groupOrderCents ?? 0), 0) -
    done.reduce((t, p) => t + (p.kind === 'drink_credit' || p.kind === 'group_order' ? p.refundedCents : 0), 0)
  const totalCents = bills.reduce((t, b) => t + b.dueCents, 0)
  const paidCents = bills.reduce((t, b) => t + (b.guest.paidAt ? b.guest.paidCents ?? b.dueCents : 0), 0)
  return { bills, totalCents, onlineCreditCents: Math.max(0, onlineCreditCents), paidCents, dueCents: Math.max(0, totalCents - onlineCreditCents - paidCents) }
}

export async function addCounterItem(bookingId: string, guestId: string, menuItemId: string, qty: number) {
  const menu = await getMenu(true)
  const item = menu.find((m) => m.id === menuItemId)
  if (!item) throw new UserError('Item not found.')
  const n = Math.max(1, Math.min(50, Math.floor(qty) || 1))
  const [g] = await sql<Guest[]>`select * from booking_guests where id = ${guestId} and booking_id = ${bookingId}`
  if (!g) throw new UserError('Guest not found.')
  await sql`insert into guest_items (booking_id, guest_id, menu_item_id, name, unit_price_cents, qty, prepaid, added_at_counter)
    values (${bookingId}, ${guestId}, ${item.id}, ${item.name}, ${item.priceCents}, ${n}, false, true)`
  await sql`update booking_guests set paid_at = null where id = ${guestId}`
}

export async function addWalkInGuest(bookingId: string, name: string) {
  const { personalToken } = await import('./tokens')
  const clean = name.trim().slice(0, 60) || 'Guest'
  await sql`insert into booking_guests (booking_id, role, name, token, added_by_host) values (${bookingId}, 'guest', ${clean}, ${personalToken()}, true)`
}

export async function removeItem(itemId: string) {
  await sql`delete from guest_items where id = ${itemId} and not prepaid`
}

export async function markGuestPaid(guestId: string, paid: boolean) {
  if (!paid) {
    await sql`update booking_guests set paid_at = null, paid_cents = null where id = ${guestId}`
    return
  }
  await sql`update booking_guests g set paid_at = now(), paid_cents = (
      select coalesce(sum(unit_price_cents * qty), 0) from guest_items i where i.guest_id = g.id and not i.prepaid)
    where id = ${guestId}`
}

export async function markBookingPaid(bookingId: string) {
  await sql`update booking_guests g set paid_at = now(), paid_cents = (
      select coalesce(sum(unit_price_cents * qty), 0) from guest_items i where i.guest_id = g.id and not i.prepaid)
    where booking_id = ${bookingId} and paid_at is null`
  await audit(bookingId, 'owner', 'paid_at_counter')
}

// ---------------------------------------------------------------------------
// Nights, settings, strikes, menu
// ---------------------------------------------------------------------------
export async function closeNight(night: string, reason: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(night)) throw new UserError('Pick a date.')
  await sql`insert into blackout_dates (night, reason) values (${night}, ${reason || 'Closed'})
    on conflict (night) do update set reason = excluded.reason`
  const rows = await sql<{ id: string }[]>`select id from bookings where night = ${night} and status in ('confirmed', 'pending_payment')`
  let n = 0
  for (const r of rows) {
    try {
      await cancelBooking(r.id, 'brewllo', reason ? `Brewllo is closed that night: ${reason}.` : 'Brewllo is closed that night.')
      n++
    } catch (e) {
      console.error(e)
    }
  }
  await notifyOwners(`Closed ${night}${reason ? ` (${reason})` : ''}. ${n} booking(s) cancelled and refunded in full.`)
  return n
}

export async function reopenNight(night: string) {
  await sql`delete from blackout_dates where night = ${night}`
}

export async function saveSettings(patch: Partial<Settings>) {
  const [row] = await sql<{ data: Settings }[]>`select data from settings where id = 1`
  const next = mergeSettings({ ...mergeSettings(row?.data ?? {}), ...patch })
  if (next.totalSeats < 1 || next.slotMinutes < 5 || next.seatingMinutes < 15) throw new UserError('Please check the numbers.')
  await sql`update settings set data = ${sql.json(next as never)}, updated_at = now() where id = 1`
}

export async function clearStrike(phone: string, all = false) {
  await sql`update customers set strikes = ${all ? 0 : sql`greatest(strikes - 1, 0)`} where phone = ${phone}`
}

export type MenuInput = {
  id?: string
  name: string
  description?: string
  category: string
  priceCents: number
  imageUrl?: string
  bookingTypes: string[]
  prepaid: boolean
  leadDays: number
  hidden: boolean
  sort: number
}

export async function saveMenuItem(m: MenuInput) {
  if (!m.name.trim()) throw new UserError('Name the item.')
  if (!Number.isFinite(m.priceCents) || m.priceCents < 0) throw new UserError('Check the price.')
  const types = m.bookingTypes.filter((t) => ['table', 'group', 'catering'].includes(t))
  if (!types.length) throw new UserError('Choose at least one booking type.')
  const vals = {
    name: m.name.trim().slice(0, 80),
    description: m.description?.trim().slice(0, 300) || null,
    category: m.category.trim().slice(0, 40) || 'Other',
    priceCents: Math.round(m.priceCents),
    imageUrl: m.imageUrl?.trim() || null,
    bookingTypes: types,
    prepaid: m.prepaid,
    leadDays: Math.max(0, Math.floor(m.leadDays) || 0),
    hidden: m.hidden,
    sort: Math.floor(m.sort) || 0,
  }
  if (m.id) {
    await sql`update menu_items set name = ${vals.name}, description = ${vals.description}, category = ${vals.category},
      price_cents = ${vals.priceCents}, image_url = ${vals.imageUrl}, booking_types = ${vals.bookingTypes}, prepaid = ${vals.prepaid},
      lead_days = ${vals.leadDays}, hidden = ${vals.hidden}, sort = ${vals.sort} where id = ${m.id}`
  } else {
    await sql`insert into menu_items (name, description, category, price_cents, image_url, booking_types, prepaid, lead_days, hidden, sort)
      values (${vals.name}, ${vals.description}, ${vals.category}, ${vals.priceCents}, ${vals.imageUrl}, ${vals.bookingTypes}, ${vals.prepaid}, ${vals.leadDays}, ${vals.hidden}, ${vals.sort})`
  }
}

export async function moveMenuItem(id: string, dir: -1 | 1) {
  const items = await sql<{ id: string; category: string; sort: number }[]>`select id, category, sort from menu_items order by category, sort, name`
  const me = items.find((i) => i.id === id)
  if (!me) return
  const same = items.filter((i) => i.category === me.category)
  const idx = same.findIndex((i) => i.id === id)
  const other = same[idx + dir]
  if (!other) return
  // Renumber the category so swaps are stable even when sorts collide.
  const order = same.map((i) => i.id)
  ;[order[idx], order[idx + dir]] = [order[idx + dir], order[idx]]
  await sql.begin(async (tx) => {
    for (let i = 0; i < order.length; i++) await tx`update menu_items set sort = ${(i + 1) * 10} where id = ${order[i]}`
  })
}

export function describeForOwners(b: Booking) {
  return `${b.hostName} · ${formatWhen(b.startsAt)} · ${b.code}`
}
