import { NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { verifySignature } from '@/lib/hitpay'
import { completePayment } from '@/lib/bookings'

// Registered in HitPay: Developers > Webhook Endpoints, events payment_request.completed and charge.updated.
// The booking stays "Pending payment" until a signed payment_request.completed arrives.
export async function POST(req: Request) {
  const raw = await req.text()
  const signature = req.headers.get('hitpay-signature')
  if (!verifySignature(raw, signature)) return NextResponse.json({ error: 'bad signature' }, { status: 401 })

  let body: Record<string, unknown>
  try {
    body = JSON.parse(raw)
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 })
  }
  const object = (req.headers.get('hitpay-event-object') || '').toLowerCase()
  const eventType = (req.headers.get('hitpay-event-type') || '').toLowerCase()
  const status = String(body.status ?? '').toLowerCase()
  const id = String(body.id ?? '')
  const eventKey = `hitpay:${object || 'unknown'}:${eventType}:${id}:${status}:${String(body.refunded_amount ?? '')}`

  // Handle each event once: the same event can arrive twice.
  const fresh = await sql`insert into webhook_events (id, source, type, payload) values (${eventKey}, 'hitpay', ${`${object}.${eventType}`}, ${sql.json(body as never)})
    on conflict (id) do nothing returning id`
  if (!fresh.length) return NextResponse.json({ ok: true, duplicate: true })

  const isPaymentRequest = object === 'payment_request' || 'reference_number' in body
  if (isPaymentRequest && status === 'completed') {
    const reference = String(body.reference_number ?? '')
    const payments = (body.payments as { id?: string; status?: string }[] | undefined) ?? []
    const paid = payments.find((p) => p.status === 'succeeded') ?? payments[0]
    const [p] = await sql<{ id: string }[]>`select id from payments where id::text = ${reference} or hitpay_request_id = ${id} limit 1`
    if (p) await completePayment(p.id, paid?.id ?? (body.payment_id as string | undefined) ?? null)
  } else if (object === 'charge' && body.refunded_amount !== undefined) {
    // charge.updated confirms a refund: record what HitPay says was refunded.
    const cents = Math.round(Number(body.refunded_amount) * 100)
    if (Number.isFinite(cents)) await sql`update payments set refunded_cents = greatest(refunded_cents, ${cents}) where hitpay_payment_id = ${id}`
  }
  return NextResponse.json({ ok: true })
}
