'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

export function PayPoller({ token }: { token: string }) {
  const router = useRouter()
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const i = setInterval(() => router.refresh(), 2500)
    const t = setTimeout(() => setSlow(true), 45_000)
    return () => { clearInterval(i); clearTimeout(t) }
  }, [router])
  return slow ? (
    <div className="stack g3" style={{ width: '100%' }}>
      <p className="notice amber">Still waiting for the bank. If you paid, your booking updates once it comes through, and we&rsquo;ll message you.</p>
      <Link className="btn btn-secondary btn-block" href={`/b/${token}`}>Go to my booking</Link>
    </div>
  ) : null
}
