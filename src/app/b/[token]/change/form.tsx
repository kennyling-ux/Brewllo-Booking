'use client'
import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { changeAction } from '@/app/actions'
import { IconBack } from '@/components/icons'
import type { NightInfo, TimeOption } from '@/lib/rules'
import type { BookingType } from '@/lib/settings-schema'
import { formatDay, formatHm } from '@/lib/time'

export function ChangeForm({ token, type, initial, min, max, wholeSpace, totalSeats }: {
  token: string; type: BookingType; initial: { date: string; time: string; headcount: number }; min: number; max: number; wholeSpace: boolean; totalSeats: number
}) {
  const router = useRouter()
  const [date, setDate] = useState(initial.date)
  const [time, setTime] = useState(initial.time)
  const [n, setN] = useState(initial.headcount)
  const [nights, setNights] = useState<NightInfo[] | null>(null)
  const [times, setTimes] = useState<TimeOption[] | null>(null)
  const [error, setError] = useState('')
  const [pending, start] = useTransition()
  const seats = wholeSpace ? totalSeats : n

  useEffect(() => {
    fetch(`/api/availability?type=${type}&seats=${seats}&token=${token}`).then((r) => r.json()).then((d) => setNights(d.nights)).catch(() => setNights([]))
  }, [type, seats, token])
  useEffect(() => {
    setTimes(null)
    fetch(`/api/availability?type=${type}&seats=${seats}&date=${date}&token=${token}`).then((r) => r.json()).then((d) => setTimes(d.times)).catch(() => setTimes([]))
  }, [type, seats, date, token])

  const okTimes = (times ?? []).filter((t) => t.ok)
  const timeOk = okTimes.some((t) => t.time === time)
  const unchanged = date === initial.date && time === initial.time && n === initial.headcount
  const save = () => {
    setError('')
    start(async () => {
      const r = await changeAction(token, { date, time, headcount: n })
      if (!r.ok) return setError(r.error)
      router.replace(r.url!)
    })
  }

  return (
    <main className="screen">
      <div className="topbar">
        <Link href={`/b/${token}`} className="icon-btn" aria-label="Back"><IconBack /></Link>
        <span className="t-label muted">Change booking</span>
      </div>
      <div className="enter stack g5">
        <h1 className="t-title">Change your booking</h1>
        <section className="stack g2">
          <h2 className="t-label upper subtle">People</h2>
          <div className="stepper">
            <button type="button" aria-label="Fewer" disabled={n <= min} onClick={() => setN(n - 1)}>−</button>
            <span className="value tick" key={n}>{n}</span>
            <button type="button" aria-label="More" disabled={n >= max} onClick={() => setN(n + 1)}>+</button>
          </div>
          {min > 1 && <span className="hint">{min} people have joined, so you can&rsquo;t go lower without removing guests.</span>}
        </section>
        <section className="stack g2">
          <h2 className="t-label upper subtle">Night</h2>
          {!nights ? <div className="spinner" /> : (
            <div className="chips scroll">
              {nights.filter((x) => x.status === 'open' || x.date === initial.date).slice(0, 30).map((x) => (
                <button key={x.date} type="button" className="chip" aria-pressed={date === x.date} onClick={() => setDate(x.date)} disabled={x.status !== 'open'}>
                  {formatDay(x.date)}
                </button>
              ))}
            </div>
          )}
        </section>
        <section className="stack g2">
          <h2 className="t-label upper subtle">Time</h2>
          {!times ? <div className="spinner" /> : okTimes.length ? (
            <div className="chips">
              {okTimes.map((t) => (
                <button key={t.time} type="button" className="chip" aria-pressed={time === t.time} onClick={() => setTime(t.time)} style={{ minWidth: 88 }}>{formatHm(t.time)}</button>
              ))}
            </div>
          ) : <p className="notice amber">No times with {seats} seats that night.</p>}
        </section>
        <p className="t-body muted">Everyone in the booking is told about the change.</p>
        {error && <p className="notice red" role="alert">{error}</p>}
      </div>
      <div className="bar">
        <div className="bar-inner">
          <button type="button" className="btn btn-primary btn-block" disabled={pending || unchanged || !timeOk} onClick={save}>
            {pending ? <span className="spinner" /> : 'Save changes'}
          </button>
        </div>
      </div>
    </main>
  )
}
