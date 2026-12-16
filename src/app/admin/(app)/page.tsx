import { requireOwner } from '@/lib/auth'
import Link from 'next/link'
import { sql } from '@/lib/db'
import { getSettings, type Booking, type Guest, type GuestItem } from '@/lib/data'
import { addDays, formatDay, formatTime, mytDate } from '@/lib/time'
import { displayPhone } from '@/lib/phone'
import { IconBack, IconChevron } from '@/components/icons'
import { arrivedAction, noShowAction } from '../actions'
import { AdminButton, AutoRefresh } from './ui'

export const metadata = { title: 'Tonight' }

export default async function Tonight({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  await requireOwner()
  const sp = await searchParams
  const today = mytDate()
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today
  const s = await getSettings()
  const bookings = await sql<Booking[]>`select * from bookings where night = ${date} and status in ('confirmed', 'pending_payment', 'no_show', 'completed') order by starts_at`
  const ids = bookings.map((b) => b.id)
  const [guests, items, blackout] = await Promise.all([
    ids.length ? sql<Guest[]>`select * from booking_guests where booking_id in ${sql(ids)} and status in ('joined', 'ordered')` : [],
    ids.length ? sql<GuestItem[]>`select * from guest_items where booking_id in ${sql(ids)}` : [],
    sql<{ reason: string }[]>`select reason from blackout_dates where night = ${date}`,
  ])
  const live = bookings.filter((b) => b.status === 'confirmed')
  const seats = live.reduce((t, b) => t + b.seatsHeld, 0)
  const unconfirmed = live.filter((b) => !b.hostConfirmedAt).length
  const now = Date.now()

  // Prep list: a group's order counts once its host confirms.
  const prep = new Map<string, { qty: number; waiting: number }>()
  for (const b of live) {
    const ready = b.type !== 'group' || !!b.hostConfirmedAt
    for (const i of items.filter((x) => x.bookingId === b.id && !x.addedAtCounter)) {
      const e = prep.get(i.name) ?? { qty: 0, waiting: 0 }
      if (ready) e.qty += i.qty
      else e.waiting += i.qty
      prep.set(i.name, e)
    }
  }
  const prepList = [...prep.entries()].sort((a, b) => b[1].qty + b[1].waiting - (a[1].qty + a[1].waiting))

  return (
    <main className="admin-screen stack g5">
      <AutoRefresh />
      <header className="row between">
        <Link className="icon-btn" href={`/admin?date=${addDays(date, -1)}`} aria-label="Previous day"><IconBack /></Link>
        <div className="stack center">
          <h1 className="t-title">{date === today ? 'Tonight' : formatDay(date)}</h1>
          <span className="t-caption subtle">{formatDay(date, true)}</span>
        </div>
        <Link className="icon-btn" href={`/admin?date=${addDays(date, 1)}`} aria-label="Next day" style={{ marginLeft: 0, marginRight: -10 }}><IconChevron /></Link>
      </header>

      {blackout.length > 0 && <p className="notice red">Closed: {blackout[0].reason}</p>}

      <section className="row g2">
        <Stat label="Bookings" value={String(live.length)} />
        <Stat label="Seats" value={`${seats}/${s.totalSeats}`} />
        <Stat label="Unconfirmed" value={String(unconfirmed)} tone={unconfirmed ? 'amber' : undefined} />
      </section>

      <section className="stack g2">
        <h2 className="t-label upper subtle">Bookings</h2>
        {!bookings.length && <p className="t-body muted">No bookings.</p>}
        {bookings.map((b) => {
          const bg = guests.filter((g) => g.bookingId === b.id)
          const ordered = bg.filter((g) => items.some((i) => i.guestId === g.id)).length
          const afterGrace = now >= b.startsAt.getTime() + s.graceMinutes * 60_000
          const tone = b.status === 'no_show' ? 'red' : b.arrivedAt ? 'green' : b.status === 'pending_payment' ? 'amber' : b.hostConfirmedAt ? 'green' : 'amber'
          const label = b.status === 'no_show' ? 'No-show' : b.status === 'completed' ? 'Done' : b.arrivedAt ? 'Arrived' : b.status === 'pending_payment' ? 'Paying' : b.hostConfirmedAt ? 'Confirmed' : 'Unconfirmed'
          return (
            <article key={b.id} className="card stack g2" style={{ borderColor: tone === 'amber' && b.status === 'confirmed' ? 'rgb(242 193 78 / 0.5)' : undefined }}>
              <Link href={`/admin/booking/${b.id}`} className="row between g3" style={{ textDecoration: 'none' }}>
                <span className="t-heading num">{formatTime(b.startsAt)}</span>
                <span className="grow stack">
                  <span className="t-body t-medium">{b.hostName}</span>
                  <span className="t-caption subtle num">
                    {b.type === 'group' ? 'Group' : b.type === 'catering' ? 'Catering' : 'Table'} · {bg.length}/{b.expectedHeadcount} joined · {ordered} ordered · {b.code}
                  </span>
                </span>
                <span className={`badge ${tone}`}><span className="dot" />{label}</span>
              </Link>
              {(b.notes || b.occasion) && <p className="t-caption muted">{[b.occasion, b.notes].filter(Boolean).join(' · ')}</p>}
              {b.status === 'confirmed' && (
                <div className="row g2 wrap">
                  <AdminButton action={arrivedAction.bind(null, b.id, !b.arrivedAt)} className={`btn btn-sm ${b.arrivedAt ? 'btn-ghost' : 'btn-primary'}`}>
                    {b.arrivedAt ? 'Undo arrived' : 'Arrived'}
                  </AdminButton>
                  {!b.arrivedAt && (afterGrace ? (
                    <AdminButton action={noShowAction.bind(null, b.id)} className="btn btn-sm btn-danger" confirm={`Mark ${b.hostName} as a no-show? This releases the seats and adds a strike.`}>No-show</AdminButton>
                  ) : null)}
                  <a className="btn btn-sm btn-ghost" href={`tel:+${b.hostPhone}`}>Call</a>
                  <Link className="btn btn-sm btn-ghost" href={`/admin/booking/${b.id}`}>Counter</Link>
                </div>
              )}
              {b.status === 'confirmed' && !b.arrivedAt && !afterGrace && b.startsAt.getTime() < now && (
                <p className="t-caption subtle">No-show available {s.graceMinutes} min after start.</p>
              )}
              <span className="sr-only">{displayPhone(b.hostPhone)}</span>
            </article>
          )
        })}
      </section>

      <section className="stack g2">
        <h2 className="t-label upper subtle">Prep list</h2>
        {!prepList.length ? <p className="t-body muted">No pre-orders yet.</p> : (
          <div className="card list">
            {prepList.map(([name, e]) => (
              <div key={name} className="row between" style={{ minHeight: 44 }}>
                <span className="t-body">{name}</span>
                <span className="t-body num">
                  <span className="t-strong">{e.qty}</span>
                  {e.waiting > 0 && <span className="amber"> +{e.waiting} unconfirmed</span>}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  )
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="card card-tight grow stack">
      <span className={`t-heading num ${tone ?? ''}`}>{value}</span>
      <span className="t-caption subtle">{label}</span>
    </div>
  )
}
