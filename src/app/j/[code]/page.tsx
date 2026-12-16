import Link from 'next/link'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import type { Metadata } from 'next'
import { bookingByCode, getSettings, guestsOf, itemsOf, headcount } from '@/lib/data'
import { describe } from '@/lib/notify'
import { ordersOpen } from '@/lib/rules'
import { formatDay, formatTime, formatWhen } from '@/lib/time'
import { JoinForm } from './form'

const first = (n: string) => n.trim().split(/\s+/)[0]

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params
  const b = await bookingByCode(code)
  if (!b) return { title: 'Invite' }
  const title = `Join ${first(b.hostName)} at Brewllo · ${formatWhen(b.startsAt)}`
  return {
    title,
    description: `${first(b.hostName)} booked ${describe(b)}. Tap to join and pick your food and drinks.`,
    openGraph: { title, description: 'Tap to join and pick your food and drinks. Pay at the counter.' },
    robots: { index: false },
  }
}

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  await connection()
  const { code } = await params
  const b = await bookingByCode(code)
  if (!b) notFound()
  const [s, guests, items] = await Promise.all([getSettings(), guestsOf(b.id), itemsOf(b.id)])
  const hc = headcount(guests, items)
  const open = b.status === 'confirmed' && b.type !== 'catering' && ordersOpen(s, b.type, b.startsAt, new Date())
  return (
    <main className="screen no-bar">
      <header className="row between" style={{ minHeight: 44 }}>
        <Link href="/" className="brand">{s.cafeName}</Link>
        <span className="row g2 t-caption subtle"><span className="live-dot" />{hc.joined} of {b.expectedHeadcount} in</span>
      </header>
      <section className="stack g2 mt4 rise">
        <p className="t-label upper accent">You&rsquo;re invited</p>
        <h1 className="t-display">{first(b.hostName)}&rsquo;s night at {s.cafeName}</h1>
        <p className="t-body-lg muted num">{formatDay(b.startsAt, true)} · {formatTime(b.startsAt)}</p>
        <p className="t-body muted">{s.address}</p>
      </section>
      <section className="card stack g2 mt5 rise-2">
        <span className="t-label upper subtle">Who&rsquo;s coming</span>
        <div className="row wrap g2">
          {hc.active.map((g) => (
            <span key={g.id} className="badge" style={{ minHeight: 32, fontSize: 13 }}>{first(g.name)}{g.role === 'host' ? ' (host)' : ''}</span>
          ))}
        </div>
      </section>
      <section className="mt5 rise-3">
        {open ? (
          <JoinForm code={b.code} hostFirst={first(b.hostName)} group={b.type === 'group'} />
        ) : (
          <p className="notice">
            {b.status !== 'confirmed' ? 'This booking is no longer active.' : `Joining has closed. Message ${first(b.hostName)} if you're coming.`}
          </p>
        )}
      </section>
    </main>
  )
}
