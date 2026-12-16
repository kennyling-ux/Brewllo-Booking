import { requireOwner } from '@/lib/auth'
import { sql } from '@/lib/db'
import { getSettings } from '@/lib/data'
import { displayPhone } from '@/lib/phone'
import { formatDay, mytDate, addDays } from '@/lib/time'
import { clearStrikeAction, closeNightAction, reopenNightAction, saveSettingsAction, signOutAction } from '../../actions'
import { AdminButton, AdminForm } from '../ui'

export const metadata = { title: 'Settings' }
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function Num({ name, label, value, step, min = 0, hint }: { name: string; label: string; value: number; step?: number; min?: number; hint?: string }) {
  return (
    <div className="field grow" style={{ minWidth: 140 }}>
      <label htmlFor={name}>{label}</label>
      <input id={name} name={name} type="number" className="input num" defaultValue={value} step={step ?? 1} min={min} />
      {hint && <span className="hint">{hint}</span>}
    </div>
  )
}
function Text({ name, label, value }: { name: string; label: string; value: string }) {
  return <div className="field"><label htmlFor={name}>{label}</label><input id={name} name={name} className="input" defaultValue={value} /></div>
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  await requireOwner()
  const sp = await searchParams
  const s = await getSettings()
  const today = mytDate()
  const [strikes, closed] = await Promise.all([
    sql<{ phone: string; name: string | null; strikes: number }[]>`select phone, name, strikes from customers where strikes > 0 order by strikes desc, updated_at desc limit 50`,
    sql<{ night: string; reason: string | null }[]>`select night, reason from blackout_dates where night >= ${today} order by night`,
  ])
  const to = today
  const from = addDays(today, -30)
  return (
    <main className="admin-screen stack g6">
      <h1 className="t-title">Settings</h1>

      <section className="stack g3">
        <h2 className="t-heading">Close a night</h2>
        <p className="t-body muted">Blocks the date, cancels its bookings, refunds anything prepaid in full and tells everyone.</p>
        <AdminForm action={closeNightAction} confirm="Close this night and cancel every booking on it?" className="stack g2">
          <div className="row g2">
            <input name="night" type="date" className="input" min={today} required aria-label="Date" style={{ width: 180 }} />
            <input name="reason" className="input grow" placeholder="Reason (shown to guests)" aria-label="Reason" />
          </div>
          <button className="btn btn-sm btn-danger">Close night</button>
        </AdminForm>
        {closed.length > 0 && (
          <div className="card list">
            {closed.map((c) => (
              <div key={c.night} className="list-row">
                <span className="grow t-body">{formatDay(c.night, true)} <span className="subtle">· {c.reason}</span></span>
                <AdminButton action={reopenNightAction.bind(null, c.night)} className="link-btn">Reopen</AdminButton>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="stack g3">
        <h2 className="t-heading">No-show strikes</h2>
        {!strikes.length ? <p className="t-body muted">Nobody has a strike.</p> : (
          <div className="card list">
            {strikes.map((c) => (
              <div key={c.phone} className="list-row">
                <span className="grow stack"><span className="t-body">{c.name ?? 'Unknown'}</span><span className="t-caption subtle num">{displayPhone(c.phone)}</span></span>
                <span className="badge red num">{c.strikes}</span>
                <AdminButton action={clearStrikeAction.bind(null, c.phone, false)} className="link-btn">Clear one</AdminButton>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="stack g3">
        <h2 className="t-heading">Export</h2>
        <div className="row g2 wrap">
          <a className="btn btn-sm btn-secondary" href={`/admin/export?kind=bookings&from=${from}&to=${addDays(to, 60)}`}>Bookings CSV</a>
          <a className="btn btn-sm btn-secondary" href={`/admin/export?kind=sales&from=${from}&to=${to}`}>Sales CSV (last 30 days)</a>
        </div>
      </section>

      <form action={saveSettingsAction} className="stack g5">
        <h2 className="t-heading">Capacity and hours</h2>
        {sp.saved && <p className="notice green">Saved.</p>}
        {sp.error && <p className="notice red">{sp.error}</p>}
        <div className="row g3 wrap">
          <Num name="totalSeats" label="Total seats" value={s.totalSeats} min={1} />
          <Num name="slotMinutes" label="Slot every (min)" value={s.slotMinutes} min={5} />
          <Num name="seatingMinutes" label="Seating time (min)" value={s.seatingMinutes} min={15} hint="Set very long to book seats for the whole night." />
          <Num name="bookingWindowDays" label="Book up to (days ahead)" value={s.bookingWindowDays} min={1} />
        </div>
        <div className="card stack g2">
          <span className="t-label muted">Open days (first and last start time)</span>
          {s.hours.map((h, i) => (
            <div key={i} className="row g2">
              <label className="row g2 grow" style={{ minHeight: 44 }}>
                <input type="checkbox" name={`open${i}`} defaultChecked={h.open} style={{ width: 20, height: 20, accentColor: 'var(--accent)' }} />
                <span className="t-body">{DAYS[i]}</span>
              </label>
              <input type="time" name={`first${i}`} defaultValue={h.first} className="input num" style={{ width: 120 }} aria-label={`${DAYS[i]} first start`} />
              <input type="time" name={`last${i}`} defaultValue={h.last} className="input num" style={{ width: 120 }} aria-label={`${DAYS[i]} last start`} />
            </div>
          ))}
        </div>

        <h2 className="t-heading">Tables</h2>
        <div className="row g3 wrap">
          <Num name="tableMin" label="Min people" value={s.table.min} min={1} />
          <Num name="tableMax" label="Max people" value={s.table.max} min={1} />
          <Num name="tableLead" label="Book up to (min before)" value={s.table.leadMinutes} />
          <Num name="tableCutoff" label="Orders close (min before)" value={s.table.orderCutoffMinutes} />
          <Num name="tableConfirmHour" label="Confirm message (hour, 24h)" value={s.tableConfirmHour} />
        </div>
        <h2 className="t-heading">Groups</h2>
        <div className="row g3 wrap">
          <Num name="groupMin" label="Min people" value={s.group.min} min={1} />
          <Num name="groupMax" label="Max people" value={s.group.max} min={1} />
          <Num name="groupLead" label="Book ahead (days)" value={s.group.leadDays} />
          <Num name="groupCutoff" label="Orders close (hours before)" value={s.group.orderCutoffHours} />
          <Num name="groupsPerNight" label="Groups per night" value={s.group.perNight} min={1} />
        </div>
        <label className="check"><input type="checkbox" name="allowWholeSpace" defaultChecked={s.group.allowWholeSpace} /><span className="t-body">Groups can book the whole space</span></label>
        <h2 className="t-heading">Catering</h2>
        <div className="row g3 wrap">
          <Num name="cateringMin" label="Min people" value={s.catering.min} min={1} />
          <Num name="cateringMax" label="Max people" value={s.catering.max} min={1} />
          <Num name="cateringLead" label="Book ahead (days)" value={s.catering.leadDays} />
        </div>
        <h2 className="t-heading">No-shows</h2>
        <div className="row g3 wrap">
          <Num name="graceMinutes" label="Grace period (min)" value={s.graceMinutes} />
          <Num name="paymentHoldMinutes" label="Checkout hold (min)" value={s.paymentHoldMinutes} min={1} />
          <Num name="strikeTable" label="Table strikes before prepay" value={s.strikes.tableThreshold} min={1} />
          <Num name="strikeGroup" label="Group strikes before prepay" value={s.strikes.groupThreshold} min={1} />
          <Num name="drinkCredit" label="Drink credit per guest (RM)" value={s.strikes.drinkCreditCents / 100} step={0.5} />
        </div>
        <div className="stack">
          <span className="t-label muted">A cancel under 24 hours before counts as a strike for</span>
          <label className="check"><input type="checkbox" name="lateStrike_group" defaultChecked={s.strikes.lateCancelStrikeTypes.includes('group')} /><span className="t-body">Groups</span></label>
          <label className="check"><input type="checkbox" name="lateStrike_table" defaultChecked={s.strikes.lateCancelStrikeTypes.includes('table')} /><span className="t-body">Tables</span></label>
        </div>
        <h2 className="t-heading">Café details</h2>
        <Text name="cafeName" label="Name" value={s.cafeName} />
        <Text name="tagline" label="Tagline" value={s.tagline} />
        <Text name="address" label="Address" value={s.address} />
        <Text name="mapsUrl" label="Google Maps link" value={s.mapsUrl} />
        <Text name="whatsappNumber" label="WhatsApp number (digits, e.g. 60123456789)" value={s.whatsappNumber} />
        <Text name="instagram" label="Instagram handle" value={s.instagram} />
        <Text name="heroImageUrl" label="Landing photo URL" value={s.heroImageUrl} />
        <div className="bar" style={{ bottom: 60 }}><div className="bar-inner"><button className="btn btn-primary btn-block">Save settings</button></div></div>
      </form>

      <form action={signOutAction}><button className="btn btn-ghost btn-block">Sign out</button></form>
    </main>
  )
}
