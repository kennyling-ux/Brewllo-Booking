import { notFound, redirect } from 'next/navigation'
import { connection } from 'next/server'
import { loadByToken } from '@/lib/bookings'
import { getSettings, headcount } from '@/lib/data'
import { hostCanChange } from '@/lib/rules'
import { headcountLimits } from '@/lib/settings-schema'
import { mytTime } from '@/lib/time'
import { ChangeForm } from './form'

export const metadata = { title: 'Change booking', robots: { index: false } }

export default async function ChangePage({ params }: { params: Promise<{ token: string }> }) {
  await connection()
  const { token } = await params
  const ctx = await loadByToken(token)
  if (!ctx || ctx.me.role !== 'host') notFound()
  const s = await getSettings()
  const b = ctx.booking
  if (b.status !== 'confirmed' || !hostCanChange(s, b.type, b.startsAt, new Date())) redirect(`/b/${token}`)
  const lim = headcountLimits(s, b.type)
  return (
    <ChangeForm
      token={token}
      type={b.type}
      initial={{ date: b.night, time: mytTime(b.startsAt), headcount: b.expectedHeadcount }}
      min={Math.max(lim.min, headcount(ctx.guests, ctx.items).joined)}
      max={lim.max}
      wholeSpace={b.wholeSpace}
      totalSeats={s.totalSeats}
    />
  )
}
