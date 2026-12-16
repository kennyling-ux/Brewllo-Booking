'use client'
import { useState, useTransition } from 'react'
import Link from 'next/link'
import { findAction } from '../actions'
import { IconBack } from '@/components/icons'

export default function FindPage() {
  const [phone, setPhone] = useState('')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [pending, start] = useTransition()
  const full = phone.trim().startsWith('+') ? phone.trim() : `+60${phone.trim().replace(/^0+/, '')}`
  return (
    <main className="screen no-bar">
      <div className="topbar">
        <Link href="/" className="icon-btn" aria-label="Back"><IconBack /></Link>
      </div>
      <div className="enter stack g4">
        <h1 className="t-title">Find my booking</h1>
        <p className="t-body muted">Enter the number you booked or joined with. We&rsquo;ll send your booking links to it on WhatsApp.</p>
        <form className="stack g4" onSubmit={(e) => {
          e.preventDefault()
          setError(''); setMsg('')
          start(async () => {
            const r = await findAction(full)
            if (!r.ok) setError(r.error)
            else setMsg(r.message ?? 'Sent.')
          })
        }}>
          <div className="field">
            <label htmlFor="fphone">WhatsApp number</label>
            <div className="input-group">
              {!phone.startsWith('+') && <span className="prefix num">+60</span>}
              <input id="fphone" className="input num" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="12 345 6789" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
          </div>
          {error && <p className="notice red" role="alert">{error}</p>}
          {msg && <p className="notice green" role="status">{msg}</p>}
          <button className="btn btn-primary btn-block" disabled={pending || full.replace(/\D/g, '').length < 10}>
            {pending ? <span className="spinner" /> : 'Send my links'}
          </button>
        </form>
      </div>
    </main>
  )
}
