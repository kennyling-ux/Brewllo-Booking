import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="screen no-bar stack g4" style={{ paddingTop: '20dvh' }}>
      <h1 className="t-title">We couldn&rsquo;t find that</h1>
      <p className="t-body muted">The link may be mistyped or no longer active. Lost your booking link? We can send it again.</p>
      <Link href="/find" className="btn btn-primary btn-block">Find my booking</Link>
      <Link href="/" className="btn btn-ghost btn-block">Back to Brewllo</Link>
    </main>
  )
}
