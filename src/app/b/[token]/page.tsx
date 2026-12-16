import Link from 'next/link'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import type { Metadata } from 'next'
import {
  addCakeAction, addFriendAction, cancelAction, confirmAction, groupPayAction, leaveAction,
  payWholeBillAction, removeGuestAction, retryPayAction, saveOrderAction, saveOrderForAction,
} from '@/app/actions'
import { cancelPreview, loadByToken } from '@/lib/bookings'
import { getMenu, getSettings, headcount, type GuestItem } from '@/lib/data'
import { describe, inviteUrl } from '@/lib/notify'
import { hostCanChange, itemLeadOk, orderCutoff, ordersOpen } from '@/lib/rules'
import { formatDay, formatTime, formatWhen, mytDate } from '@/lib/time'
import { rm } from '@/lib/money'
import { waLink } from '@/lib/phone'
import { LiveRefresh } from '@/components/LiveRefresh'
import { ShareInvite } from '@/components/ShareInvite'
import { IconCalendar, IconCheck, IconPin, IconWhatsApp } from '@/components/icons'
import type { Cart, MenuLite } from '@/components/types'
import { ActionButton, AddFriend, CopyCode, OrderEditor, Toggle } from './client'

export const metadata: Metadata = { title: 'My booking', robots: { index: false } }

const STATUS: Record<string, { label: string; tone: string }> = {
  pending_payment: { label: 'Awaiting payment', tone: 'amber' },
  confirmed: { label: 'Booked', tone: 'green' },
  cancelled: { label: 'Cancelled', tone: 'red' },
  expired: { label: 'Not completed', tone: 'red' },
  completed: { label: 'Done', tone: '' },
  no_show: { label: 'Released', tone: 'red' },
}

const first = (n: string) => n.trim().split(/\s+/)[0]

export default async function BookingPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await connection()
  const { token } = await params
  const sp = await searchParams
  const ctx = await loadByToken(token)
  if (!ctx) notFound()
  const [s, menuAll] = await Promise.all([getSettings(), getMenu()])
  const { booking: b, me, guests, items, payments } = ctx
  const now = new Date()
  const isHost = me.role === 'host'
  const live = b.status === 'confirmed'
  const meActive = isHost || me.status === 'joined' || me.status === 'ordered'
  const hc = headcount(guests, items)
  const open = live && ordersOpen(s, b.type, b.startsAt, now)
  const cutoff = orderCutoff(s, b.type, b.startsAt)
  const canChange = isHost && live && hostCanChange(s, b.type, b.startsAt, now)
  const menu: MenuLite[] = menuAll
    .filter((m) => m.bookingTypes.includes(b.type))
    .map((m) => ({ id: m.id, name: m.name, description: m.description, category: m.category, priceCents: m.priceCents, imageUrl: m.imageUrl, prepaid: m.prepaid, leadDays: m.leadDays, bookingTypes: m.bookingTypes }))
  const regular = menu.filter((m) => !m.prepaid)
  const cakes = menu.filter((m) => m.prepaid && itemLeadOk(m.leadDays, b.startsAt, now))
  const mine = items.filter((i) => i.guestId === me.id)
  const cartOf = (list: GuestItem[]): Cart =>
    list.filter((i) => !i.prepaid && !i.addedAtCounter && i.menuItemId).reduce<Cart>((c, i) => ({ ...c, [i.menuItemId!]: (c[i.menuItemId!] ?? 0) + i.qty }), {})
  const pendingPay = payments.find((p) => p.status === 'pending' && p.checkoutUrl)
  const status = STATUS[b.status]
  const isToday = b.night === mytDate(now)
  const confirmWindow = b.type === 'group' ? now >= cutoff : isToday || sp.confirm === '1'
  const askConfirm = isHost && live && !b.hostConfirmedAt && (confirmWindow || sp.confirm === '1') && b.startsAt > now
  const preview = isHost && live ? await cancelPreview(b.id, 'host') : null
  const contact = waLink(s.whatsappNumber, `Hi Brewllo, about my booking ${b.code} (${formatWhen(b.startsAt)}).`)
  const groupOrderCents = items.filter((i) => !i.prepaid && !i.addedAtCounter).reduce((t, i) => t + i.unitPriceCents * i.qty, 0)
  const showHeadcount = b.type !== 'catering'
  const pct = Math.min(1, hc.joined / Math.max(1, b.expectedHeadcount))

  return (
    <main className="screen no-bar">
      {((live && showHeadcount) || b.status === 'pending_payment') && <LiveRefresh code={b.code} pollMs={b.status === 'pending_payment' ? 4000 : 20000} />}
      <header className="row between" style={{ minHeight: 44 }}>
        <Link href="/" className="brand">{s.cafeName}</Link>
        <span className={`badge ${status.tone}`}><span className="dot" />{status.label}</span>
      </header>

      {sp.new === '1' && isHost && live && (
        <section className="stack g2 mt4 center rise" style={{ alignItems: 'center' }}>
          <span className="pop" style={{ width: 56, height: 56, borderRadius: 999, background: 'var(--green-soft)', color: 'var(--green)', display: 'grid', placeItems: 'center' }}><IconCheck size={28} /></span>
          <h1 className="t-title">You&rsquo;re booked</h1>
          <p className="t-body muted">{b.type === 'catering' ? 'Paid and confirmed. We’ll be in touch about the details.' : 'Now invite your friends so they can pick their own food and drinks.'}</p>
        </section>
      )}
      {sp.joined === '1' && !isHost && meActive && (
        <section className="stack g2 mt4 center rise" style={{ alignItems: 'center' }}>
          <span className="pop" style={{ width: 56, height: 56, borderRadius: 999, background: 'var(--green-soft)', color: 'var(--green)', display: 'grid', placeItems: 'center' }}><IconCheck size={28} /></span>
          <h1 className="t-title">You&rsquo;re in</h1>
          <p className="t-body muted">{open ? 'Pick your food and drinks below. You pay at the counter after.' : 'See you there.'}</p>
        </section>
      )}
      {sp.changed === '1' && <p className="notice green mt4">Booking changed. Everyone has been told.</p>}

      {/* Ticket */}
      <section className="ticket mt4 rise-2">
        <div className="ticket-top stack g2">
          <span className="t-label upper subtle">{isHost ? 'Your booking' : `${first(b.hostName)}’s booking`}</span>
          <h2 className="t-title">{titleOf(b)}</h2>
          <p className="t-body-lg num">{formatDay(b.startsAt, true)} · {formatTime(b.startsAt)}</p>
          <p className="row g2 t-body muted"><IconPin size={18} /> {s.mapsUrl ? <a href={s.mapsUrl} target="_blank" rel="noopener">{s.address}</a> : s.address}</p>
        </div>
        <div className="ticket-cut" />
        <div className="ticket-bottom row between">
          <div className="stack">
            <span className="t-caption subtle">Booking code</span>
            <CopyCode code={b.code} />
          </div>
          {live && meActive && (
            <a className="btn btn-sm btn-secondary" href={`/api/calendar/${token}`}><IconCalendar size={18} /> Add to calendar</a>
          )}
        </div>
      </section>

      {!meActive && <p className="notice mt4">{me.status === 'left' ? 'You left this booking.' : 'The host removed you from this booking.'}</p>}

      {b.status === 'pending_payment' && isHost && (
        <section className="stack g3 mt4">
          <p className="notice amber">Your seats are held until {b.holdExpiresAt ? formatTime(b.holdExpiresAt) : 'soon'} while you pay. If you&rsquo;ve paid, this page updates in a moment.</p>
          {pendingPay && <ActionButton action={retryPayAction.bind(null, token, pendingPay.id)} label={`Pay ${rm(pendingPay.amountCents)}`} className="btn btn-primary btn-block" />}
        </section>
      )}

      {(b.status === 'cancelled' || b.status === 'expired') && (
        <section className="stack g3 mt4">
          <p className="notice red">{b.status === 'cancelled' ? `This booking was cancelled${b.cancelledBy === 'brewllo' ? ' by Brewllo' : ''}.${b.cancelReason ? ` ${b.cancelReason}` : ''}` : 'This booking wasn’t completed, so the seats were released.'}</p>
          <Link href="/book/type" className="btn btn-primary btn-block">Book again</Link>
        </section>
      )}

      {askConfirm && (
        <section className="card stack g3 mt4 rise" style={{ borderColor: 'var(--accent)' }}>
          <h2 className="t-heading">{b.type === 'group' ? 'Confirm your group' : 'Still coming?'}</h2>
          <p className="t-body muted">
            {b.type === 'group'
              ? `Orders are in: ${hc.joined} joined and ${hc.ordered} ordered. Confirm and we’ll start prepping.`
              : `Let us know you’re coming at ${formatTime(b.startsAt)} so we keep your seats.`}
          </p>
          <ActionButton action={confirmAction.bind(null, token)} label="Confirm" className="btn btn-primary btn-block" />
          {preview && (
            <ActionButton action={cancelAction.bind(null, token)} label="I can't make it" className="btn btn-ghost btn-block" danger confirmLabel="Cancel booking"
              confirm={{ title: 'Cancel this booking?', body: <CancelBody summary={preview.summary} strike={preview.strike} /> }} />
          )}
        </section>
      )}
      {isHost && live && b.hostConfirmedAt && <p className="notice green mt4">Confirmed. See you {isToday ? 'tonight' : formatDay(b.startsAt)}!</p>}

      {isHost && live && b.requiresPrepay === 'group_order' && (
        <section className="card stack g3 mt4">
          <h2 className="t-heading">Pay the group&rsquo;s order online</h2>
          <p className="t-body muted">Because of a past no-show, this group&rsquo;s order is paid online once orders close ({formatWhen(cutoff)}).</p>
          {now >= cutoff && groupOrderCents > 0 && <ActionButton action={groupPayAction.bind(null, token)} label={`Pay ${rm(groupOrderCents)}`} className="btn btn-primary btn-block" />}
        </section>
      )}

      {/* Invite + live headcount */}
      {showHeadcount && live && (
        <section className="stack g3 mt5">
          {isHost && open && (
            <ShareInvite url={inviteUrl(b.code)} text={`Join my Brewllo booking on ${formatWhen(b.startsAt)} and pick your food and drinks:`} />
          )}
          <div className="card stack g3">
            <div className="row between">
              <div className="headcount" aria-live="polite">
                <span className="big tick" key={hc.joined}>{hc.joined}</span>
                <span className="t-body muted">of {b.expectedHeadcount} joined · <span className="tick" key={`o${hc.ordered}`}>{hc.ordered}</span> ordered</span>
              </div>
              <span className="row g2 t-caption subtle"><span className="live-dot" />Live</span>
            </div>
            <div className="meter"><span style={{ transform: `scaleX(${pct})` }} /></div>
            <ul className="list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {hc.active.map((g) => {
                const gi = items.filter((i) => i.guestId === g.id)
                const showItems = isHost || g.id === me.id
                return (
                  <li key={g.id} className="list-row" style={{ alignItems: 'flex-start' }}>
                    <span className={`avatar ${g.role === 'host' ? 'host' : ''}`}>{first(g.name).slice(0, 1).toUpperCase()}</span>
                    <span className="grow stack g1">
                      <span className="row g2">
                        <span className="t-body t-medium">{first(g.name)}{g.id === me.id ? ' (you)' : ''}</span>
                        {g.role === 'host' && <span className="badge accent">Host</span>}
                        {gi.length > 0 ? <span className="badge green">Ordered</span> : <span className="badge">No order yet</span>}
                      </span>
                      {showItems && gi.length > 0 && (
                        <span className="t-caption subtle num">{gi.map((i) => `${i.qty}× ${i.name}`).join(', ')}</span>
                      )}
                      {isHost && g.addedByHost && open && (
                        <span className="mt1">
                          <OrderEditor menu={regular} initial={cartOf(gi)} save={saveOrderForAction.bind(null, token, g.id)} title={`Order for ${first(g.name)}`} />
                        </span>
                      )}
                    </span>
                    {isHost && g.role === 'guest' && open && (
                      <ActionButton action={removeGuestAction.bind(null, token, g.id)} label="Remove" className="link-btn danger" danger confirmLabel="Remove"
                        confirm={{ title: `Remove ${first(g.name)}?`, body: 'Their order is removed too.' }} />
                    )}
                  </li>
                )
              })}
            </ul>
            {isHost && open && <AddFriend action={addFriendAction.bind(null, token)} />}
            {open ? (
              <p className="t-caption subtle">Joining and ordering close {formatDay(cutoff)} at {formatTime(cutoff)}.</p>
            ) : (
              <p className="t-caption subtle">Orders are closed. Changes go through Brewllo on WhatsApp.</p>
            )}
          </div>
        </section>
      )}

      {/* My order */}
      {meActive && (live || b.status === 'pending_payment') && (
        <section className="stack g3 mt5">
          <h2 className="t-heading">{isHost ? 'Your order' : 'My order'}</h2>
          {mine.length ? (
            <div className="card stack g2">
              {mine.map((i) => (
                <div key={i.id} className="row between t-body num">
                  <span>{i.qty} × {i.name}{i.prepaid && <span className="badge accent" style={{ marginLeft: 8 }}>Paid online</span>}</span>
                  <span className="muted">{rm(i.unitPriceCents * i.qty)}</span>
                </div>
              ))}
              {mine.some((i) => !i.prepaid) && b.type !== 'catering' && (
                <>
                  <hr className="divider" />
                  <div className="row between t-body num"><span className="muted">Pay at the counter</span><span>{rm(mine.filter((i) => !i.prepaid).reduce((t, i) => t + i.unitPriceCents * i.qty, 0))}</span></div>
                </>
              )}
            </div>
          ) : (
            <p className="t-body muted">{open ? (b.type === 'group' ? 'Pick your food and drinks before orders close.' : 'Nothing yet. Pick now, or order on the night.') : 'No pre-order.'}</p>
          )}
          {open && live && b.type !== 'catering' && (
            <OrderEditor menu={regular} initial={cartOf(mine)} save={saveOrderAction.bind(null, token)} title={mine.some((i) => !i.prepaid) ? 'Change my order' : 'Pick food and drinks'} />
          )}
          {isHost && live && cakes.length > 0 && b.type !== 'catering' && (
            <OrderEditor menu={cakes} initial={{}} save={addCakeAction.bind(null, token)} title="Add a whole cake" saveLabel="Continue to payment" emptyOk={false} />
          )}
        </section>
      )}

      {isHost && live && b.type !== 'catering' && (
        <section className="mt4">
          <Toggle on={b.payWholeBill} action={payWholeBillAction.bind(null, token)} label="I'll pay the whole bill" hint="Otherwise everyone pays for their own order at the counter." />
        </section>
      )}

      {/* Manage */}
      <section className="stack g3 mt5">
        {canChange && <Link href={`/b/${token}/change`} className="btn btn-secondary btn-block">Change date, time or headcount</Link>}
        {isHost && live && !canChange && b.type !== 'catering' && <p className="t-caption subtle">Changes this close to the booking go through Brewllo on WhatsApp.</p>}
        <a href={contact} target="_blank" rel="noopener" className="btn btn-ghost btn-block"><IconWhatsApp /> Message Brewllo</a>
        {isHost && live && preview && !askConfirm && (
          <ActionButton action={cancelAction.bind(null, token)} label="Cancel booking" className="link-btn danger" danger confirmLabel="Cancel booking"
            confirm={{ title: 'Cancel this booking?', body: <CancelBody summary={preview.summary} strike={preview.strike} /> }} />
        )}
        {!isHost && meActive && live && open && (
          <ActionButton action={leaveAction.bind(null, token)} label="Leave this booking" className="link-btn danger" danger confirmLabel="Leave"
            confirm={{ title: 'Leave this booking?', body: `Your order is removed and ${first(b.hostName)} sees you've left.` }} />
        )}
      </section>

      <p className="t-caption subtle mt5 center">Keep this link: it&rsquo;s your way back to this booking. Lost it? Use Find my booking.</p>
    </main>
  )
}

function titleOf(b: { type: string; expectedHeadcount: number; wholeSpace: boolean }) {
  if (b.type === 'catering') return `Catering for ${b.expectedHeadcount}`
  if (b.type === 'group') return b.wholeSpace ? `Whole space · ${b.expectedHeadcount} people` : `Group of ${b.expectedHeadcount}`
  return `Table for ${b.expectedHeadcount}`
}

function CancelBody({ summary, strike }: { summary: string; strike: boolean }) {
  return (
    <div className="stack g2">
      <p>Everyone in the booking is told. {summary}.</p>
      {strike && <p className="amber">This is under 24 hours before, so it counts as a no-show strike.</p>}
    </div>
  )
}
