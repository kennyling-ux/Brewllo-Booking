'use client'
import { useState } from 'react'
import { Sheet } from './Sheet'
import { IconCopy, IconShare, IconWhatsApp } from './icons'

export function ShareInvite({ url, text, label = 'Invite friends', variant = 'primary' }: { url: string; text: string; label?: string; variant?: 'primary' | 'secondary' }) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ text: `${text}\n${url}` })
        return
      } catch (e) {
        if ((e as Error).name === 'AbortError') return
      }
    }
    setOpen(true)
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      /* ignore */
    }
  }
  return (
    <>
      <button type="button" className={`btn btn-block btn-${variant}`} onClick={share}>
        <IconShare size={20} /> {label}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label="Share invite">
        <div className="stack g3">
          <h2 className="t-heading">Share your invite</h2>
          <p className="t-body muted">Friends open the link, add their name and pick their own food and drinks.</p>
          <a className="btn btn-wa btn-block" href={`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`} target="_blank" rel="noopener">
            <IconWhatsApp /> Share on WhatsApp
          </a>
          <button type="button" className="btn btn-secondary btn-block" onClick={copy}>
            <IconCopy size={20} /> {copied ? 'Copied' : 'Copy link'}
          </button>
          <p className="t-caption subtle center num" style={{ wordBreak: 'break-all' }}>{url}</p>
        </div>
      </Sheet>
    </>
  )
}
