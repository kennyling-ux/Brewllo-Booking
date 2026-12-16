import { notFound, redirect } from 'next/navigation'
import { connection } from 'next/server'
import { sql } from '@/lib/db'
import { env } from '@/lib/env'
import { completePayment } from '@/lib/bookings'
import { rm } from '@/lib/money'
import type { Payment } from '@/lib/data'

export const metadata = { title: 'Test checkout', robots: { index: false } }

// Stand-in for HitPay when no API key is set (local and preview only).
export default async function MockCheckout({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ t?: string }> }) {
  await connection()
  if (!env.hitpay.mock) notFound()
  const { id } = await params
  const { t } = await searchParams
  const [p] = await sql<Payment[]>`select * from payments where id = ${id}`
  if (!p || !t) notFound()
  async function pay() {
    'use server'
    await completePayment(id, `mock_pay_${id}`)
    redirect(`/pay/${id}?t=${t}`)
  }
  return (
    <main className="screen no-bar stack g4">
      <p className="badge amber" style={{ alignSelf: 'flex-start' }}>Test mode: no real payment</p>
      <h1 className="t-title">HitPay checkout</h1>
      <p className="t-body-lg num">{rm(p.amountCents)}</p>
      <p className="t-body muted">With a HitPay key set, hosts pay here by FPX, DuitNow QR, card or e-wallet.</p>
      <form action={pay}><button className="btn btn-primary btn-block">Pay {rm(p.amountCents)} (test)</button></form>
      <a className="btn btn-ghost btn-block" href={`/b/${t}`}>Cancel</a>
    </main>
  )
}
