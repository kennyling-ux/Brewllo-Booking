import { requireOwner } from '@/lib/auth'
import { getSettings } from '@/lib/data'
import { mytDate } from '@/lib/time'
import { manualBookingAction } from '../../actions'

export const metadata = { title: 'New booking' }

export default async function NewBooking({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireOwner()
  const sp = await searchParams
  const s = await getSettings()
  return (
    <main className="admin-screen stack g4">
      <h1 className="t-title">Add a booking</h1>
      <p className="t-body muted">For bookings taken by phone or in person. Seats are still checked; lead times are not.</p>
      {sp.error && <p className="notice red" role="alert">{sp.error}</p>}
      <form action={manualBookingAction} className="stack g4">
        <div className="field">
          <span className="label">Type</span>
          <div className="chips">
            {(['table', 'group', 'catering'] as const).map((t, i) => (
              <label key={t} className="chip" style={{ textTransform: 'capitalize' }}>
                <input type="radio" name="type" value={t} defaultChecked={i === 0} style={{ accentColor: 'var(--accent)' }} /> {t}
              </label>
            ))}
          </div>
        </div>
        <div className="row g3">
          <div className="field grow"><label htmlFor="date">Date</label><input id="date" name="date" type="date" className="input" defaultValue={mytDate()} required /></div>
          <div className="field" style={{ width: 130 }}><label htmlFor="time">Time</label><input id="time" name="time" type="time" step={60 * s.slotMinutes} className="input" defaultValue={s.hours.find((h) => h.open)?.first ?? '19:00'} required /></div>
        </div>
        <div className="field"><label htmlFor="headcount">People</label><input id="headcount" name="headcount" type="number" min={1} max={s.totalSeats} defaultValue={2} className="input num" required /></div>
        <div className="field"><label htmlFor="name">Name</label><input id="name" name="name" className="input" required /></div>
        <div className="field"><label htmlFor="phone">Phone</label><input id="phone" name="phone" type="tel" className="input num" placeholder="012 345 6789" required /></div>
        <div className="field"><label htmlFor="email">Email (optional)</label><input id="email" name="email" type="email" className="input" /></div>
        <div className="field"><label htmlFor="notes">Notes</label><textarea id="notes" name="notes" className="textarea" rows={2} /></div>
        <button className="btn btn-primary btn-block">Add booking</button>
      </form>
    </main>
  )
}
