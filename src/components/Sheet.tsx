'use client'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

let depth = 0

/** Bottom sheet rendered in a portal; sheets opened from sheets stack on top. */
export function Sheet({ open, onClose, label, children, footer }: { open: boolean; onClose: () => void; label: string; children: React.ReactNode; footer?: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [z, setZ] = useState(50)
  useEffect(() => {
    if (!open) return
    depth += 1
    setZ(50 + depth * 2)
    const prev = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    ref.current?.focus({ preventScroll: true })
    return () => {
      depth -= 1
      document.removeEventListener('keydown', onKey)
      if (depth === 0) document.body.style.overflow = ''
      prev?.focus?.({ preventScroll: true })
    }
  }, [open, onClose])
  if (!open || typeof document === 'undefined') return null
  return createPortal(
    <>
      <div className="sheet-backdrop" style={{ zIndex: z }} onClick={onClose} />
      <div className="sheet" style={{ zIndex: z + 1 }} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={ref}>
        <div className="sheet-inner">
          <div className="sheet-handle" />
          {children}
        </div>
        {footer && <div className="sheet-footer"><div className="sheet-inner">{footer}</div></div>}
      </div>
    </>,
    document.body,
  )
}
