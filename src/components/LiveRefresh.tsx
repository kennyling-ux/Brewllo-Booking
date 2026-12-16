'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

/**
 * Keeps a booking page live. Subscribes to the booking's Supabase Realtime channel (a database
 * trigger pings it when guests join or orders change) and refreshes the server-rendered page.
 * Falls back to a gentle poll, so it also works without Realtime. The Realtime client is loaded
 * only after the page is interactive, so it doesn't weigh on first load.
 */
export function LiveRefresh({ code, pollMs = 20000 }: { code: string; pollMs?: number }) {
  const router = useRouter()
  useEffect(() => {
    let stop = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let cleanup: (() => void) | undefined
    let last = 0
    const refresh = () => {
      const now = Date.now()
      if (now - last < 800) return
      last = now
      router.refresh()
    }
    const poll = () => {
      timer = setTimeout(() => {
        if (!stop && document.visibilityState === 'visible') refresh()
        if (!stop) poll()
      }, pollMs)
    }
    poll()
    const onVisible = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', onVisible)

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (url && key) {
      import('@supabase/realtime-js').then(({ RealtimeClient }) => {
        if (stop) return
        const client = new RealtimeClient(`${url.replace(/^http/, 'ws')}/realtime/v1`, { params: { apikey: key } })
        const channel = client.channel(`booking:${code}`).on('broadcast', { event: 'changed' }, refresh).subscribe()
        cleanup = () => {
          channel.unsubscribe()
          client.disconnect()
        }
      }).catch(() => {})
    }
    return () => {
      stop = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      cleanup?.()
    }
  }, [code, pollMs, router])
  return null
}
