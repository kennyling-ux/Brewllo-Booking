import { NextResponse, type NextRequest } from 'next/server'
import { currentOwner } from '@/lib/auth'
import { sql } from '@/lib/db'
import { formatTime } from '@/lib/time'

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v)
  // Quote, and neutralise spreadsheet formulas.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}
const csv = (rows: unknown[][]) => rows.map((r) => r.map(cell).join(',')).join('\r\n')

export async function GET(req: NextRequest) {
  if (!(await currentOwner())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const p = req.nextUrl.searchParams
  const from = p.get('from') ?? '2000-01-01'
  const to = p.get('to') ?? '2100-01-01'
  if (![from, to].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))) return NextResponse.json({ error: 'dates' }, { status: 400 })
  let body: string
  if (p.get('kind') === 'sales') {
    const rows = await sql<{ night: string; code: string; hostName: string; guest: string; item: string; qty: number; unitPriceCents: number; prepaid: boolean; addedAtCounter: boolean; paidAt: Date | null }[]>`
      select b.night, b.code, b.host_name, g.name as guest, i.name as item, i.qty, i.unit_price_cents, i.prepaid, i.added_at_counter, g.paid_at
      from guest_items i join bookings b on b.id = i.booking_id join booking_guests g on g.id = i.guest_id
      where b.night between ${from} and ${to} and b.status in ('confirmed', 'completed')
      order by b.night, b.starts_at`
    body = csv([
      ['Night', 'Booking', 'Host', 'Guest', 'Item', 'Qty', 'Unit (RM)', 'Total (RM)', 'Paid online', 'Added on the night', 'Paid at counter'],
      ...rows.map((r) => [r.night, r.code, r.hostName, r.guest, r.item, r.qty, (r.unitPriceCents / 100).toFixed(2), ((r.unitPriceCents * r.qty) / 100).toFixed(2), r.prepaid ? 'yes' : '', r.addedAtCounter ? 'yes' : '', r.paidAt ? 'yes' : '']),
    ])
  } else {
    const rows = await sql<{ night: string; startsAt: Date; code: string; type: string; status: string; expectedHeadcount: number; joined: number; hostName: string; hostPhone: string; hostEmail: string | null; source: string | null; paidOnline: number; createdAt: Date }[]>`
      select b.night, b.starts_at, b.code, b.type, b.status, b.expected_headcount, b.host_name, b.host_phone, b.host_email, b.source, b.created_at,
        (select count(*)::int from booking_guests g where g.booking_id = b.id and g.status in ('joined', 'ordered')) as joined,
        (select coalesce(sum(amount_cents - refunded_cents), 0)::int from payments p where p.booking_id = b.id and p.status = 'completed') as paid_online
      from bookings b where b.night between ${from} and ${to} order by b.night, b.starts_at`
    body = csv([
      ['Night', 'Time', 'Code', 'Type', 'Status', 'Expected', 'Joined', 'Host', 'Phone', 'Email', 'Source', 'Paid online (RM)', 'Booked at'],
      ...rows.map((r) => [r.night, formatTime(r.startsAt), r.code, r.type, r.status, r.expectedHeadcount, r.joined, r.hostName, `+${r.hostPhone}`, r.hostEmail, r.source, (r.paidOnline / 100).toFixed(2), r.createdAt.toISOString()]),
    ])
  }
  return new NextResponse(body, {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="brewllo-${p.get('kind') ?? 'bookings'}-${from}-to-${to}.csv"`, 'Cache-Control': 'private, no-store' },
  })
}
