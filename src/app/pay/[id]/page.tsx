import { redirect, notFound } from 'next/navigation'
import { connection } from 'next/server'
import { sql } from '@/lib/db'
import { guestByToken, type Payment } from '@/lib/data'
import { PayPoller } from './poller'

export const metadata = { title: 'Confirming payment', robots: { index: false } }

// HitPay redirects here. We never trust the redirect itself: the booking is confirmed only
// by the signed webhook, so this page waits for it.
export default async function PayReturn({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ t?: string }> }) {
  await connection()
  const { id } = await params
  const { t } = await searchParams
  if (!t || !/^[0-9a-f-]{36}$/.test(id)) notFound()
  const g = await guestByToken(t)
  const [p] = await sql<Payment[]>`select * from payments where id = ${id}`
  if (!g || !p || p.bookingId !== g.bookingId) notFound()
  if (p.status === 'completed') redirect(p.breakdown.pendingItems?.length || p.kind === 'group_order' ? `/b/${t}` : `/b/${t}?new=1`)
  return (
    <main className="screen no-bar center stack g4" style={{ alignItems: 'center', paddingTop: '30dvh' }}>
      <div className="spinner" style={{ width: 36, height: 36 }} />
      <h1 className="t-title">Confirming payment</h1>
      <p className="t-body muted">This usually takes a few seconds. Please keep this page open.</p>
      <PayPoller token={t} />
    </main>
  )
}
