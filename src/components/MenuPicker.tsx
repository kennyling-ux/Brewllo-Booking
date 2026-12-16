'use client'
import { useMemo, useState } from 'react'
import { rm } from '@/lib/money'
import { Sheet } from './Sheet'
import { IconCake, IconCup, IconMinus, IconPlus } from './icons'
import type { Cart, MenuLite } from './types'

export function MenuPicker({
  items,
  cart,
  onChange,
  disabledReason,
}: {
  items: MenuLite[]
  cart: Cart
  onChange: (next: Cart) => void
  disabledReason?: (m: MenuLite) => string | null
}) {
  const cats = useMemo(() => [...new Set(items.map((i) => i.category))], [items])
  const [open, setOpen] = useState<MenuLite | null>(null)
  const [qty, setQty] = useState(1)

  const show = (m: MenuLite) => {
    if (disabledReason?.(m)) return
    setQty(cart[m.id] || 1)
    setOpen(m)
  }
  const commit = (q: number) => {
    if (!open) return
    const next = { ...cart }
    if (q > 0) next[open.id] = q
    else delete next[open.id]
    onChange(next)
    setOpen(null)
  }

  return (
    <div className="stack">
      {cats.length > 1 && (
        <div className="menu-cats">
          <div className="chips scroll" role="tablist" aria-label="Menu categories">
            {cats.map((c) => (
              <a key={c} className="chip" href={`#cat-${slug(c)}`}>
                {c}
              </a>
            ))}
          </div>
        </div>
      )}
      {cats.map((c) => (
        <section key={c} id={`cat-${slug(c)}`} className="stack mt4" style={{ scrollMarginTop: 64 }}>
          <h3 className="t-label upper subtle">{c}</h3>
          <div className="list mt1">
            {items
              .filter((i) => i.category === c)
              .map((m) => {
                const q = cart[m.id] ?? 0
                const off = disabledReason?.(m)
                return (
                  <button key={m.id} type="button" className="menu-item" onClick={() => show(m)} aria-disabled={!!off} style={off ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}>
                    <span className="menu-thumb">
                      {m.imageUrl ? <img src={m.imageUrl} alt="" width={64} height={64} loading="lazy" decoding="async" style={{ width: 64, height: 64, objectFit: 'cover' }} /> : m.prepaid ? <IconCake /> : <IconCup />}
                    </span>
                    <span className="grow stack g1">
                      <span className="t-body t-medium">{m.name}</span>
                      <span className="t-caption subtle" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {off || m.description}
                      </span>
                      <span className="t-label num muted">
                        {rm(m.priceCents)}
                        {m.prepaid && <span className="badge accent" style={{ marginLeft: 8 }}>Paid online</span>}
                      </span>
                    </span>
                    {q > 0 ? <span className="qty-pill pop" key={q}>{q}</span> : <span className="add-pill"><IconPlus size={18} /></span>}
                  </button>
                )
              })}
          </div>
        </section>
      ))}

      <Sheet open={!!open} onClose={() => setOpen(null)} label={open?.name ?? 'Item'}>
        {open && (
          <div className="stack g4">
            {open.imageUrl && <img className="sheet-img" src={open.imageUrl} alt="" />}
            <div className="stack g1">
              <h2 className="t-heading">{open.name}</h2>
              <p className="t-body-lg num muted">{rm(open.priceCents)}</p>
              {open.description && <p className="t-body muted">{open.description}</p>}
              {open.prepaid && <p className="notice mt2">Whole cakes come from our partner cakehouse, so they're paid online when you book{open.leadDays ? ` and need ${open.leadDays} days' notice` : ''}.</p>}
            </div>
            <div className="row between">
              <span className="t-label muted">Quantity</span>
              <div className="stepper">
                <button type="button" aria-label="Less" onClick={() => setQty((q) => Math.max(0, q - 1))} disabled={qty <= 0}><IconMinus /></button>
                <span className="value tick" key={qty} aria-live="polite">{qty}</span>
                <button type="button" aria-label="More" onClick={() => setQty((q) => Math.min(20, q + 1))}><IconPlus /></button>
              </div>
            </div>
            <button type="button" className={`btn btn-block ${qty === 0 ? 'btn-danger' : 'btn-primary'}`} onClick={() => commit(qty)}>
              {qty === 0 ? (cart[open.id] ? 'Remove' : 'Close') : `${cart[open.id] ? 'Update' : 'Add'} · ${rm(open.priceCents * qty)}`}
            </button>
          </div>
        )}
      </Sheet>
    </div>
  )
}

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-')
}
