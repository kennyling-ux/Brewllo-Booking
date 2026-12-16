import 'server-only'
import { after } from 'next/server'
import { sql, type Tx } from './db'
import { env } from './env'
import {
  ACTIVE_GUEST,
  audit,
  blackouts,
  bookingBundle,
  customerStrikes,
  getMenu,
  getSettings,
  guestByToken,
  headcount,
  type Booking,
  type Guest,
  type MenuItem,
  type Payment,
  type PaymentBreakdown,
} from './data'
import { createPaymentRequest, refundPayment } from './hitpay'
import { messages, notifyOwners, send, describe } from './notify'
import { normalisePhone } from './phone'
import {
  cakeOrderedFromSupplier,
  cancellationOutcome,
  earliestStart,
  hostCanChange,
  itemLeadOk,
  ordersOpen,
  prepayRule,
  seatsNeeded,
  slotTimes,
  type RefundLine,
} from './rules'
import type { BookingType, Settings } from './settings-schema'
import { headcountLimits } from './settings-schema'
import { DAY, addDays, formatWhen, mytDate, mytInstant } from './time'
import { bookingCode, personalToken } from './tokens'
import { rm } from './money'

/** An error whose message is safe and useful to show the person. */
export class UserError extends Error {
  constructor(message: string, public code = 'invalid') {
    super(message)
  }
}

export type OrderLine = { menuItemId: string; qty: number; note?: string }

const TYPES: BookingType[] = ['table', 'group', 'catering']

function cleanText(v: unknown, max: number): string {
  return String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
}

function cleanEmail(v: unknown): string | null {
  const e = cleanText(v, 120).toLowerCase()
  if (!e) return null
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new UserError('Please check your email address.')
  return e
}

function seatRuleMessage(r: string, s: Settings) {
  if (r === 'group_taken') return `Another group has this night. We take ${s.group.perNight === 1 ? 'one group' : `${s.group.perNight} groups`} a night. Please pick another date.`
  return 'Those seats were just taken. Please pick another time.'
}

async function holdSeats(tx: Tx, s: Settings, b: { night: string; startsAt: Date; endsAt: Date; seats: number; isGroup: boolean; excludeId?: string }) {
  const [r] = await tx<{ result: string }[]>`
    select hold_seats(${b.night}::date, ${b.startsAt}, ${b.endsAt}, ${b.seats}, ${b.isGroup}, ${s.totalSeats}, ${s.group.perNight}, ${b.excludeId ?? null}::uuid) as result`
  if (r.result !== 'ok') throw new UserError(seatRuleMessage(r.result, s), r.result)
}

type ResolvedLine = { item: MenuItem; qty: number; note: string | null }

function resolveLines(
  lines: OrderLine[] | undefined,
  menu: MenuItem[],
  opts: { type: BookingType; startsAt: Date; now: Date; allowPrepaid: boolean; ignoreLead?: boolean },
): ResolvedLine[] {
  const byId = new Map(menu.map((m) => [m.id, m]))
  const merged = new Map<string, ResolvedLine>()
  for (const l of lines ?? []) {
    const item = byId.get(String(l.menuItemId))
    const qty = Math.floor(Number(l.qty))
    if (!item || item.hidden) throw new UserError('Part of your order is no longer on the menu. Please check it again.')
    if (!Number.isFinite(qty) || qty < 1 || qty > 50) throw new UserError('Please check the quantities in your order.')
    if (!item.bookingTypes.includes(opts.type)) throw new UserError(`${item.name} isn't available for this booking type.`)
    if (item.prepaid && !opts.allowPrepaid) throw new UserError(`${item.name} is paid online by the host.`)
    if (!opts.ignoreLead && !itemLeadOk(item.leadDays, opts.startsAt, opts.now))
      throw new UserError(`${item.name} needs ${item.leadDays} days' notice.`)
    const key = `${item.id}|${l.note ?? ''}`
    const prev = merged.get(key)
    merged.set(key, { item, qty: (prev?.qty ?? 0) + qty, note: cleanText(l.note, 140) || null })
  }
  return [...merged.values()]
}

const sum = (lines: ResolvedLine[], f: (l: ResolvedLine) => boolean) =>
  lines.filter(f).reduce((t, l) => t + l.item.priceCents * l.qty, 0)

async function newCode(tx: Tx): Promise<string> {
  for (let i = 0; i < 8; i++) {
    const code = bookingCode()
    const rows = await tx`select 1 from bookings where code = ${code}`
    if (!rows.length) return code
  }
  throw new Error('Could not allocate a booking code')
}

async function insertItems(tx: Tx, bookingId: string, guestId: string, lines: ResolvedLine[], extra: { counter?: boolean } = {}) {
  for (const l of lines) {
    await tx`insert into guest_items (booking_id, guest_id, menu_item_id, name, unit_price_cents, qty, note, prepaid, added_at_counter)
      values (${bookingId}, ${guestId}, ${l.item.id}, ${l.item.name}, ${l.item.priceCents}, ${l.qty}, ${l.note}, ${l.item.prepaid}, ${extra.counter ?? false})`
  }
}

async function phoneBookedThatNight(tx: Tx | typeof sql, phone: string, night: string, excludeBooking?: string) {
  const rows = await tx`
    select b.id from bookings b
    left join booking_guests g on g.booking_id = b.id and g.phone = ${phone} and g.status in ('joined', 'ordered')
    where b.night = ${night}
      and (b.status = 'confirmed' or (b.status = 'pending_payment' and b.hold_expires_at > now()))
      and (b.host_phone = ${phone} or g.id is not null)
      and (${excludeBooking ?? null}::uuid is null or b.id <> ${excludeBooking ?? null}::uuid)
    limit 1`
  return rows.length > 0
}

// ---------------------------------------------------------------------------
// Create a booking (host flow and owners' manual booking)
// ---------------------------------------------------------------------------
export type CreateInput = {
  type: string
  date: string
  time: string
  headcount: number
  wholeSpace?: boolean
  name: string
  phone: string
  email?: string
  occasion?: string
  notes?: string
  items?: OrderLine[]
  source?: string
  acceptedRules?: boolean
  admin?: boolean
}

export type CreateResult = { bookingId: string; hostToken: string; code: string; checkoutUrl: string | null }

export async function createBooking(input: CreateInput): Promise<CreateResult> {
  const s = await getSettings()
  const now = new Date()
  const type = input.type as BookingType
  if (!TYPES.includes(type)) throw new UserError('Please choose a booking type.')
  if (!input.admin && !input.acceptedRules) throw new UserError('Please accept the booking rules to continue.')
  const lim = headcountLimits(s, type)
  const count = Math.floor(Number(input.headcount))
  if (!Number.isFinite(count) || count < (input.admin ? 1 : lim.min) || count > (input.admin ? s.totalSeats : lim.max))
    throw new UserError(`${type === 'table' ? 'Tables' : type === 'group' ? 'Groups' : 'Catering'} are for ${lim.min} to ${lim.max} people.`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !/^\d{2}:\d{2}$/.test(input.time)) throw new UserError('Please pick a date and time.')
  if (!input.admin && !slotTimes(s, input.date).includes(input.time)) throw new UserError('That time is not available. Please pick another.')
  const startsAt = mytInstant(input.date, input.time)
  const endsAt = new Date(startsAt.getTime() + s.seatingMinutes * 60_000)
  if (!input.admin) {
    if (startsAt < earliestStart(s, type, now)) throw new UserError('That time is too soon for this booking type. Please pick a later date.')
    if (input.date > addDays(mytDate(now), s.bookingWindowDays)) throw new UserError('That date is too far ahead.')
    const bo = await blackouts(input.date, input.date)
    if (bo.has(input.date)) throw new UserError(`We're closed that night (${bo.get(input.date)}).`)
  }
  const name = cleanText(input.name, 60)
  if (name.length < 2) throw new UserError('Please enter your name.')
  const phone = normalisePhone(input.phone)
  if (!phone) throw new UserError('Please enter a valid phone number.')
  const email = cleanEmail(input.email)

  const menu = await getMenu()
  const lines = resolveLines(input.items, menu, { type, startsAt, now, allowPrepaid: !input.admin, ignoreLead: input.admin })
  if (!input.admin) {
    if (type === 'group' && !lines.some((l) => !l.item.prepaid)) throw new UserError('Groups order ahead: please pick your own food or drinks.')
    if (type === 'catering' && !lines.some((l) => !l.item.prepaid)) throw new UserError('Please choose your catering order.')
  }

  const strikes = await customerStrikes(phone)
  const rule = input.admin ? null : prepayRule(s, type, strikes)
  const breakdown: PaymentBreakdown = {
    cakeCents: sum(lines, (l) => l.item.prepaid),
    cateringCents: type === 'catering' ? sum(lines, (l) => !l.item.prepaid) : 0,
    drinkCreditCents: rule === 'drink_credit' ? s.strikes.drinkCreditCents * count : 0,
    cakeLeadDays: Math.max(0, ...lines.filter((l) => l.item.prepaid).map((l) => l.item.leadDays)),
  }
  const payCents = input.admin ? 0 : (breakdown.cakeCents ?? 0) + (breakdown.cateringCents ?? 0) + (breakdown.drinkCreditCents ?? 0)
  const wholeSpace = Boolean(input.wholeSpace && type === 'group' && s.group.allowWholeSpace)
  const seats = seatsNeeded(s, type, count, wholeSpace)
  const hostToken = personalToken()

  const result = await sql.begin(async (tx) => {
    await holdSeats(tx, s, { night: input.date, startsAt, endsAt, seats, isGroup: type === 'group' })
    if (await phoneBookedThatNight(tx, phone, input.date))
      throw new UserError('This phone number already has a booking that night. Use Find my booking to change it.', 'duplicate')
    const code = await newCode(tx)
    const status = payCents > 0 ? 'pending_payment' : 'confirmed'
    const holdUntil = payCents > 0 ? new Date(now.getTime() + s.paymentHoldMinutes * 60_000) : null
    const [b] = await tx<{ id: string }[]>`
      insert into bookings (code, type, status, night, starts_at, ends_at, expected_headcount, seats_held, whole_space,
        host_name, host_phone, host_email, occasion, notes, hold_expires_at, requires_prepay, source, created_by)
      values (${code}, ${type}, ${status}, ${input.date}, ${startsAt}, ${endsAt}, ${count}, ${seats}, ${wholeSpace},
        ${name}, ${phone}, ${email}, ${cleanText(input.occasion, 80) || null}, ${cleanText(input.notes, 500) || null},
        ${holdUntil}, ${rule}, ${cleanText(input.source, 120) || null}, ${input.admin ? 'admin' : 'host'})
      returning id`
    const [g] = await tx<{ id: string }[]>`
      insert into booking_guests (booking_id, role, name, phone, email, token, status)
      values (${b.id}, 'host', ${name}, ${phone}, ${email}, ${hostToken}, ${lines.length ? 'ordered' : 'joined'})
      returning id`
    await insertItems(tx, b.id, g.id, lines)
    await tx`insert into customers (phone, name, email) values (${phone}, ${name}, ${email})
      on conflict (phone) do update set name = excluded.name, email = coalesce(excluded.email, customers.email)`
    let paymentId: string | null = null
    if (payCents > 0) {
      const kinds = [breakdown.cakeCents && 'cake', breakdown.cateringCents && 'catering', breakdown.drinkCreditCents && 'drink_credit'].filter(Boolean)
      const kind = kinds.length === 1 ? kinds[0] : 'mixed'
      const [p] = await tx<{ id: string }[]>`
        insert into payments (booking_id, kind, amount_cents, breakdown) values (${b.id}, ${kind as string}, ${payCents}, ${tx.json(breakdown as never)}) returning id`
      paymentId = p.id
    }
    await tx`insert into audit_log (booking_id, actor, action, data) values (${b.id}, ${input.admin ? 'owner' : 'host'}, 'created', ${tx.json({ type, count, seats, payCents } as never)})`
    return { id: b.id, code, paymentId }
  })

  let checkoutUrl: string | null = null
  if (result.paymentId) {
    try {
      checkoutUrl = await startCheckout(result.paymentId, { name, email, phone, purpose: `Brewllo booking ${result.code}`, hostToken })
    } catch (e) {
      console.error(e)
      await sql`update bookings set status = 'expired' where id = ${result.id}`
      throw new UserError("We couldn't start the payment. Please try again in a moment.", 'payment')
    }
  } else {
    afterSafe(() => announceBooking(result.id))
  }
  return { bookingId: result.id, hostToken, code: result.code, checkoutUrl }
}

function afterSafe(fn: () => Promise<unknown>) {
  try {
    after(async () => {
      try {
        await fn()
      } catch (e) {
        console.error('after() task failed', e)
      }
    })
  } catch {
    // outside a request (scripts / tests): run now
    void fn().catch((e) => console.error(e))
  }
}

async function startCheckout(paymentId: string, who: { name: string; email: string | null; phone: string; purpose: string; hostToken: string }) {
  const [p] = await sql<Payment[]>`select * from payments where id = ${paymentId}`
  const redirectUrl = `${env.siteUrl}/pay/${p.id}?t=${who.hostToken}`
  const req = await createPaymentRequest({
    amountCents: p.amountCents,
    reference: p.id,
    name: who.name,
    email: who.email,
    phone: who.phone,
    purpose: who.purpose,
    redirectUrl,
    mockUrl: `${env.siteUrl}/pay/mock/${p.id}?t=${who.hostToken}`,
  })
  await sql`update payments set hitpay_request_id = ${req.id}, checkout_url = ${req.url} where id = ${p.id}`
  return req.url
}

/** Confirmation messages for a newly confirmed booking. */
async function announceBooking(bookingId: string) {
  const bundle = await bookingBundle(bookingId)
  if (!bundle) return
  const { booking: b, guests } = bundle
  const host = guests.find((g) => g.role === 'host')!
  await send(host, messages.bookingConfirmed(b, host), { bookingId: b.id, guestId: host.id, dedupeKey: `confirmed:${b.id}` })
  await notifyOwners(`New ${b.type}: ${b.hostName}, ${describe(b)}, ${formatWhen(b.startsAt)} (${b.code})${b.createdBy === 'admin' ? ' [manual]' : ''}`, `owners-new:${b.id}`)
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------
/** Mark a payment complete (from the signed webhook, or the test checkout). Safe to call twice. */
export async function completePayment(paymentId: string, hitpayPaymentId: string | null) {
  const s = await getSettings()
  const outcome = await sql.begin(async (tx) => {
    const [p] = await tx<Payment[]>`select * from payments where id = ${paymentId} for update`
    if (!p) return { kind: 'missing' as const }
    if (p.status === 'completed') return { kind: 'duplicate' as const }
    await tx`update payments set status = 'completed', completed_at = now(), hitpay_payment_id = ${hitpayPaymentId} where id = ${p.id}`
    const [b] = await tx<Booking[]>`select * from bookings where id = ${p.bookingId} for update`
    if (p.breakdown.pendingItems?.length) {
      const [host] = await tx<Guest[]>`select * from booking_guests where booking_id = ${b.id} and role = 'host'`
      for (const it of p.breakdown.pendingItems) {
        await tx`insert into guest_items (booking_id, guest_id, menu_item_id, name, unit_price_cents, qty, prepaid)
          values (${b.id}, ${host.id}, ${it.menuItemId}, ${it.name}, ${it.unitPriceCents}, ${it.qty}, true)`
      }
      await tx`update booking_guests set status = 'ordered' where id = ${host.id} and status = 'joined'`
    }
    if (b.status === 'pending_payment') {
      if (b.holdExpiresAt && b.holdExpiresAt > new Date()) {
        await tx`update bookings set status = 'confirmed', hold_expires_at = null where id = ${b.id}`
        return { kind: 'confirmed' as const, bookingId: b.id }
      }
      // Paid after the hold ran out: honour it if the seats are still free.
      const [r] = await tx<{ result: string }[]>`
        select hold_seats(${b.night}::date, ${b.startsAt}, ${b.endsAt}, ${b.seatsHeld}, ${b.type === 'group'}, ${s.totalSeats}, ${s.group.perNight}, ${b.id}::uuid) as result`
      if (r.result === 'ok' && b.startsAt > new Date()) {
        await tx`update bookings set status = 'confirmed', hold_expires_at = null where id = ${b.id}`
        return { kind: 'confirmed' as const, bookingId: b.id }
      }
      await tx`update bookings set status = 'expired' where id = ${b.id}`
      return { kind: 'refund' as const, bookingId: b.id, payment: { ...p, hitpayPaymentId } }
    }
    if (b.status === 'cancelled' || b.status === 'expired') return { kind: 'refund' as const, bookingId: b.id, payment: { ...p, hitpayPaymentId } }
    if (p.kind === 'group_order') await tx`update bookings set requires_prepay = null where id = ${b.id}`
    return { kind: 'extra' as const, bookingId: b.id }
  })

  if (outcome.kind === 'confirmed') {
    await audit(outcome.bookingId, 'hitpay', 'payment_completed', { paymentId })
    afterSafe(() => announceBooking(outcome.bookingId))
  } else if (outcome.kind === 'refund') {
    await audit(outcome.bookingId, 'system', 'late_payment_refund', { paymentId })
    await issueRefund(outcome.payment as Payment, outcome.payment.amountCents, 'Paid after the hold expired and the seats were taken', 'system')
    await notifyOwners(`Late payment auto-refunded for booking ${outcome.bookingId}`)
  } else if (outcome.kind === 'extra') {
    await audit(outcome.bookingId, 'hitpay', 'payment_completed', { paymentId })
  }
  return outcome.kind
}

async function issueRefund(p: Payment, cents: number, reason: string, actor: string) {
  if (cents <= 0) return
  const amount = Math.min(cents, p.amountCents - p.refundedCents)
  if (amount <= 0) return
  const [r] = await sql<{ id: string }[]>`
    insert into refunds (booking_id, payment_id, amount_cents, reason, created_by) values (${p.bookingId}, ${p.id}, ${amount}, ${reason}, ${actor}) returning id`
  try {
    if (!p.hitpayPaymentId) throw new Error('No HitPay payment id on record')
    const res = await refundPayment(p.hitpayPaymentId, amount)
    await sql`update refunds set status = 'succeeded', hitpay_refund_id = ${res.id} where id = ${r.id}`
    await sql`update payments set refunded_cents = refunded_cents + ${amount} where id = ${p.id}`
  } catch (e) {
    await sql`update refunds set status = 'failed', reason = ${`${reason} | ${String(e).slice(0, 300)}`} where id = ${r.id}`
    await notifyOwners(`Refund of ${rm(amount)} failed for booking ${p.bookingId}: please refund in HitPay. ${String(e).slice(0, 200)}`)
  }
}

/** Owners: refund any amount of a completed payment (goodwill override). */
export async function adminRefund(paymentId: string, cents: number, reason: string) {
  const [p] = await sql<Payment[]>`select * from payments where id = ${paymentId}`
  if (!p || p.status !== 'completed') throw new UserError('Only completed payments can be refunded.')
  if (cents <= 0 || cents > p.amountCents - p.refundedCents) throw new UserError('That amount is more than what is left to refund.')
  await issueRefund(p, cents, reason || 'Owner refund', 'owner')
  await audit(p.bookingId, 'owner', 'refund', { paymentId, cents, reason })
}

// ---------------------------------------------------------------------------
// Access helpers
// ---------------------------------------------------------------------------
export async function loadByToken(token: string) {
  const me = await guestByToken(token)
  if (!me) return null
  const bundle = await bookingBundle(me.bookingId)
  if (!bundle) return null
  return { me, ...bundle }
}

async function requireHost(token: string) {
  const ctx = await loadByToken(token)
  if (!ctx || ctx.me.role !== 'host') throw new UserError('Only the host can do that.', 'forbidden')
  return ctx
}

async function requireMember(token: string) {
  const ctx = await loadByToken(token)
  if (!ctx || (ctx.me.role === 'guest' && !ACTIVE_GUEST.includes(ctx.me.status as never)))
    throw new UserError("This link isn't active any more.", 'forbidden')
  return ctx
}

function requireLive(b: Booking) {
  if (b.status !== 'confirmed') throw new UserError('This booking is no longer active.', 'inactive')
}

/** Seats a booking needs: the host's expected headcount, or more if extra friends joined. */
async function resyncSeats(tx: Tx, bookingId: string) {
  await tx`
    update bookings b set seats_held = case when b.whole_space then b.seats_held
      else greatest(b.expected_headcount, (select count(*) from booking_guests g where g.booking_id = b.id and g.status in ('joined', 'ordered')))::int end
    where b.id = ${bookingId}`
}

// ---------------------------------------------------------------------------
// Invite: join, orders, leave
// ---------------------------------------------------------------------------
export async function joinBooking(code: string, input: { name: string; phone: string; email?: string }) {
  const s = await getSettings()
  const now = new Date()
  const [b] = await sql<Booking[]>`select * from bookings where code = ${code.toUpperCase()}`
  if (!b) throw new UserError('This invite link is not valid.', 'missing')
  requireLive(b)
  if (b.type === 'catering') throw new UserError('This booking is a catering order, so friends don\'t join online.')
  if (!ordersOpen(s, b.type, b.startsAt, now)) throw new UserError(`Joining has closed for this booking. Message ${b.hostName.split(' ')[0]} or Brewllo on WhatsApp.`, 'closed')
  const name = cleanText(input.name, 60)
  if (name.length < 2) throw new UserError('Please enter your name.')
  const phone = normalisePhone(input.phone)
  if (!phone) throw new UserError('Please enter a valid phone number.')
  const email = cleanEmail(input.email)

  const [existing] = await sql<Guest[]>`select * from booking_guests where booking_id = ${b.id} and phone = ${phone} and status in ('joined', 'ordered')`
  if (existing) {
    afterSafe(() => send(existing, messages.guestJoined(b, existing), { bookingId: b.id, guestId: existing.id }))
    throw new UserError("You've already joined this booking. We've sent your link to your WhatsApp.", 'already')
  }

  const token = personalToken()
  const guest = await sql.begin(async (tx) => {
    const [locked] = await tx<Booking[]>`select * from bookings where id = ${b.id} for update`
    requireLive(locked)
    if (await phoneBookedThatNight(tx, phone, b.night, b.id)) throw new UserError('This phone number is already in another booking that night.', 'duplicate')
    const [{ n }] = await tx<{ n: number }[]>`select count(*)::int as n from booking_guests where booking_id = ${b.id} and status in ('joined', 'ordered')`
    if (n + 1 > locked.seatsHeld) {
      if (locked.wholeSpace) throw new UserError(`This booking is full. Check with ${b.hostName.split(' ')[0]}.`, 'full')
      const max = headcountLimits(s, locked.type).max
      if (n + 1 > max) throw new UserError(`This booking is full. Check with ${b.hostName.split(' ')[0]}.`, 'full')
      try {
        await holdSeats(tx, s, { night: locked.night, startsAt: locked.startsAt, endsAt: locked.endsAt, seats: n + 1, isGroup: locked.type === 'group', excludeId: locked.id })
      } catch {
        throw new UserError(`The booking has reached ${locked.expectedHeadcount} people and the night is full. Check with ${b.hostName.split(' ')[0]}.`, 'full')
      }
      await tx`update bookings set seats_held = ${n + 1} where id = ${locked.id}`
    }
    const [g] = await tx<Guest[]>`
      insert into booking_guests (booking_id, role, name, phone, email, token) values (${b.id}, 'guest', ${name}, ${phone}, ${email}, ${token}) returning *`
    return g
  })
  afterSafe(() => send(guest, messages.guestJoined(b, guest), { bookingId: b.id, guestId: guest.id }))
  return { token }
}

/** Replace a person's order (not prepaid items, not counter items). Host may order for a friend they added. */
export async function setOrder(token: string, lines: OrderLine[], forGuestId?: string) {
  const s = await getSettings()
  const now = new Date()
  const ctx = await requireMember(token)
  const b = ctx.booking
  requireLive(b)
  if (b.type === 'catering') throw new UserError('Catering orders are changed through Brewllo on WhatsApp.')
  if (!ordersOpen(s, b.type, b.startsAt, now)) throw new UserError('Ordering has closed. Changes go through Brewllo on WhatsApp.', 'closed')
  let target = ctx.me
  if (forGuestId && forGuestId !== ctx.me.id) {
    const g = ctx.guests.find((x) => x.id === forGuestId)
    if (ctx.me.role !== 'host' || !g || !g.addedByHost || !ACTIVE_GUEST.includes(g.status as never))
      throw new UserError('You can only order for friends you added.', 'forbidden')
    target = g
  }
  const menu = await getMenu()
  const resolved = resolveLines(lines, menu, { type: b.type, startsAt: b.startsAt, now, allowPrepaid: false })
  if (b.type === 'group' && target.role === 'host' && !resolved.length && !ctx.items.some((i) => i.guestId === target.id && i.prepaid))
    throw new UserError('Group hosts keep at least one item in their order.')
  await sql.begin(async (tx) => {
    await tx`delete from guest_items where guest_id = ${target.id} and not prepaid and not added_at_counter`
    await insertItems(tx, b.id, target.id, resolved)
    const [{ n }] = await tx<{ n: number }[]>`select count(*)::int as n from guest_items where guest_id = ${target.id}`
    await tx`update booking_guests set status = ${n > 0 ? 'ordered' : 'joined'} where id = ${target.id}`
  })
}

/** Host adds whole cakes after booking: paid online, added once paid. */
export async function addPrepaidItems(token: string, lines: OrderLine[]) {
  const now = new Date()
  const ctx = await requireHost(token)
  const b = ctx.booking
  requireLive(b)
  const menu = await getMenu()
  const resolved = resolveLines(lines, menu, { type: b.type, startsAt: b.startsAt, now, allowPrepaid: true })
  if (!resolved.length || resolved.some((l) => !l.item.prepaid)) throw new UserError('Pick a whole cake to add.')
  const cents = sum(resolved, () => true)
  const breakdown: PaymentBreakdown = {
    cakeCents: cents,
    cakeLeadDays: Math.max(...resolved.map((l) => l.item.leadDays)),
    pendingItems: resolved.map((l) => ({ menuItemId: l.item.id, name: l.item.name, unitPriceCents: l.item.priceCents, qty: l.qty, leadDays: l.item.leadDays })),
  }
  const [p] = await sql<{ id: string }[]>`
    insert into payments (booking_id, kind, amount_cents, breakdown) values (${b.id}, 'cake', ${cents}, ${sql.json(breakdown as never)}) returning id`
  return startCheckout(p.id, { name: b.hostName, email: b.hostEmail, phone: b.hostPhone, purpose: `Brewllo cake for ${b.code}`, hostToken: token })
}

/** Group host with a strike pays the group's order once orders close. */
export async function startGroupOrderPayment(token: string) {
  const ctx = await requireHost(token)
  const b = ctx.booking
  requireLive(b)
  if (b.requiresPrepay !== 'group_order') throw new UserError('Nothing to pay online for this booking.')
  const cents = ctx.items.filter((i) => !i.prepaid && !i.addedAtCounter).reduce((t, i) => t + i.unitPriceCents * i.qty, 0)
  if (cents <= 0) throw new UserError('There are no orders to pay for yet.')
  const pending = ctx.payments.find((p) => p.kind === 'group_order' && p.status === 'pending' && p.amountCents === cents && p.checkoutUrl)
  if (pending?.checkoutUrl) return pending.checkoutUrl
  const [p] = await sql<{ id: string }[]>`
    insert into payments (booking_id, kind, amount_cents, breakdown) values (${b.id}, 'group_order', ${cents}, ${sql.json({ groupOrderCents: cents } as never)}) returning id`
  return startCheckout(p.id, { name: b.hostName, email: b.hostEmail, phone: b.hostPhone, purpose: `Brewllo group order ${b.code}`, hostToken: token })
}

export async function retryCheckout(token: string, paymentId: string) {
  const ctx = await requireHost(token)
  const p = ctx.payments.find((x) => x.id === paymentId)
  if (!p || p.status !== 'pending') throw new UserError('This payment is no longer open.')
  if (ctx.booking.status === 'pending_payment' && (!ctx.booking.holdExpiresAt || ctx.booking.holdExpiresAt < new Date()))
    throw new UserError('The seat hold has ended. Please book again.')
  return p.checkoutUrl ?? startCheckout(p.id, { name: ctx.booking.hostName, email: ctx.booking.hostEmail, phone: ctx.booking.hostPhone, purpose: `Brewllo booking ${ctx.booking.code}`, hostToken: token })
}

export async function leaveBooking(token: string) {
  const ctx = await requireMember(token)
  if (ctx.me.role === 'host') throw new UserError('Hosts cancel the booking instead of leaving it.')
  requireLive(ctx.booking)
  await sql.begin(async (tx) => {
    await tx`update booking_guests set status = 'left' where id = ${ctx.me.id}`
    await tx`delete from guest_items where guest_id = ${ctx.me.id} and not prepaid`
    await resyncSeats(tx, ctx.booking.id)
  })
  await audit(ctx.booking.id, `guest:${ctx.me.id}`, 'left')
}

export async function removeGuest(hostToken: string, guestId: string) {
  const ctx = await requireHost(hostToken)
  requireLive(ctx.booking)
  const g = ctx.guests.find((x) => x.id === guestId && x.role === 'guest')
  if (!g) throw new UserError('Guest not found.')
  await sql.begin(async (tx) => {
    await tx`update booking_guests set status = 'removed' where id = ${g.id}`
    await tx`delete from guest_items where guest_id = ${g.id} and not prepaid`
    await resyncSeats(tx, ctx.booking.id)
  })
  await audit(ctx.booking.id, 'host', 'removed_guest', { guestId })
  if (g.phone || g.email) afterSafe(() => send(g, messages.removed(ctx.booking, g), { bookingId: ctx.booking.id, guestId: g.id }))
}

/** Host adds a friend who has no phone, then orders for them. */
export async function addFriend(hostToken: string, rawName: string) {
  const s = await getSettings()
  const ctx = await requireHost(hostToken)
  const b = ctx.booking
  requireLive(b)
  if (!ordersOpen(s, b.type, b.startsAt, new Date())) throw new UserError('Changes have closed. Message Brewllo on WhatsApp.')
  const name = cleanText(rawName, 60)
  if (name.length < 1) throw new UserError("Enter your friend's name.")
  await sql.begin(async (tx) => {
    const [locked] = await tx<Booking[]>`select * from bookings where id = ${b.id} for update`
    const [{ n }] = await tx<{ n: number }[]>`select count(*)::int as n from booking_guests where booking_id = ${b.id} and status in ('joined', 'ordered')`
    if (n + 1 > locked.seatsHeld) {
      if (locked.wholeSpace || n + 1 > headcountLimits(s, locked.type).max) throw new UserError('This booking is full.')
      await holdSeats(tx, s, { night: locked.night, startsAt: locked.startsAt, endsAt: locked.endsAt, seats: n + 1, isGroup: locked.type === 'group', excludeId: locked.id })
      await tx`update bookings set seats_held = ${n + 1} where id = ${locked.id}`
    }
    await tx`insert into booking_guests (booking_id, role, name, token, added_by_host) values (${b.id}, 'guest', ${name}, ${personalToken()}, true)`
  })
}

export async function confirmAttendance(hostToken: string) {
  const ctx = await requireHost(hostToken)
  requireLive(ctx.booking)
  if (ctx.booking.hostConfirmedAt) return
  await sql`update bookings set host_confirmed_at = now() where id = ${ctx.booking.id}`
  await audit(ctx.booking.id, 'host', 'confirmed')
  if (ctx.booking.type === 'group') {
    const hc = headcount(ctx.guests, ctx.items)
    await notifyOwners(`Group confirmed: ${ctx.booking.hostName}, ${hc.joined} people, ${formatWhen(ctx.booking.startsAt)} (${ctx.booking.code}). Prep can start.`)
  }
}

export async function setPayWholeBill(hostToken: string, on: boolean) {
  const ctx = await requireHost(hostToken)
  await sql`update bookings set pay_whole_bill = ${on} where id = ${ctx.booking.id}`
}

// ---------------------------------------------------------------------------
// Change and cancel
// ---------------------------------------------------------------------------
export async function changeBooking(hostToken: string, input: { date: string; time: string; headcount: number }) {
  const s = await getSettings()
  const now = new Date()
  const ctx = await requireHost(hostToken)
  const b = ctx.booking
  requireLive(b)
  if (!hostCanChange(s, b.type, b.startsAt, now)) throw new UserError('Changes this close to the booking go through Brewllo on WhatsApp.', 'closed')
  const lim = headcountLimits(s, b.type)
  const count = Math.floor(Number(input.headcount))
  const active = headcount(ctx.guests, ctx.items).joined
  if (!Number.isFinite(count) || count < lim.min || count > lim.max) throw new UserError(`This booking type is for ${lim.min} to ${lim.max} people.`)
  if (count < active) throw new UserError(`${active} people have already joined. Remove guests first to go lower.`)
  if (!slotTimes(s, input.date).includes(input.time)) throw new UserError('That time is not available.')
  const startsAt = mytInstant(input.date, input.time)
  const endsAt = new Date(startsAt.getTime() + s.seatingMinutes * 60_000)
  if (startsAt < earliestStart(s, b.type, now)) throw new UserError('That time is too soon for this booking type.')
  const bo = await blackouts(input.date, input.date)
  if (bo.has(input.date)) throw new UserError(`We're closed that night (${bo.get(input.date)}).`)
  const seats = b.wholeSpace ? s.totalSeats : Math.max(count, active)
  await sql.begin(async (tx) => {
    await tx`select id from bookings where id = ${b.id} for update`
    await holdSeats(tx, s, { night: input.date, startsAt, endsAt, seats, isGroup: b.type === 'group', excludeId: b.id })
    if (input.date !== b.night && (await phoneBookedThatNight(tx, b.hostPhone, input.date, b.id)))
      throw new UserError('You already have another booking that night.')
    await tx`update bookings set night = ${input.date}, starts_at = ${startsAt}, ends_at = ${endsAt}, expected_headcount = ${count},
      seats_held = ${seats}, host_confirmed_at = null where id = ${b.id}`
  })
  await audit(b.id, 'host', 'changed', { from: { night: b.night, startsAt: b.startsAt, count: b.expectedHeadcount }, to: input })
  const updated = { ...b, night: input.date, startsAt, endsAt, expectedHeadcount: count }
  afterSafe(async () => {
    for (const g of ctx.guests.filter((x) => ACTIVE_GUEST.includes(x.status as never) && (x.phone || x.email)))
      await send(g, messages.changed(updated, g), { bookingId: b.id, guestId: g.id })
    await notifyOwners(`Booking changed: ${b.hostName} (${b.code}) now ${describe(updated)}, ${formatWhen(startsAt)}`)
  })
}

function refundLines(b: Booking, payments: Payment[], now: Date): { lines: RefundLine[]; byPayment: Payment[] } {
  const paid = payments.filter((p) => p.status === 'completed' && p.amountCents > p.refundedCents)
  const lines: RefundLine[] = []
  for (const p of paid) {
    const left = p.amountCents - p.refundedCents
    const catering = Math.min(left, p.breakdown.cateringCents ?? 0)
    const prepaid = left - catering
    if (catering) lines.push({ kind: 'catering', paidCents: catering })
    if (prepaid) {
      const cake = Math.min(prepaid, p.breakdown.cakeCents ?? 0)
      const locked = cake && cakeOrderedFromSupplier(p.breakdown.cakeLeadDays ?? 0, b.startsAt, now) ? cake : 0
      lines.push({ kind: 'prepaid', paidCents: prepaid, nonRefundableCents: locked })
    }
  }
  return { lines, byPayment: paid }
}

export async function cancelPreview(bookingId: string, by: 'host' | 'brewllo') {
  const s = await getSettings()
  const bundle = await bookingBundle(bookingId)
  if (!bundle) throw new UserError('Booking not found.')
  const now = new Date()
  const { lines } = refundLines(bundle.booking, bundle.payments, now)
  return cancellationOutcome(s, { type: bundle.booking.type, startsAt: bundle.booking.startsAt, now, by, lines })
}

export async function cancelBooking(bookingId: string, by: 'host' | 'brewllo' | 'system', reason = '') {
  const s = await getSettings()
  const now = new Date()
  const bundle = await bookingBundle(bookingId)
  if (!bundle) throw new UserError('Booking not found.')
  const { booking: b, payments, guests } = bundle
  if (b.status !== 'confirmed' && b.status !== 'pending_payment') throw new UserError('This booking is already closed.')
  const { lines, byPayment } = refundLines(b, payments, now)
  const outcome = cancellationOutcome(s, { type: b.type, startsAt: b.startsAt, now, by, lines })

  await sql.begin(async (tx) => {
    await tx`update bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = ${by}, cancel_reason = ${reason || null} where id = ${b.id}`
    await tx`update payments set status = 'expired' where booking_id = ${b.id} and status = 'pending'`
    if (outcome.strike) await tx`update customers set strikes = strikes + 1 where phone = ${b.hostPhone}`
    if (outcome.creditCents > 0)
      await tx`insert into credits (phone, booking_id, amount_cents, expires_at, reason)
        values (${b.hostPhone}, ${b.id}, ${outcome.creditCents}, ${new Date(now.getTime() + s.refunds.creditDays * DAY)}, 'Cancelled 24 to 48 hours before')`
  })

  let toRefund = outcome.refundCents
  for (const p of byPayment) {
    if (toRefund <= 0) break
    const amount = Math.min(toRefund, p.amountCents - p.refundedCents)
    await issueRefund(p, amount, `Cancelled by ${by}`, by)
    toRefund -= amount
  }
  await audit(b.id, by, 'cancelled', { reason, outcome })

  const note =
    (outcome.refundCents ? `${rm(outcome.refundCents)} will be refunded to your payment method. ` : '') +
    (outcome.creditCents ? `${rm(outcome.creditCents)} is saved as Brewllo credit for ${s.refunds.creditDays} days. ` : '') +
    (by === 'brewllo' && reason ? reason : '')
  afterSafe(async () => {
    for (const g of guests.filter((x) => ACTIVE_GUEST.includes(x.status as never) && (x.phone || x.email)))
      await send(g, messages.cancelled(b, g, g.role === 'host' ? note : ''), { bookingId: b.id, guestId: g.id })
    if (by !== 'brewllo')
      await notifyOwners(`Cancelled by ${by}: ${b.hostName}, ${describe(b)}, ${formatWhen(b.startsAt)} (${b.code})${outcome.strike ? ' [strike]' : ''}`)
  })
  return outcome
}

export async function cancelByToken(hostToken: string) {
  const ctx = await requireHost(hostToken)
  return cancelBooking(ctx.booking.id, 'host')
}

// ---------------------------------------------------------------------------
// Find my booking
// ---------------------------------------------------------------------------
export async function sendMyLinks(rawPhone: string) {
  const phone = normalisePhone(rawPhone)
  if (!phone) throw new UserError('Please enter a valid phone number.')
  const rows = await sql<(Guest & { startsAt: Date; code: string })[]>`
    select g.*, b.starts_at, b.code from booking_guests g join bookings b on b.id = g.booking_id
    where g.phone = ${phone} and g.status in ('joined', 'ordered') and b.status in ('confirmed', 'pending_payment') and b.ends_at > now()
    order by b.starts_at limit 5`
  if (!rows.length) return
  const lines = rows.map((r) => `${formatWhen(r.startsAt)} (${r.code}): ${env.siteUrl}/b/${r.token}`)
  const email = rows.find((r) => r.email)?.email
  await send({ phone, email }, messages.findLinks(rows[0].name, lines), { dedupeKey: `find:${phone}:${Math.floor(Date.now() / 60_000)}` })
}
