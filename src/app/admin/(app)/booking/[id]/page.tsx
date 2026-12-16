import { requireOwner } from '@/lib/auth'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { sql } from '@/lib/db'
import { bookingBundle, getMenu, getSettings } from '@/lib/data'
import { counterBill } from '@/lib/owner'
import { describe } from '@/lib/notify'
import { formatTime, formatWhen } from '@/lib/time'
import { rm } from '@/lib/money'
import { displayPhone, waLink } from '@/lib/phone'
import { IconBack } from '@/components/icons'
import {
  addCounterItemAction, addWalkInAction, arrivedAction, bookingPaidAction, completeAction, guestPaidAction,
  noShowAction, ownerCancelAction, refundAction, removeItemAction, undoNoShowAction,
} from '../../../actions'
import { AdminButton, AdminForm } from '../../ui'

export const metadata = { title: 'Booking' }

export default async function BookingAdmin({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  await requireOwner()
  const { id } = await params
  const sp = await searchParams
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound()
  const [bundle, menu, s] = await Promise.all([bookingBundle(id), getMenu(true), getSettings()])
  if (!bundle) notFound()
  const { booking: b, guests, items, payments } = bundle
  const bill = counterBill(guests, items, payments)
  const [strikes] = await sql<{ strikes: number }[]>`select strikes from customers where phone = ${b.hostPhone}`
  const log = await sql<{ actor: string; action: string; createdAt: Date }[]>`select actor, action, created_at from audit_log where booking_id = ${b.id} order by created_at desc limit 15`
  const live = b.status === 'confirmed'
  const afterGrace = Date.now() >= b.startsAt.getTime() + s.graceMinutes * 60_000
  const hostGuest = guests.find((g) => g.role === 'host')

  return (
    <main className="admin-screen stack g5">
      <header className="row g2">
        <Link className="icon-btn" href={`/admin?date=${b.night}`} aria-label="Back"><IconBack /></Link>
        <div className="grow stack">
          <h1 className="t-heading">{b.hostName}</h1>
          <span className="t-caption subtle num">{describe(b)} · {formatWhen(b.startsAt)} · {b.code}</span>
        </div>
        <span className="badge" style={{ textTransform: "capitalize" }}>{b.status.replace("_", " ")}</span>
      </header>
      {sp.created && <p className="notice green">Booking added. The host has been sent their link.</p>}

      <section className="card stack g2">
        <div className="row between"><span className="t-label muted">Phone</span><span className="row g3"><a href={`tel:+${b.hostPhone}`} className="t-body num">{displayPhone(b.hostPhone)}</a><a href={waLink(b.hostPhone)} target="_blank" rel="noopener" className="link-btn">WhatsApp</a></span></div>
        {b.hostEmail && <div className="row between"><span className="t-label muted">Email</span><span className="t-body">{b.hostEmail}</span></div>}
        <div className="row between"><span className="t-label muted">Seats held</span><span className="t-body num">{b.seatsHeld}{b.wholeSpace ? ' (whole space)' : ''}</span></div>
        <div className="row between"><span className="t-label muted">Host confirmed</span><span className={`t-body ${b.hostConfirmedAt ? 'green' : 'amber'}`}>{b.hostConfirmedAt ? formatWhen(b.hostConfirmedAt) : 'Not yet'}</span></div>
        {(strikes?.strikes ?? 0) > 0 && <div className="row between"><span className="t-label muted">Strikes</span><span className="t-body red num">{strikes.strikes}</span></div>}
        {b.occasion && <div className="row between"><span className="t-label muted">Occasion</span><span className="t-body">{b.occasion}</span></div>}
        {b.notes && <p className="notice">{b.notes}</p>}
        {b.source && <span className="t-caption subtle">Source: {b.source}</span>}
        {b.payWholeBill && <p className="notice amber">The host is paying the whole bill.</p>}
        {b.convertedFromGroup && <p className="notice">Converted from a group at the order cutoff.</p>}
      </section>

      {live && (
        <section className="row g2 wrap">
          <AdminButton action={arrivedAction.bind(null, b.id, !b.arrivedAt)} className={`btn btn-sm ${b.arrivedAt ? 'btn-ghost' : 'btn-primary'}`}>{b.arrivedAt ? 'Undo arrived' : 'Arrived'}</AdminButton>
          {!b.arrivedAt && afterGrace && <AdminButton action={noShowAction.bind(null, b.id)} className="btn btn-sm btn-danger" confirm="Mark as no-show? Releases seats and adds a strike.">No-show</AdminButton>}
          {b.arrivedAt && <AdminButton action={completeAction.bind(null, b.id)} className="btn btn-sm btn-secondary">Done for the night</AdminButton>}
        </section>
      )}
      {b.status === 'no_show' && <AdminButton action={undoNoShowAction.bind(null, b.id)}>Undo no-show (removes the strike)</AdminButton>}

      {/* Counter */}
      <section className="stack g3">
        <div className="row between">
          <h2 className="t-heading">Counter</h2>
          {bill.dueCents > 0 && <AdminButton action={bookingPaidAction.bind(null, b.id)} className="btn btn-sm btn-primary">Mark all paid</AdminButton>}
        </div>
        <div className="card stack g1 num">
          <div className="row between t-body"><span className="muted">Orders</span><span>{rm(bill.totalCents)}</span></div>
          {bill.onlineCreditCents > 0 && <div className="row between t-body"><span className="muted">Prepaid online (credit)</span><span className="green">−{rm(bill.onlineCreditCents)}</span></div>}
          {bill.paidCents > 0 && <div className="row between t-body"><span className="muted">Paid at counter</span><span className="green">−{rm(bill.paidCents)}</span></div>}
          <div className="row between t-heading"><span>Due</span><span>{rm(bill.dueCents)}</span></div>
        </div>
        {bill.bills.map(({ guest, items: gi, dueCents, prepaidCents }) => (
          <article key={guest.id} className="card stack g2">
            <div className="row between">
              <span className="t-body t-medium">{guest.name}{guest.role === 'host' ? ' (host)' : ''}</span>
              <span className="row g3">
                <span className="t-body num t-strong">{rm(dueCents)}</span>
                <AdminButton action={guestPaidAction.bind(null, guest.id, !guest.paidAt)} className={`btn btn-sm ${guest.paidAt ? 'btn-ghost' : 'btn-primary'}`}>
                  {guest.paidAt ? 'Paid ✓' : 'Mark paid'}
                </AdminButton>
              </span>
            </div>
            {gi.map((i) => (
              <div key={i.id} className="row between t-caption num">
                <span className={i.prepaid ? 'subtle' : 'muted'}>{i.qty}× {i.name}{i.addedAtCounter ? ' · on the night' : ''}{i.prepaid ? ' · paid online' : ''}</span>
                <span className="row g2">
                  <span className="muted">{rm(i.unitPriceCents * i.qty)}</span>
                  {!i.prepaid && <AdminButton action={removeItemAction.bind(null, i.id)} className="link-btn danger" confirm={`Remove ${i.name}?`}>×</AdminButton>}
                </span>
              </div>
            ))}
            {prepaidCents > 0 && <span className="t-caption subtle num">{rm(prepaidCents)} already paid online</span>}
          </article>
        ))}
        {(live || b.status === 'completed') && (
          <AdminForm action={addCounterItemAction.bind(null, b.id)} className="card stack g2">
            <span className="t-label muted">Add on the night</span>
            <select name="guestId" className="select input" required defaultValue={hostGuest?.id}>
              {bill.bills.map(({ guest }) => <option key={guest.id} value={guest.id}>{guest.name}</option>)}
            </select>
            <div className="row g2">
              <select name="menuItemId" className="select input grow" required>
                {menu.filter((m) => !m.prepaid).map((m) => <option key={m.id} value={m.id}>{m.name} · {rm(m.priceCents)}</option>)}
              </select>
              <input name="qty" type="number" min={1} max={50} defaultValue={1} className="input num" style={{ width: 80 }} aria-label="Quantity" />
            </div>
            <button className="btn btn-sm btn-secondary">Add item</button>
          </AdminForm>
        )}
        {(live || b.status === 'completed') && (
          <AdminForm action={addWalkInAction.bind(null, b.id)} className="row g2">
            <input name="name" className="input grow" placeholder="Add a guest at the counter" aria-label="Guest name" required />
            <button className="btn btn-sm btn-secondary">Add</button>
          </AdminForm>
        )}
      </section>

      {/* Payments */}
      {payments.length > 0 && (
        <section className="stack g3">
          <h2 className="t-heading">Online payments</h2>
          {payments.map((p) => (
            <article key={p.id} className="card stack g2">
              <div className="row between">
                <span className="t-body">{p.kind.replace('_', ' ')} · {rm(p.amountCents)}</span>
                <span className={`badge ${p.status === 'completed' ? 'green' : p.status === 'pending' ? 'amber' : ''}`}>{p.status}</span>
              </div>
              {p.refundedCents > 0 && <span className="t-caption amber num">Refunded {rm(p.refundedCents)}</span>}
              {p.status === 'completed' && p.amountCents > p.refundedCents && (
                <AdminForm action={refundAction.bind(null, p.id)} className="row g2 wrap" confirm="Refund this amount through HitPay?">
                  <input name="amount" className="input num" inputMode="decimal" placeholder="RM" defaultValue={((p.amountCents - p.refundedCents) / 100).toFixed(2)} style={{ width: 110 }} aria-label="Refund amount (RM)" />
                  <input name="reason" className="input grow" placeholder="Reason (goodwill, etc.)" aria-label="Reason" />
                  <button className="btn btn-sm btn-secondary">Refund</button>
                </AdminForm>
              )}
            </article>
          ))}
        </section>
      )}

      {(live || b.status === 'pending_payment') && (
        <section className="stack g2">
          <h2 className="t-label upper subtle">Cancel</h2>
          <AdminForm action={ownerCancelAction.bind(null, b.id)} className="stack g2" confirm="Cancel this booking? Everyone is told and anything prepaid is refunded in full.">
            <input name="reason" className="input" placeholder="Reason shown to the host" aria-label="Reason" />
            <button className="btn btn-sm btn-danger">Cancel booking and refund</button>
          </AdminForm>
        </section>
      )}

      <section className="stack g2">
        <h2 className="t-label upper subtle">History</h2>
        <div className="stack g1">
          {log.map((l, i) => <span key={i} className="t-caption subtle num">{formatWhen(l.createdAt)} · {l.actor} · {l.action.replace(/_/g, ' ')}</span>)}
        </div>
        <span className="t-caption subtle">Booked {formatWhen(b.createdAt)} ({b.createdBy}) · ends {formatTime(b.endsAt)}</span>
      </section>
    </main>
  )
}
