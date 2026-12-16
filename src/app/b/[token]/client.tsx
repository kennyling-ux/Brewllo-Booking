'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { MenuPicker } from '@/components/MenuPicker'
import { Sheet } from '@/components/Sheet'
import { cartCount, cartLines, cartTotal, type ActionResult, type Cart, type MenuLite } from '@/components/types'
import { rm } from '@/lib/money'

type Act = () => Promise<ActionResult>

/** Runs a bound server action, then refreshes (or follows its redirect). */
function useAct() {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const run = (act: Act, after?: () => void) => {
    setError('')
    start(async () => {
      const r = await act()
      if (!r.ok) return setError(r.error)
      if (r.message) setMessage(r.message)
      after?.()
      if (r.url?.startsWith('http')) window.location.assign(r.url)
      else if (r.url) router.push(r.url)
      else router.refresh()
    })
  }
  return { run, pending, error, message }
}

export function ActionButton({
  action, label, className = 'btn btn-secondary btn-block', confirm, confirmLabel = 'Yes', danger,
}: { action: Act; label: React.ReactNode; className?: string; confirm?: { title: string; body: React.ReactNode }; confirmLabel?: string; danger?: boolean }) {
  const { run, pending, error } = useAct()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className={className} disabled={pending} onClick={() => (confirm ? setOpen(true) : run(action))}>
        {pending ? <span className="spinner" aria-label="Working" /> : label}
      </button>
      {error && !open && <p className="error-text" role="alert">{error}</p>}
      {confirm && (
        <Sheet open={open} onClose={() => setOpen(false)} label={confirm.title}>
          <div className="stack g4">
            <h2 className="t-heading">{confirm.title}</h2>
            <div className="t-body muted">{confirm.body}</div>
            {error && <p className="notice red" role="alert">{error}</p>}
            <button type="button" className={`btn btn-block ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={pending} onClick={() => run(action, () => setOpen(false))}>
              {pending ? <span className="spinner" aria-label="Working" /> : confirmLabel}
            </button>
            <button type="button" className="btn btn-ghost btn-block" onClick={() => setOpen(false)}>Not now</button>
          </div>
        </Sheet>
      )}
    </>
  )
}

export function OrderEditor({
  menu, initial, save, title = 'Edit order', saveLabel = 'Save order', emptyOk = true,
}: { menu: MenuLite[]; initial: Cart; save: (lines: { menuItemId: string; qty: number }[]) => Promise<ActionResult>; title?: string; saveLabel?: string; emptyOk?: boolean }) {
  const [open, setOpen] = useState(false)
  const [cart, setCart] = useState<Cart>(initial)
  const { run, pending, error } = useAct()
  const count = cartCount(cart)
  return (
    <>
      <button type="button" className="btn btn-secondary btn-block" onClick={() => { setCart(initial); setOpen(true) }}>{title}</button>
      <Sheet open={open} onClose={() => setOpen(false)} label={title} footer={
        <div className="stack g2">
          {error && <p className="notice red" role="alert">{error}</p>}
          <div className="bar-meta">
            <span className="t-label muted num">{count} item{count === 1 ? '' : 's'}</span>
            <span className="t-body t-strong num">{rm(cartTotal(cart, menu))}</span>
          </div>
          <button type="button" className="btn btn-primary btn-block" disabled={pending || (!emptyOk && count === 0)}
            onClick={() => run(() => save(cartLines(cart)), () => setOpen(false))}>
            {pending ? <span className="spinner" aria-label="Saving" /> : saveLabel}
          </button>
        </div>
      }>
        <div className="stack g3">
          <h2 className="t-heading">{title}</h2>
          <MenuPicker items={menu} cart={cart} onChange={setCart} />
        </div>
      </Sheet>
    </>
  )
}

export function AddFriend({ action }: { action: (name: string) => Promise<ActionResult> }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const { run, pending, error } = useAct()
  return (
    <>
      <button type="button" className="link-btn" onClick={() => setOpen(true)}>+ Add a friend without a phone</button>
      <Sheet open={open} onClose={() => setOpen(false)} label="Add a friend">
        <form className="stack g4" onSubmit={(e) => { e.preventDefault(); run(() => action(name), () => { setOpen(false); setName('') }) }}>
          <h2 className="t-heading">Add a friend</h2>
          <p className="t-body muted">For someone without a phone. You can order for them after.</p>
          <div className="field">
            <label htmlFor="fname">Their name</label>
            <input id="fname" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          </div>
          {error && <p className="notice red" role="alert">{error}</p>}
          <button type="submit" className="btn btn-primary btn-block" disabled={pending || !name.trim()}>Add</button>
        </form>
      </Sheet>
    </>
  )
}

export function Toggle({ on, action, label, hint }: { on: boolean; action: (on: boolean) => Promise<ActionResult>; label: string; hint: string }) {
  const { run, pending } = useAct()
  return (
    <label className="check">
      <input type="checkbox" checked={on} disabled={pending} onChange={(e) => run(() => action(e.target.checked))} />
      <span className="stack g1">
        <span className="t-body t-medium">{label}</span>
        <span className="t-caption subtle">{hint}</span>
      </span>
    </label>
  )
}

export function CopyCode({ code }: { code: string }) {
  const [done, setDone] = useState(false)
  return (
    <button type="button" className="code" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer' }} aria-label={`Booking code ${code}, tap to copy`}
      onClick={() => navigator.clipboard?.writeText(code).then(() => { setDone(true); setTimeout(() => setDone(false), 1500) })}>
      {done ? 'Copied' : code}
    </button>
  )
}
