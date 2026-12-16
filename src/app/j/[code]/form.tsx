'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { joinAction } from '@/app/actions'

export function JoinForm({ code, hostFirst, group }: { code: string; hostFirst: string; group: boolean }) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState('')
  const [pending, start] = useTransition()
  const full = phone.trim().startsWith('+') ? phone.trim() : `+60${phone.trim().replace(/^0+/, '')}`
  const valid = name.trim().length >= 2 && full.replace(/\D/g, '').length >= 10
  return (
    <form className="stack g4" onSubmit={(e) => {
      e.preventDefault()
      setError('')
      start(async () => {
        const r = await joinAction(code, { name, phone: full })
        if (!r.ok) return setError(r.error)
        router.replace(r.url!)
      })
    }}>
      <h2 className="t-heading">Join and pick your order</h2>
      <p className="t-body muted">{group ? `Everyone in ${hostFirst}'s group orders ahead.` : 'Ordering ahead is optional.'} No payment now: you pay at the counter after.</p>
      <div className="field">
        <label htmlFor="jname">Your name</label>
        <input id="jname" className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="jphone">WhatsApp number</label>
        <div className="input-group">
          {!phone.startsWith('+') && <span className="prefix num">+60</span>}
          <input id="jphone" className="input num" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="12 345 6789" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        <span className="hint">We send your own link to change your order or leave.</span>
      </div>
      {error && <p className="notice red" role="alert">{error}</p>}
      <button type="submit" className="btn btn-primary btn-block" disabled={!valid || pending}>
        {pending ? <span className="spinner" aria-label="Joining" /> : `Join ${hostFirst}`}
      </button>
    </form>
  )
}
