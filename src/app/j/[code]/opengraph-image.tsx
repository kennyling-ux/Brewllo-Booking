import { ImageResponse } from 'next/og'
import { bookingByCode } from '@/lib/data'
import { formatDay, formatTime } from '@/lib/time'

// The preview card WhatsApp shows for an invite link: date, time and the host's first name.
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'
export const alt = 'Brewllo invite'

export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const b = await bookingByCode(code).catch(() => null)
  const host = b ? b.hostName.trim().split(/\s+/)[0] : 'A friend'
  const when = b ? `${formatDay(b.startsAt, true)} · ${formatTime(b.startsAt)}` : 'Brewllo night'
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 72,
        background: 'radial-gradient(circle at 85% 0%, rgba(233,167,95,0.45), rgba(20,16,13,0) 55%), linear-gradient(160deg, #2b1f17, #14100d 70%)', color: '#f6eee6' }}>
        <div style={{ fontSize: 40, fontWeight: 700, letterSpacing: -1 }}>Brewllo</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ fontSize: 30, color: '#e9a75f', textTransform: 'uppercase', letterSpacing: 4 }}>You&apos;re invited</div>
          <div style={{ fontSize: 76, fontWeight: 700, letterSpacing: -2, lineHeight: 1.05 }}>Join {host} at Brewllo</div>
          <div style={{ fontSize: 44, color: '#c2b2a2' }}>{when}</div>
        </div>
        <div style={{ fontSize: 30, color: '#c2b2a2' }}>Tap to join and pick your food and drinks</div>
      </div>
    ),
    size,
  )
}
