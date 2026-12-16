import { NextResponse, type NextRequest } from 'next/server'
import { blackouts, getSettings, guestByToken, heldBookings } from '@/lib/data'
import { nightInfo, nightRange, timeOptions } from '@/lib/rules'
import type { BookingType } from '@/lib/settings-schema'

// Open nights for a booking type, or the start times for one night.
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const type = p.get('type') as BookingType
  if (!['table', 'group', 'catering'].includes(type)) return NextResponse.json({ error: 'type' }, { status: 400 })
  const seats = Math.max(1, Math.min(100, Number(p.get('seats')) || 1))
  const date = p.get('date')
  const s = await getSettings()
  const now = new Date()
  let excludeId: string | undefined
  const token = p.get('token')
  if (token) {
    const g = await guestByToken(token)
    if (g?.role === 'host') excludeId = g.bookingId
  }

  const headers = { 'Cache-Control': 'no-store' }
  if (date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: 'date' }, { status: 400 })
    const held = (await heldBookings(date, date)).get(date) ?? []
    return NextResponse.json({ times: timeOptions(s, { date, type, seats, bookings: held, now, excludeId }) }, { headers })
  }
  const nights = nightRange(s, now)
  const [held, closed] = await Promise.all([heldBookings(nights[0], nights.at(-1)!), blackouts(nights[0], nights.at(-1)!)])
  return NextResponse.json(
    {
      nights: nights.map((d) => nightInfo(s, { date: d, type, seats, bookings: held.get(d) ?? [], blackout: closed.get(d) ?? null, now, excludeId })),
    },
    { headers },
  )
}
