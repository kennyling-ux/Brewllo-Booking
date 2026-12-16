import 'server-only'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { env } from './env'

// HitPay: only catering, whole cakes and strike prepay are paid online.
// Docs: payment requests, webhooks (Hitpay-Signature = HMAC-SHA256 of the raw JSON body with the
// endpoint's salt) and the refund API.

export type CreatedRequest = { id: string; url: string }

function headers() {
  return {
    'X-BUSINESS-API-KEY': env.hitpay.apiKey ?? '',
    'X-Requested-With': 'XMLHttpRequest',
    'Content-Type': 'application/json',
    Accept: 'application/json',
  }
}

export async function createPaymentRequest(args: {
  amountCents: number
  reference: string
  name: string
  email?: string | null
  phone?: string | null
  purpose: string
  redirectUrl: string
  mockUrl: string
}): Promise<CreatedRequest> {
  if (env.hitpay.mock) return { id: `mock_${args.reference}_${Date.now()}`, url: args.mockUrl }
  const body: Record<string, unknown> = {
    amount: (args.amountCents / 100).toFixed(2),
    currency: 'MYR',
    reference_number: args.reference,
    redirect_url: args.redirectUrl,
    name: args.name,
    purpose: args.purpose.slice(0, 255),
    allow_repeated_payments: false,
  }
  if (args.email) body.email = args.email
  if (args.phone) body.phone = args.phone
  const res = await fetch(`${env.hitpay.base}/v1/payment-requests`, { method: 'POST', headers: headers(), body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`HitPay payment request failed: ${res.status} ${await res.text()}`)
  const json = (await res.json()) as { id: string; url: string }
  return { id: json.id, url: json.url }
}

export async function refundPayment(paymentId: string, amountCents: number): Promise<{ id: string }> {
  if (env.hitpay.mock || paymentId.startsWith('mock_')) return { id: `mock_refund_${Date.now()}` }
  const res = await fetch(`${env.hitpay.base}/v1/refund`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ payment_id: paymentId, amount: (amountCents / 100).toFixed(2) }),
  })
  if (!res.ok) throw new Error(`HitPay refund failed: ${res.status} ${await res.text()}`)
  const json = (await res.json()) as { id: string }
  return { id: json.id }
}

export function verifySignature(rawBody: string, signature: string | null): boolean {
  if (!env.hitpay.salt || !signature) return false
  const expected = createHmac('sha256', env.hitpay.salt).update(rawBody).digest('hex')
  const a = Buffer.from(expected)
  const b = Buffer.from(signature.trim().toLowerCase())
  return a.length === b.length && timingSafeEqual(a, b)
}
