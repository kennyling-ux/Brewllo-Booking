import 'server-only'
import { sql } from './db'
import { getSettings, guestsOf, itemsOf, headcount, type Booking, type Guest } from './data'
import { messages, notifyOwners, send, describe } from './notify'
import { orderCutoff } from './rules'
import { DAY, HOUR, formatTime, mytDate, mytHour } from './time'

// Runs every 15 minutes (Vercel Cron or Supabase pg_cron). Every job is idempotent:
// messages carry a dedupe key and state changes are guarded by their own conditions.

type Report = Record<string, number>

async function activeBookings(within: number): Promise<Booking[]> {
  return sql<Booking[]>`select * from bookings where status = 'confirmed' and starts_at > now() - interval '6 hours'
    and starts_at < ${new Date(Date.now() + within)} order by starts_at`
}

const host = (guests: Guest[]) => guests.find((g) => g.role === 'host')!

export async function runScheduledJobs(now = new Date()): Promise<Report> {
  const s = await getSettings()
  const r: Report = {}
  const bump = (k: string) => (r[k] = (r[k] ?? 0) + 1)

  // 1. Payment holds that ran out release their seats.
  const expired = await sql`update bookings set status = 'expired' where status = 'pending_payment' and hold_expires_at < ${now} returning id`
  r.expiredHolds = expired.length
  await sql`update payments p set status = 'expired' from bookings b where b.id = p.booking_id and b.status = 'expired' and p.status = 'pending'`

  const upcoming = await activeBookings(Math.max(s.groupReminderDays, s.cateringReminderDays, 1) * DAY + HOUR)

  for (const b of upcoming) {
    const startsIn = b.startsAt.getTime() - now.getTime()
    const [guests, items] = await Promise.all([guestsOf(b.id), itemsOf(b.id)])
    const h = host(guests)
    const hc = headcount(guests, items)

    // 2. Group: headcount reminder 3 days before.
    if (b.type === 'group' && startsIn <= s.groupReminderDays * DAY && startsIn > s.group.orderCutoffHours * HOUR) {
      const res = await send(h, messages.groupHeadcountReminder(b, h, hc.joined, hc.ordered, orderCutoff(s, 'group', b.startsAt)), {
        bookingId: b.id, guestId: h.id, dedupeKey: `group-3d:${b.id}`,
      })
      if (res === 'sent') bump('groupReminders')
    }

    // 3. Group: orders close 24h before. Under the minimum turns it into a table.
    if (b.type === 'group' && startsIn <= s.group.orderCutoffHours * HOUR && !b.ordersClosedAt) {
      await sql`update bookings set orders_closed_at = ${now} where id = ${b.id} and orders_closed_at is null`
      if (hc.joined < s.group.min) {
        const seats = Math.max(1, hc.joined)
        await sql`update bookings set type = 'table', converted_from_group = true, expected_headcount = ${seats},
          seats_held = ${seats}, whole_space = false where id = ${b.id}`
        await send(h, messages.groupConverted(b, h, seats), { bookingId: b.id, guestId: h.id, dedupeKey: `converted:${b.id}` })
        await notifyOwners(`Group became a table: ${b.hostName} (${b.code}), ${seats} people, ${formatTime(b.startsAt)}. Extra seats released.`)
        bump('converted')
        continue
      }
      await send(h, messages.groupFinalOrder(b, h, hc.joined, hc.ordered), { bookingId: b.id, guestId: h.id, dedupeKey: `group-final:${b.id}` })
      if (b.requiresPrepay === 'group_order')
        await send(h, messages.paymentNeeded(b, h, "Your group's order"), { bookingId: b.id, guestId: h.id, dedupeKey: `group-pay:${b.id}` })
      bump('groupCutoffs')
    }

    // 4. Group: no confirmation 12h before -> owners call the host. Never auto-cancel.
    if (b.type === 'group' && !b.hostConfirmedAt && startsIn <= s.groupNoAnswerAlertHours * HOUR && startsIn > 0) {
      await notifyOwners(`Unconfirmed group: please call ${b.hostName} on +${b.hostPhone}. ${describe(b)}, ${formatTime(b.startsAt)} (${b.code}).`, `group-noanswer:${b.id}`)
    }

    // 5. Table: confirm on the day at 3pm.
    if (b.type === 'table' && !b.hostConfirmedAt && b.night === mytDate(now) && mytHour(now) >= s.tableConfirmHour && startsIn > 0) {
      const res = await send(h, messages.tableConfirmDay(b, h), { bookingId: b.id, guestId: h.id, dedupeKey: `table-confirm:${b.id}` })
      if (res === 'sent') bump('tableConfirms')
    }

    // 6. Reminder with time and address: 24h before (catering: 3 days).
    const remindAt = b.type === 'catering' ? s.cateringReminderDays * DAY : s.reminderHours * HOUR
    if (startsIn <= remindAt && startsIn > 0) {
      for (const g of hc.active.filter((x) => x.phone || x.email)) {
        // Table hosts get the day-of confirm instead when the booking was made within 24h.
        await send(g, messages.reminder(b, g, s.address), { bookingId: b.id, guestId: g.id, dedupeKey: `reminder:${b.id}:${g.id}` })
      }
    }
  }

  // 7. Owners' summary at 6pm.
  if (mytHour(now) >= s.ownerSummaryHour) {
    const today = mytDate(now)
    const tonight = await sql<Booking[]>`select * from bookings where night = ${today} and status = 'confirmed' order by starts_at`
    const seats = tonight.reduce((t, b) => t + b.seatsHeld, 0)
    const unconfirmed = tonight.filter((b) => !b.hostConfirmedAt).length
    const lines = tonight.map((b) => `${formatTime(b.startsAt)} ${b.hostName} (${describe(b)})${b.hostConfirmedAt ? '' : ' [unconfirmed]'}`)
    await notifyOwners(
      tonight.length
        ? `Tonight: ${tonight.length} booking(s), ${seats} seats, ${unconfirmed} unconfirmed.\n${lines.join('\n')}`
        : 'Tonight: no bookings.',
      `summary:${today}`,
    )
  }

  // 8. Yesterday's confirmed bookings that ended become completed.
  const done = await sql`update bookings set status = 'completed' where status = 'confirmed' and ends_at < ${new Date(now.getTime() - 6 * HOUR)} returning id`
  r.completed = done.length
  return r
}
