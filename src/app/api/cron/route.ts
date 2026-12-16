import { NextResponse } from 'next/server'
import { env } from '@/lib/env'
import { runScheduledJobs } from '@/lib/cron'

export const maxDuration = 60

// Every 15 minutes: Vercel Cron sends "Authorization: Bearer $CRON_SECRET".
export async function GET(req: Request) {
  if (!env.cronSecret || req.headers.get('authorization') !== `Bearer ${env.cronSecret}`)
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const report = await runScheduledJobs()
  return NextResponse.json({ ok: true, report })
}
