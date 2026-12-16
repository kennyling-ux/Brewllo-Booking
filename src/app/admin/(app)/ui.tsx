'use client'
import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'

type R = { ok: boolean; error?: string }

export function AdminButton({ action, children, className = 'btn btn-sm btn-secondary', confirm }: { action: () => Promise<R>; children: React.ReactNode; className?: string; confirm?: string }) {
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  const router = useRouter()
  return (
    <span className="stack g1">
      <button type="button" className={className} disabled={pending} onClick={() => {
        if (confirm && !window.confirm(confirm)) return
        setError('')
        start(async () => {
          const r = await action()
          if (!r.ok) setError(r.error || 'Failed')
          else router.refresh()
        })
      }}>
        {pending ? <span className="spinner" /> : children}
      </button>
      {error && <span className="error-text">{error}</span>}
    </span>
  )
}

export function AdminForm({ action, children, className = 'stack g3', confirm, reset = true }: { action: (f: FormData) => Promise<R>; children: React.ReactNode; className?: string; confirm?: string; reset?: boolean }) {
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  const ref = useRef<HTMLFormElement>(null)
  const router = useRouter()
  return (
    <form ref={ref} className={className} aria-busy={pending} onSubmit={(e) => {
      e.preventDefault()
      if (confirm && !window.confirm(confirm)) return
      const fd = new FormData(e.currentTarget)
      setError('')
      start(async () => {
        const r = await action(fd)
        if (!r.ok) setError(r.error || 'Failed')
        else {
          if (reset) ref.current?.reset()
          router.refresh()
        }
      })
    }}>
      <fieldset disabled={pending} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }} className={className}>{children}</fieldset>
      {error && <p className="error-text" role="alert">{error}</p>}
    </form>
  )
}

/** Registers the admin service worker so the owners can install the admin as an app. */
export function InstallSW() {
  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/admin-sw.js', { scope: '/admin' }).catch(() => {})
  }, [])
  return null
}

/** Auto-refresh the Tonight screen during service. */
export function AutoRefresh({ ms = 30000 }: { ms?: number }) {
  const router = useRouter()
  useEffect(() => {
    const i = setInterval(() => document.visibilityState === 'visible' && router.refresh(), ms)
    return () => clearInterval(i)
  }, [ms, router])
  return null
}
