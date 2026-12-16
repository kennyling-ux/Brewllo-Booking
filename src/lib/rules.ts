// Pure booking rules from the brief. No I/O here, so they are unit-tested and shared.
import type { BookingType, Settings } from './settings-schema.ts'
import { DAY, HOUR, addDays, hmOf, minutesOf, mytDate, mytInstant, weekday } from './time.ts'
import { rm } from './money.ts'

export type HeldBooking = {
  id: string
  type: BookingType
  startsAt: Date
  endsAt: Date
  seats: number
}

/** Peak seats in use in [start, end) — mirrors the hold_seats() SQL function. */
export function peakSeats(bookings: HeldBooking[], start: Date, end: Date, excludeId?: string): number {
  const live = bookings.filter((b) => b.id !== excludeId)
  const points = [start.getTime(), ...live.map((b) => b.startsAt.getTime()).filter((t) => t > start.getTime() && t < end.getTime())]
  let peak = 0
  for (const t of points) {
    let used = 0
    for (const b of live) if (b.startsAt.getTime() <= t && b.endsAt.getTime() > t) used += b.seats
    peak = Math.max(peak, used)
  }
  return peak
}

export function seatsFree(s: Settings, bookings: HeldBooking[], start: Date, excludeId?: string): number {
  const end = new Date(start.getTime() + s.seatingMinutes * 60_000)
  return s.totalSeats - peakSeats(bookings, start, end, excludeId)
}

/** Earliest allowed start for a new booking of this type. */
export function earliestStart(s: Settings, type: BookingType, now: Date): Date {
  if (type === 'table') return new Date(now.getTime() + s.table.leadMinutes * 60_000)
  if (type === 'group') return new Date(now.getTime() + s.group.leadDays * DAY)
  return new Date(now.getTime() + s.catering.leadDays * DAY)
}

/** All start times (HH:MM) the night offers, ignoring capacity. */
export function slotTimes(s: Settings, date: string): string[] {
  const h = s.hours[weekday(date)]
  if (!h || !h.open) return []
  const out: string[] = []
  for (let m = minutesOf(h.first); m <= minutesOf(h.last); m += s.slotMinutes) out.push(hmOf(m))
  return out
}

export type NightStatus = 'open' | 'closed' | 'blackout' | 'full' | 'group_taken' | 'too_soon'

export type NightInfo = { date: string; status: NightStatus; reason: string; seatsLeft: number }

export function seatsNeeded(s: Settings, type: BookingType, headcount: number, wholeSpace = false): number {
  if (type === 'group' && wholeSpace && s.group.allowWholeSpace) return s.totalSeats
  return headcount
}

export type TimeOption = { time: string; seatsLeft: number; ok: boolean; reason?: string }

export function timeOptions(
  s: Settings,
  args: { date: string; type: BookingType; seats: number; bookings: HeldBooking[]; now: Date; excludeId?: string },
): TimeOption[] {
  const earliest = earliestStart(s, args.type, args.now)
  return slotTimes(s, args.date).map((time) => {
    const start = mytInstant(args.date, time)
    const left = seatsFree(s, args.bookings, start, args.excludeId)
    if (start < earliest) return { time, seatsLeft: left, ok: false, reason: 'too_soon' }
    if (left < args.seats) return { time, seatsLeft: left, ok: false, reason: 'full' }
    return { time, seatsLeft: left, ok: true }
  })
}

export function nightInfo(
  s: Settings,
  args: {
    date: string
    type: BookingType
    seats: number
    bookings: HeldBooking[]
    blackout?: string | null | false
    now: Date
    excludeId?: string
  },
): NightInfo {
  const { date, type } = args
  const slots = slotTimes(s, date)
  if (args.blackout !== undefined && args.blackout !== null && args.blackout !== false)
    return { date, status: 'blackout', reason: args.blackout || 'Closed', seatsLeft: 0 }
  if (!slots.length) return { date, status: 'closed', reason: 'Closed', seatsLeft: 0 }
  const others = args.bookings.filter((b) => b.id !== args.excludeId)
  if (type === 'group' && others.filter((b) => b.type === 'group').length >= s.group.perNight)
    return { date, status: 'group_taken', reason: 'Group booked', seatsLeft: 0 }
  const opts = timeOptions(s, args)
  const maxLeft = Math.max(0, ...opts.filter((o) => o.reason !== 'too_soon').map((o) => o.seatsLeft))
  if (opts.every((o) => o.reason === 'too_soon')) {
    const lead = type === 'table' ? 'Too late today' : type === 'group' ? `Book ${s.group.leadDays}+ days ahead` : `Book ${s.catering.leadDays}+ days ahead`
    return { date, status: 'too_soon', reason: lead, seatsLeft: maxLeft }
  }
  if (!opts.some((o) => o.ok)) return { date, status: 'full', reason: 'Full', seatsLeft: maxLeft }
  return { date, status: 'open', reason: maxLeft <= 6 ? `${maxLeft} seats left` : '', seatsLeft: maxLeft }
}

export function nightRange(s: Settings, now: Date, days = s.bookingWindowDays): string[] {
  const today = mytDate(now)
  return Array.from({ length: days }, (_, i) => addDays(today, i))
}

// ---------------------------------------------------------------------------
// Ordering cutoffs
// ---------------------------------------------------------------------------
export function orderCutoff(s: Settings, type: BookingType, startsAt: Date): Date {
  if (type === 'group') return new Date(startsAt.getTime() - s.group.orderCutoffHours * HOUR)
  if (type === 'table') return new Date(startsAt.getTime() - s.table.orderCutoffMinutes * 60_000)
  return new Date(startsAt.getTime() - s.catering.leadDays * DAY)
}

export function ordersOpen(s: Settings, type: BookingType, startsAt: Date, now: Date): boolean {
  return now < orderCutoff(s, type, startsAt)
}

/** Hosts can self-serve changes until this point; later changes go through WhatsApp. */
export function hostCanChange(s: Settings, type: BookingType, startsAt: Date, now: Date): boolean {
  if (type === 'group') return now < new Date(startsAt.getTime() - s.group.orderCutoffHours * HOUR)
  if (type === 'catering') return false // catering is paid; changes go through Brewllo
  return now < startsAt
}

/** A prepaid item can only be added if its lead time is still available. */
export function itemLeadOk(leadDays: number, startsAt: Date, now: Date): boolean {
  return startsAt.getTime() - now.getTime() >= leadDays * DAY
}

// ---------------------------------------------------------------------------
// Strike prepay
// ---------------------------------------------------------------------------
export type PrepayRule = null | 'drink_credit' | 'group_order'

export function prepayRule(s: Settings, type: BookingType, strikes: number): PrepayRule {
  if (type === 'table' && strikes >= s.strikes.tableThreshold) return 'drink_credit'
  if (type === 'group' && strikes >= s.strikes.groupThreshold) return 'group_order'
  return null
}

// ---------------------------------------------------------------------------
// Cancellation and refunds (brief: "Cancellation and refund rules")
// ---------------------------------------------------------------------------
export type RefundLine = { kind: 'catering' | 'prepaid'; paidCents: number; nonRefundableCents?: number }

export type RefundOutcome = {
  refundCents: number
  creditCents: number
  strike: boolean
  summary: string
}

/**
 * Work out refunds when a booking is cancelled.
 * prepaid = cakes, drink credit and group-order prepay. nonRefundableCents marks cakes already
 * ordered from the cakehouse.
 */
export function cancellationOutcome(
  s: Settings,
  args: { type: BookingType; startsAt: Date; now: Date; by: 'host' | 'brewllo' | 'system'; lines: RefundLine[] },
): RefundOutcome {
  const hours = (args.startsAt.getTime() - args.now.getTime()) / HOUR
  let refund = 0
  let credit = 0
  const notes: string[] = []

  if (args.by !== 'host') {
    for (const l of args.lines) refund += l.paidCents
    return { refundCents: refund, creditCents: 0, strike: false, summary: refund ? `Full refund of ${rm(refund)}` : 'Nothing to refund' }
  }

  for (const l of args.lines) {
    if (l.kind === 'catering') {
      const days = hours / 24
      if (days >= s.catering.leadDays) refund += l.paidCents
      else if (days >= 3) refund += Math.round((l.paidCents * s.refunds.cateringPartialPercent) / 100)
      // under 3 days: nothing
    } else {
      const refundable = l.paidCents - (l.nonRefundableCents ?? 0)
      if (l.nonRefundableCents) notes.push('Cakes already ordered are non-refundable')
      if (hours > 48) refund += refundable
      else if (hours >= 24) credit += refundable
    }
  }

  const strike = hours < 24 && hours > -Infinity && s.strikes.lateCancelStrikeTypes.includes(args.type) && args.type !== 'catering'
  const parts: string[] = []
  if (refund) parts.push(`${rm(refund)} back to your payment method`)
  if (credit) parts.push(`${rm(credit)} as Brewllo credit for ${s.refunds.creditDays} days`)
  const paid = args.lines.some((l) => l.paidCents)
  const summary = parts.length ? `You get ${parts.join(' and ')}` : paid ? 'What was paid online is not refunded at this point' : 'It’s free to cancel'
  return { refundCents: refund, creditCents: credit, strike, summary: [summary, ...new Set(notes)].join('. ') }
}

/** Whole cakes go to the cakehouse lead_days before the booking; after that they can't be refunded. */
export function cakeOrderedFromSupplier(leadDays: number, startsAt: Date, now: Date): boolean {
  return startsAt.getTime() - now.getTime() < leadDays * DAY
}
