'use client'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { submitBooking } from '../actions'
import { MenuPicker } from '@/components/MenuPicker'
import { IconBack, IconCatering, IconGroup, IconTable } from '@/components/icons'
import { cartCount, cartLines, cartTotal, type Cart, type MenuLite } from '@/components/types'
import type { NightInfo, TimeOption } from '@/lib/rules'
import { headcountLimits, type BookingType, type Settings } from '@/lib/settings-schema'
import { formatDay, formatHm, mytInstant } from '@/lib/time'
import { rm } from '@/lib/money'

import { STEPS, type Step } from './steps'

type Draft = {
  type?: BookingType
  date?: string
  dateSeatsLeft?: number
  headcount?: number
  wholeSpace?: boolean
  time?: string
  cart: Cart
  name: string
  phone: string // local part after +60, or a full international number starting with +
  email: string
  occasion: string
  notes: string
  accepted: boolean
  source?: string
  savedAt?: number
}

const EMPTY: Draft = { cart: {}, name: '', phone: '', email: '', occasion: '', notes: '', accepted: false }
const KEY = 'brewllo-draft-v1'
const DAY_MS = 86_400_000

type Ctx = {
  s: Settings
  menu: MenuLite[]
  draft: Draft
  set: (patch: Partial<Draft>) => void
  go: (step: Step) => void
  back: (from: Step) => void
  dir: 'fwd' | 'back'
  hydrated: boolean
  reset: () => void
}
const BookingCtx = createContext<Ctx | null>(null)
const useBooking = () => useContext(BookingCtx)!

export function BookingProvider({ settings, menu, children }: { settings: Settings; menu: MenuLite[]; children: React.ReactNode }) {
  const router = useRouter()
  const params = useSearchParams()
  const [draft, setDraft] = useState<Draft>(EMPTY)
  const [hydrated, setHydrated] = useState(false)
  const [dir, setDir] = useState<'fwd' | 'back'>('fwd')
  const depth = useRef(0)

  useEffect(() => {
    let d: Draft = EMPTY
    try {
      const raw = localStorage.getItem(KEY)
      if (raw) {
        const saved = JSON.parse(raw) as Draft
        if (saved.savedAt && Date.now() - saved.savedAt < DAY_MS) d = { ...EMPTY, ...saved }
      }
    } catch {
      /* ignore */
    }
    const t = params.get('type') as BookingType | null
    if (t && ['table', 'group', 'catering'].includes(t) && t !== d.type) d = { ...d, type: t, headcount: undefined, time: undefined, wholeSpace: false }
    const date = params.get('date')
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date !== d.date) d = { ...d, date, time: undefined, dateSeatsLeft: undefined }
    const src = params.get('src')
    if (src) d = { ...d, source: src.slice(0, 120) }
    setDraft(d)
    setHydrated(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!hydrated) return
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...draft, savedAt: Date.now() }))
    } catch {
      /* private mode */
    }
  }, [draft, hydrated])

  const set = useCallback((patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch })), [])
  const go = useCallback(
    (step: Step) => {
      setDir('fwd')
      depth.current += 1
      router.push(`/book/${step}`, { scroll: true })
    },
    [router],
  )
  const back = useCallback(
    (from: Step) => {
      setDir('back')
      const i = STEPS.indexOf(from)
      if (depth.current > 0) {
        depth.current -= 1
        router.back()
      } else if (i > 0) router.replace(`/book/${STEPS[i - 1]}`)
      else router.push('/')
    },
    [router],
  )
  const reset = useCallback(() => {
    try {
      localStorage.removeItem(KEY)
    } catch {}
    setDraft(EMPTY)
  }, [])

  const value = useMemo(() => ({ s: settings, menu, draft, set, go, back, dir, hydrated, reset }), [settings, menu, draft, set, go, back, dir, hydrated, reset])
  return <BookingCtx.Provider value={value}>{children}</BookingCtx.Provider>
}

/** The first step whose answer is missing, so deep links and reloads land somewhere valid. */
function firstMissing(d: Draft): Step | null {
  if (!d.type) return 'type'
  if (!d.date) return 'date'
  if (!d.headcount) return 'size'
  if (!d.time) return 'time'
  return null
}

const TITLES: Record<Step, string> = {
  type: 'What are you booking?',
  date: 'Pick a night',
  size: 'How many people?',
  time: 'What time?',
  order: 'Your picks',
  details: 'Your details',
  review: 'Review and book',
}

export function BookingStep({ step }: { step: Step }) {
  const ctx = useBooking()
  const router = useRouter()
  const { draft, hydrated, dir } = ctx
  const idx = STEPS.indexOf(step)

  useEffect(() => {
    if (!hydrated) return
    const miss = firstMissing(draft)
    if (miss && STEPS.indexOf(miss) < idx) router.replace(`/book/${miss}`)
  }, [hydrated, draft, idx, router])

  // The first step needs nothing saved on the phone, so it renders straight from the server.
  if (!hydrated && step !== 'type') return <main className="screen" aria-busy="true" />

  return (
    <main className="screen">
      <div className="topbar">
        <button type="button" className="icon-btn" onClick={() => ctx.back(step)} aria-label="Back">
          <IconBack />
        </button>
        <div className="progress" role="progressbar" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={idx + 1} aria-label={`Step ${idx + 1} of ${STEPS.length}`}>
          <span style={{ transform: `scaleX(${(idx + 1) / STEPS.length})` }} />
        </div>
        <span className="t-caption subtle num">{idx + 1}/{STEPS.length}</span>
      </div>
      <div key={step} className={dir === 'back' ? 'enter-back' : 'enter'}>
        <h1 className="t-title">{step === 'order' ? orderTitle(draft.type) : TITLES[step]}</h1>
        <div className="mt5">
          {step === 'type' && <TypeStep />}
          {step === 'date' && <DateStep />}
          {step === 'size' && <SizeStep />}
          {step === 'time' && <TimeStep />}
          {step === 'order' && <OrderStep />}
          {step === 'details' && <DetailsStep />}
          {step === 'review' && <ReviewStep />}
        </div>
      </div>
    </main>
  )
}

function orderTitle(t?: BookingType) {
  return t === 'catering' ? 'Your catering order' : t === 'group' ? 'Your own order' : 'Pre-order (optional)'
}

function Bar({ children, meta }: { children: React.ReactNode; meta?: React.ReactNode }) {
  return (
    <div className="bar">
      <div className="bar-inner">
        {meta && <div className="bar-meta">{meta}</div>}
        {children}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
function TypeStep() {
  const { s, draft, set, go } = useBooking()
  const pick = (type: BookingType) => {
    if (type !== draft.type) {
      set({ type, headcount: undefined, time: undefined, wholeSpace: false, dateSeatsLeft: undefined, cart: {} })
    }
    go('date')
  }
  const opts: { t: BookingType; icon: React.ReactNode; title: string; text: string; rule: string }[] = [
    { t: 'table', icon: <IconTable />, title: 'Table', text: `${s.table.min} to ${s.table.max} people`, rule: 'Free. Pre-order if you like, pay at the counter.' },
    { t: 'group', icon: <IconGroup />, title: 'Group', text: `${s.group.min} to ${s.group.max} people`, rule: `Book ${s.group.leadDays}+ days ahead. Everyone orders online, pays at the counter after.` },
    { t: 'catering', icon: <IconCatering />, title: 'Catering', text: 'One order for your event', rule: `Book ${s.catering.leadDays}+ days ahead. Paid in full online.` },
  ]
  return (
    <div className="stack g3" role="radiogroup" aria-label="Booking type">
      {opts.map((o) => (
        <button key={o.t} type="button" role="radio" aria-checked={draft.type === o.t} className="choice" onClick={() => pick(o.t)}>
          <span className="choice-icon">{o.icon}</span>
          <span className="stack g1 grow">
            <span className="row between">
              <span className="t-body-lg t-strong">{o.title}</span>
              <span className="t-label muted num">{o.text}</span>
            </span>
            <span className="t-body muted">{o.rule}</span>
          </span>
        </button>
      ))}
    </div>
  )
}

function useJson<T>(url: string | null): { data: T | null; error: boolean } {
  const [state, setState] = useState<{ url: string | null; data: T | null; error: boolean }>({ url: null, data: null, error: false })
  useEffect(() => {
    if (!url) return
    let live = true
    fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((data) => live && setState({ url, data, error: false }))
      .catch(() => live && setState({ url, data: null, error: true }))
    return () => {
      live = false
    }
  }, [url])
  return state.url === url ? state : { data: null, error: false }
}

function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div className="stack g2" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} style={{ height: 84, borderRadius: 12, background: 'var(--surface)', animation: 'pulse 1.4s ease-in-out infinite', animationDelay: `${i * 120}ms` }} />
      ))}
    </div>
  )
}

function DateStep() {
  const { s, draft, set, go } = useBooking()
  const type = draft.type!
  const lim = headcountLimits(s, type)
  const seats = type === 'table' ? 1 : lim.min
  const { data, error } = useJson<{ nights: NightInfo[] }>(`/api/availability?type=${type}&seats=${seats}`)
  if (error) return <p className="notice red">Couldn't load open nights. Check your connection and try again.</p>
  if (!data) return <Loading />
  const nights = data.nights
  // Group by month, hide leading closed days to keep the strip short.
  const months = new Map<string, NightInfo[]>()
  for (const n of nights) {
    const m = new Intl.DateTimeFormat('en-MY', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${n.date}T00:00:00Z`))
    months.set(m, [...(months.get(m) ?? []), n])
  }
  const pick = (n: NightInfo) => {
    set({ date: n.date, dateSeatsLeft: n.seatsLeft, time: undefined, headcount: draft.headcount && draft.headcount <= n.seatsLeft ? draft.headcount : undefined })
    go('size')
  }
  const firstOpen = nights.find((n) => n.status === 'open')
  return (
    <div className="stack g4">
      {!firstOpen && <p className="notice">No open nights for this booking type right now. Message us on WhatsApp and we'll help.</p>}
      {[...months.entries()].map(([m, list]) => (
        <section key={m} className="stack g2">
          <h2 className="t-label upper subtle month-label">{m}</h2>
          <div className="dates" role="radiogroup" aria-label={m}>
            {list.map((n) => {
              const d = new Date(`${n.date}T00:00:00Z`)
              const ok = n.status === 'open'
              const note = ok ? n.reason : n.status === 'closed' ? 'Closed' : n.reason
              return (
                <button
                  key={n.date}
                  type="button"
                  role="radio"
                  className="date"
                  aria-checked={draft.date === n.date && ok}
                  disabled={!ok}
                  onClick={() => pick(n)}
                  aria-label={`${formatDay(n.date, true)}${ok ? '' : `, ${note}`}`}
                >
                  <span className="dow">{d.toLocaleDateString('en-MY', { weekday: 'short', timeZone: 'UTC' })}</span>
                  <span className="dnum">{d.getUTCDate()}</span>
                  <span className="dnote">{note}</span>
                </button>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}

function SizeStep() {
  const { s, draft, set, go } = useBooking()
  const type = draft.type!
  const lim = headcountLimits(s, type)
  const max = Math.max(lim.min, Math.min(lim.max, draft.dateSeatsLeft ?? lim.max))
  const [n, setN] = useState(Math.min(max, Math.max(lim.min, draft.headcount ?? (type === 'table' ? 2 : lim.min))))
  const [whole, setWhole] = useState(!!draft.wholeSpace)
  const capped = max < lim.max
  return (
    <div className="stack g5">
      <p className="t-body muted">{type === 'group' ? 'Your expected headcount holds the seats. Friends join with your invite link.' : 'This holds the seats. You can change it later.'}</p>
      <div className="stack g2" style={{ alignItems: 'center', paddingBlock: 16 }}>
        <div className="stepper">
          <button type="button" aria-label="Fewer people" disabled={n <= lim.min} onClick={() => setN((v) => Math.max(lim.min, v - 1))}>−</button>
          <span className="value tick" key={n} aria-live="polite">{n}</span>
          <button type="button" aria-label="More people" disabled={n >= max} onClick={() => setN((v) => Math.min(max, v + 1))}>+</button>
        </div>
        <span className="t-caption subtle num">{lim.min} to {max} people{capped ? ` (${max} seats left that night)` : ''}</span>
      </div>
      {type === 'group' && s.group.allowWholeSpace && (draft.dateSeatsLeft ?? s.totalSeats) >= s.totalSeats && (
        <label className="check card">
          <input type="checkbox" checked={whole} onChange={(e) => setWhole(e.target.checked)} />
          <span className="stack g1">
            <span className="t-body t-medium">Book the whole space</span>
            <span className="t-caption subtle">All {s.totalSeats} seats are yours. Otherwise, seats your group doesn't use stay open for tables.</span>
          </span>
        </label>
      )}
      <Bar>
        <button type="button" className="btn btn-primary btn-block" onClick={() => { set({ headcount: n, wholeSpace: whole, time: draft.headcount === n ? draft.time : undefined }); go('time') }}>
          Continue
        </button>
      </Bar>
    </div>
  )
}

function TimeStep() {
  const { s, draft, set, go } = useBooking()
  const seats = draft.wholeSpace ? s.totalSeats : draft.headcount!
  const { data, error } = useJson<{ times: TimeOption[] }>(`/api/availability?type=${draft.type}&seats=${seats}&date=${draft.date}`)
  if (error) return <p className="notice red">Couldn't load times. Try again.</p>
  if (!data) return <Loading rows={2} />
  const ok = data.times.filter((t) => t.ok)
  return (
    <div className="stack g4">
      <p className="t-body muted">
        {formatDay(draft.date!, true)} · {draft.headcount} {draft.headcount === 1 ? 'person' : 'people'} · {s.seatingMinutes / 60} hours
      </p>
      {ok.length ? (
        <div className="chips" role="radiogroup" aria-label="Start time">
          {ok.map((t) => (
            <button key={t.time} type="button" role="radio" aria-checked={draft.time === t.time} className="chip" style={{ minWidth: 88 }}
              onClick={() => { set({ time: t.time }); go('order') }}>
              {formatHm(t.time)}
            </button>
          ))}
        </div>
      ) : (
        <div className="notice amber">No times have {seats} seats free that night. Try fewer people or another night.</div>
      )}
    </div>
  )
}

function OrderStep() {
  const { s, menu, draft, set, go } = useBooking()
  const type = draft.type!
  const startsAt = mytInstant(draft.date!, draft.time!)
  const items = menu.filter((m) => m.bookingTypes.includes(type))
  const total = cartTotal(draft.cart, items)
  const count = cartCount(draft.cart)
  const prepaid = items.filter((m) => m.prepaid).reduce((t, m) => t + (draft.cart[m.id] ?? 0) * m.priceCents, 0)
  const needOrder = type !== 'table'
  const hasMain = items.some((m) => !m.prepaid && (draft.cart[m.id] ?? 0) > 0)
  const leadReason = (m: MenuLite) =>
    m.leadDays && startsAt.getTime() - Date.now() < m.leadDays * 86_400_000 ? `Needs ${m.leadDays} days' notice` : null
  return (
    <div className="stack g3">
      <p className="t-body muted">
        {type === 'table' && 'Pick now so it’s ready, or skip and order on the night. You pay at the counter.'}
        {type === 'group' && `Pick your own food and drinks. Friends pick theirs with your invite link. Orders close ${s.group.orderCutoffHours} hours before.`}
        {type === 'catering' && 'Choose your catering. It’s paid in full online when you book.'}
      </p>
      <MenuPicker items={items} cart={draft.cart} onChange={(cart) => set({ cart })} disabledReason={leadReason} />
      <Bar
        meta={count > 0 ? (
          <>
            <span className="t-label muted num">{count} item{count === 1 ? '' : 's'}{prepaid > 0 && type !== 'catering' ? ` · ${rm(prepaid)} paid online` : ''}</span>
            <span className="t-body t-strong num">{rm(total)}</span>
          </>
        ) : undefined}
      >
        <button type="button" className="btn btn-primary btn-block" disabled={needOrder && !hasMain} onClick={() => go('details')}>
          {count === 0 && type === 'table' ? 'Skip for now' : needOrder && !hasMain ? 'Pick at least one item' : 'Continue'}
        </button>
      </Bar>
    </div>
  )
}

const OCCASIONS = ['Hangout', 'Birthday', 'Celebration', 'Work', 'Date night']

function fullPhone(p: string) {
  const v = p.trim()
  if (v.startsWith('+')) return v
  return `+60${v.replace(/^0+/, '')}`
}

function DetailsStep() {
  const { draft, set, go } = useBooking()
  const [touched, setTouched] = useState(false)
  const digits = fullPhone(draft.phone).replace(/\D/g, '')
  const errors = {
    name: draft.name.trim().length < 2 ? 'Please enter your name.' : '',
    phone: digits.length < 10 || digits.length > 15 ? 'Please enter a valid phone number.' : '',
    email: draft.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email) ? 'Please check your email.' : '',
  }
  const valid = !errors.name && !errors.phone && !errors.email
  return (
    <form className="stack g4" onSubmit={(e) => { e.preventDefault(); setTouched(true); if (valid) go('review') }} noValidate>
      <p className="t-body muted">No account or password. We send your booking link by WhatsApp.</p>
      <div className="field">
        <label htmlFor="name">Name</label>
        <input id="name" className="input" autoComplete="name" value={draft.name} onChange={(e) => set({ name: e.target.value })} aria-invalid={touched && !!errors.name} />
        {touched && errors.name && <span className="error-text">{errors.name}</span>}
      </div>
      <div className="field">
        <label htmlFor="phone">WhatsApp number</label>
        <div className="input-group">
          {!draft.phone.startsWith('+') && <span className="prefix num">+60</span>}
          <input id="phone" className="input num" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="12 345 6789" value={draft.phone}
            onChange={(e) => set({ phone: e.target.value })} aria-invalid={touched && !!errors.phone} />
        </div>
        {touched && errors.phone ? <span className="error-text">{errors.phone}</span> : <span className="hint">Not in Malaysia? Start with + and your country code.</span>}
      </div>
      <div className="field">
        <label htmlFor="email">Email (optional, as backup)</label>
        <input id="email" className="input" type="email" inputMode="email" autoComplete="email" value={draft.email} onChange={(e) => set({ email: e.target.value })} />
        {touched && errors.email && <span className="error-text">{errors.email}</span>}
      </div>
      <div className="field">
        <span className="label">Occasion</span>
        <div className="chips">
          {OCCASIONS.map((o) => (
            <button key={o} type="button" className="chip" aria-pressed={draft.occasion === o} onClick={() => set({ occasion: draft.occasion === o ? '' : o })}>{o}</button>
          ))}
        </div>
      </div>
      <div className="field">
        <label htmlFor="notes">Dietary needs or notes</label>
        <textarea id="notes" className="textarea" rows={3} maxLength={500} placeholder="Allergies, a cake message, a high chair…" value={draft.notes} onChange={(e) => set({ notes: e.target.value })} />
      </div>
      <Bar>
        <button type="submit" className="btn btn-primary btn-block">Review booking</button>
      </Bar>
    </form>
  )
}

function rulesFor(s: Settings, type: BookingType, hasCake: boolean): string[] {
  const r: string[] = []
  if (type === 'table') {
    r.push('Booking is free. Everyone pays at the counter after.')
    r.push(`On the day at ${s.tableConfirmHour > 12 ? s.tableConfirmHour - 12 : s.tableConfirmHour}${s.tableConfirmHour >= 12 ? 'pm' : 'am'} we'll ask you to confirm on WhatsApp.`)
    r.push(`Friends can join and order until ${s.table.orderCutoffMinutes} minutes before.`)
  }
  if (type === 'group') {
    r.push('Booking is free. Everyone orders online, then pays at the counter after.')
    r.push(`Orders close ${s.group.orderCutoffHours} hours before. We'll send you the final order to confirm.`)
    r.push(`If fewer than ${s.group.min} have joined when orders close, your booking becomes a table. You keep your slot and every order.`)
    r.push(`Cancelling under 24 hours before counts as a no-show strike.`)
  }
  if (type === 'catering') {
    r.push('Your order is paid in full online now.')
    r.push(`Cancel ${s.catering.leadDays}+ days before for a full refund, 3 to ${s.catering.leadDays} days for ${s.refunds.cateringPartialPercent}%, under 3 days for no refund.`)
  }
  if (hasCake) r.push('Whole cakes are paid online now. Cancel more than 48 hours before for a full refund, 24 to 48 hours for Brewllo credit.')
  r.push(`We hold your seats ${s.graceMinutes} minutes past your start time.`)
  r.push('Two no-shows on tables, or one on a group, means paying ahead next time.')
  return r
}

function ReviewStep() {
  const { s, menu, draft, set, reset } = useBooking()
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  const type = draft.type!
  const lines = menu.filter((m) => (draft.cart[m.id] ?? 0) > 0)
  const total = cartTotal(draft.cart, lines)
  const prepaid = lines.filter((m) => m.prepaid).reduce((t, m) => t + draft.cart[m.id] * m.priceCents, 0)
  const payNow = type === 'catering' ? total : prepaid
  const atCounter = total - payNow
  const submit = () => {
    setError('')
    start(async () => {
      const res = await submitBooking({
        type, date: draft.date!, time: draft.time!, headcount: draft.headcount!, wholeSpace: draft.wholeSpace,
        name: draft.name, phone: fullPhone(draft.phone), email: draft.email, occasion: draft.occasion, notes: draft.notes,
        items: cartLines(draft.cart), source: draft.source, acceptedRules: draft.accepted,
      })
      if (!res.ok) {
        setError(res.error)
        return
      }
      reset()
      if (res.url?.startsWith('http')) window.location.assign(res.url)
      else router.replace(res.url!)
    })
  }
  return (
    <div className="stack g4">
      <div className="card stack g3">
        <Row label="Booking" value={`${type === 'table' ? 'Table' : type === 'group' ? 'Group' : 'Catering'} for ${draft.headcount}${draft.wholeSpace ? ' · whole space' : ''}`} />
        <Row label="When" value={`${formatDay(draft.date!, true)}, ${formatHm(draft.time!)}`} />
        <Row label="Name" value={draft.name} />
        <Row label="WhatsApp" value={fullPhone(draft.phone)} />
        {draft.occasion && <Row label="Occasion" value={draft.occasion} />}
        {draft.notes && <Row label="Notes" value={draft.notes} />}
      </div>
      {lines.length > 0 && (
        <div className="card stack g2">
          <span className="t-label upper subtle">Your picks</span>
          {lines.map((m) => (
            <div key={m.id} className="row between t-body num">
              <span>{draft.cart[m.id]} × {m.name}{m.prepaid && <span className="badge accent" style={{ marginLeft: 8 }}>Online</span>}</span>
              <span className="muted">{rm(m.priceCents * draft.cart[m.id])}</span>
            </div>
          ))}
          <hr className="divider mt1" />
          {atCounter > 0 && <div className="row between t-body num"><span className="muted">Pay at the counter</span><span>{rm(atCounter)}</span></div>}
          {payNow > 0 && <div className="row between t-body num"><span className="muted">Pay online now</span><span className="t-strong">{rm(payNow)}</span></div>}
        </div>
      )}
      <div className="stack g2">
        <span className="t-label upper subtle">The rules, in plain words</span>
        <ul className="stack g2 t-body muted" style={{ margin: 0, paddingLeft: 20 }}>
          {rulesFor(s, type, prepaid > 0).map((r) => <li key={r}>{r}</li>)}
        </ul>
      </div>
      <label className="check">
        <input type="checkbox" checked={draft.accepted} onChange={(e) => set({ accepted: e.target.checked })} />
        <span className="t-body">I accept these rules</span>
      </label>
      {error && <p className="notice red" role="alert">{error}</p>}
      <Bar>
        <button type="button" className="btn btn-primary btn-block" disabled={!draft.accepted || pending} onClick={submit}>
          {pending ? <span className="spinner" aria-label="Booking" /> : payNow > 0 ? `Continue to payment · ${rm(payNow)}` : 'Book now'}
        </button>
      </Bar>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="row between g4">
      <span className="t-label muted">{label}</span>
      <span className="t-body num" style={{ textAlign: 'right' }}>{value}</span>
    </div>
  )
}
