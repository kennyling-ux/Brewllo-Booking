import { loadByToken } from '@/lib/bookings'
import { getSettings } from '@/lib/data'
import { describe } from '@/lib/notify'
import { env } from '@/lib/env'

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const esc = (s: string) => s.replace(/[\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n')

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const ctx = await loadByToken(token)
  if (!ctx) return new Response('Not found', { status: 404 })
  const s = await getSettings()
  const b = ctx.booking
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Brewllo//Booking//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${b.id}@brewllo`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(b.startsAt)}`,
    `DTEND:${stamp(b.endsAt)}`,
    `SUMMARY:${esc(`${s.cafeName}: ${describe(b)}`)}`,
    `LOCATION:${esc(s.address)}`,
    `DESCRIPTION:${esc(`Booking code ${b.code}\n${env.siteUrl}/b/${token}`)}`,
    'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', 'DESCRIPTION:Brewllo tonight', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n')
  return new Response(ics, {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `attachment; filename="brewllo-${b.code}.ics"`, 'Cache-Control': 'private, no-store' },
  })
}
