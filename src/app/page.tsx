import Link from 'next/link'
import { connection } from 'next/server'
import { blackouts, getSettings, heldBookings } from '@/lib/data'
import { nightInfo, nightRange } from '@/lib/rules'
import { formatDay, formatHm, mytDate } from '@/lib/time'
import { waLink } from '@/lib/phone'
import { IconCatering, IconChevron, IconGroup, IconPin, IconTable, IconWhatsApp } from '@/components/icons'

export default async function Landing({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await connection()
  const sp = await searchParams
  const s = await getSettings()
  const now = new Date()
  const range = nightRange(s, now, 14)
  const [held, closed] = await Promise.all([heldBookings(range[0], range.at(-1)!), blackouts(range[0], range.at(-1)!)])
  const open = range
    .map((d) => ({ d, info: nightInfo(s, { date: d, type: 'table', seats: 1, bookings: held.get(d) ?? [], blackout: closed.get(d) ?? null, now }) }))
    .filter((x) => x.info.status === 'open')
    .slice(0, 6)

  const keep = new URLSearchParams()
  const src = sp.src || sp.utm_campaign || sp.utm_source
  if (src) keep.set('src', src)
  const q = keep.toString()
  const type = sp.type && ['table', 'group', 'catering'].includes(sp.type) ? sp.type : null
  const bookHref = type ? `/book/date?type=${type}${q ? `&${q}` : ''}` : `/book/type${q ? `?${q}` : ''}`
  const today = mytDate(now)
  const firstHours = s.hours.find((h) => h.open)

  return (
    <main className="screen">
      <header className="row between" style={{ minHeight: 44 }}>
        <span className="brand">{s.cafeName}</span>
        <Link href="/find" className="link-btn">Find my booking</Link>
      </header>

      <section className="hero mt3 rise" aria-label={s.cafeName}>
        {s.heroImageUrl && <img className="bg" src={s.heroImageUrl} alt="" fetchPriority="high" />}
        <svg className="glow-dots" viewBox="0 0 400 340" preserveAspectRatio="xMidYMid slice" aria-hidden>
          {Array.from({ length: 18 }, (_, i) => (
            <circle key={i} cx={(i * 73) % 400} cy={(i * 41) % 200 + 20} r={i % 3 === 0 ? 2.2 : 1.3} fill="#f2b877" opacity={0.25 + (i % 4) * 0.12} />
          ))}
        </svg>
        <p className="t-label upper accent">Nights at {s.cafeName}</p>
        <h1 className="t-display mt2">Book the night. Bring the crew.</h1>
        <p className="t-body-lg muted mt2">{s.tagline} Booking is free and everyone pays at the counter.</p>
      </section>

      <section className="stack g3 mt5 rise-2">
        <div className="row between">
          <h2 className="t-heading">Open nights</h2>
          {firstHours && <span className="t-caption subtle">From {formatHm(firstHours.first)}</span>}
        </div>
        {open.length ? (
          <div className="chips scroll">
            {open.map(({ d, info }) => (
              <Link key={d} href={`/book/type?date=${d}${q ? `&${q}` : ''}`} className="chip">
                {d === today ? 'Tonight' : formatDay(d)}
                {info.reason && <span className="subtle" style={{ fontWeight: 400 }}>· {info.reason}</span>}
              </Link>
            ))}
          </div>
        ) : (
          <p className="t-body muted">No open nights in the next two weeks. Check back soon.</p>
        )}
      </section>

      <section className="stack g2 mt5 rise-3" aria-label="Ways to book">
        <TypeLink href={`/book/date?type=table${q ? `&${q}` : ''}`} icon={<IconTable />} title="Table" text={`${s.table.min} to ${s.table.max} people. Same day, up to 1 hour before.`} />
        <TypeLink href={`/book/date?type=group${q ? `&${q}` : ''}`} icon={<IconGroup />} title="Group" text={`${s.group.min} to ${s.group.max} people. Book ${s.group.leadDays}+ days ahead, everyone orders online.`} />
        <TypeLink href={`/book/date?type=catering${q ? `&${q}` : ''}`} icon={<IconCatering />} title="Catering" text={`One order, paid online. Book ${s.catering.leadDays}+ days ahead.`} />
      </section>

      <footer className="stack g3 mt6">
        <hr className="divider" />
        <div className="row g2 t-body muted"><IconPin size={18} /> {s.mapsUrl ? <a href={s.mapsUrl} target="_blank" rel="noopener">{s.address}</a> : s.address}</div>
        <a className="row g2 t-body muted" href={waLink(s.whatsappNumber, 'Hi Brewllo!')} target="_blank" rel="noopener" style={{ textDecoration: 'none' }}>
          <IconWhatsApp size={18} /> Message us on WhatsApp
        </a>
        {s.instagram && <a className="t-body muted" href={`https://instagram.com/${s.instagram}`} target="_blank" rel="noopener">@{s.instagram}</a>}
      </footer>

      <div className="bar">
        <div className="bar-inner">
          <Link href={bookHref} className="btn btn-primary btn-block">Book a night</Link>
        </div>
      </div>
    </main>
  )
}

function TypeLink({ href, icon, title, text }: { href: string; icon: React.ReactNode; title: string; text: string }) {
  return (
    <Link href={href} className="choice">
      <span className="choice-icon">{icon}</span>
      <span className="grow stack g1">
        <span className="t-body-lg t-strong">{title}</span>
        <span className="t-body muted">{text}</span>
      </span>
      <span className="subtle" style={{ alignSelf: 'center' }}><IconChevron size={20} /></span>
    </Link>
  )
}
