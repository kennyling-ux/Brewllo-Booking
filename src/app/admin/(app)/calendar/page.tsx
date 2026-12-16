import { requireOwner } from '@/lib/auth'
import Link from 'next/link'
import { sql } from '@/lib/db'
import { blackouts, getSettings, heldBookings } from '@/lib/data'
import { peakSeats, slotTimes } from '@/lib/rules'
import { addDays, formatDay, formatHm, mytDate, mytInstant } from '@/lib/time'
import { IconBack, IconChevron } from '@/components/icons'

export const metadata = { title: 'Calendar' }

function monthBounds(m: string) {
  const first = `${m}-01`
  const d = new Date(`${first}T00:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() + 1)
  const next = d.toISOString().slice(0, 7)
  return { first, last: addDays(`${next}-01`, -1), next, prev: (() => { const p = new Date(`${first}T00:00:00Z`); p.setUTCMonth(p.getUTCMonth() - 1); return p.toISOString().slice(0, 7) })() }
}

export default async function Calendar({ searchParams }: { searchParams: Promise<{ m?: string; day?: string }> }) {
  await requireOwner()
  const sp = await searchParams
  const s = await getSettings()
  const today = mytDate()
  if (sp.day && /^\d{4}-\d{2}-\d{2}$/.test(sp.day)) return <DayView day={sp.day} />
  const m = sp.m && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : today.slice(0, 7)
  const { first, last, next, prev } = monthBounds(m)
  const [held, closed, counts] = await Promise.all([
    heldBookings(first, last),
    blackouts(first, last),
    sql<{ night: string; n: number; groups: number }[]>`select night, count(*)::int as n, count(*) filter (where type = 'group')::int as groups
      from bookings where night between ${first} and ${last} and status = 'confirmed' group by night`,
  ])
  const byNight = new Map(counts.map((c) => [c.night, c]))
  const lead = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7 // Monday first
  const days: string[] = []
  for (let d = first; d <= last; d = addDays(d, 1)) days.push(d)
  const label = new Intl.DateTimeFormat('en-MY', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${first}T00:00:00Z`))

  return (
    <main className="admin-screen stack g4">
      <header className="row between">
        <Link className="icon-btn" href={`/admin/calendar?m=${prev}`} aria-label="Previous month"><IconBack /></Link>
        <h1 className="t-title">{label}</h1>
        <Link className="icon-btn" href={`/admin/calendar?m=${next}`} aria-label="Next month" style={{ marginLeft: 0, marginRight: -10 }}><IconChevron /></Link>
      </header>
      <div className="cal t-caption subtle center">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="cal">
        {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
        {days.map((d) => {
          const open = slotTimes(s, d).length > 0 && !closed.has(d)
          const list = held.get(d) ?? []
          const times = slotTimes(s, d)
          const peak = Math.max(0, ...times.map((t) => { const st = mytInstant(d, t); return peakSeats(list, st, new Date(st.getTime() + 1)) }))
          const c = byNight.get(d)
          return (
            <Link key={d} href={`/admin/calendar?day=${d}`} className={`cal-cell ${open ? '' : 'closed'} ${d === today ? 'today' : ''}`}>
              <span className="t-strong">{Number(d.slice(8))}</span>
              {!open ? <span>{closed.get(d) ? 'Closed' : '—'}</span> : c ? <span className="muted num">{c.n}{c.groups ? ' · G' : ''}</span> : null}
              {open && <span className="seatbar"><span style={{ width: `${Math.min(100, (peak / s.totalSeats) * 100)}%` }} /></span>}
            </Link>
          )
        })}
      </div>
      <p className="t-caption subtle">Number = bookings. Bar = busiest moment of the night, out of {s.totalSeats} seats. G = a group is booked.</p>
    </main>
  )
}

async function DayView({ day }: { day: string }) {
  const s = await getSettings()
  const held = (await heldBookings(day, day)).get(day) ?? []
  const closed = (await blackouts(day, day)).get(day)
  const times = slotTimes(s, day)
  return (
    <main className="admin-screen stack g4">
      <header className="row g2">
        <Link className="icon-btn" href={`/admin/calendar?m=${day.slice(0, 7)}`} aria-label="Back"><IconBack /></Link>
        <h1 className="t-title grow">{formatDay(day, true)}</h1>
      </header>
      {closed && <p className="notice red">Closed: {closed}</p>}
      {!times.length && <p className="t-body muted">Not an opening day.</p>}
      <div className="card list">
        {times.map((t) => {
          const st = mytInstant(day, t)
          const used = peakSeats(held, st, new Date(st.getTime() + 1))
          return (
            <div key={t} className="row g3" style={{ minHeight: 48 }}>
              <span className="t-body num" style={{ width: 72 }}>{formatHm(t)}</span>
              <span className="grow meter"><span style={{ transform: `scaleX(${used / s.totalSeats})` }} /></span>
              <span className="t-body num" style={{ width: 56, textAlign: 'right' }}>{used}/{s.totalSeats}</span>
            </div>
          )
        })}
      </div>
      <Link href={`/admin?date=${day}`} className="btn btn-secondary btn-block">See bookings</Link>
    </main>
  )
}
