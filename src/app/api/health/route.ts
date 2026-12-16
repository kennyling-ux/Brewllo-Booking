import { connection } from 'next/server'
import { databaseUrl, sql } from '@/lib/db'

/**
 * Setup check: which settings the server can see, and whether the database answers.
 * Never returns secret values: only whether each is set, plus the database host and port.
 */
export async function GET() {
  await connection()
  const raw = databaseUrl()
  let target: { host?: string; port?: string; problem?: string } = {}
  if (raw) {
    try {
      const u = new URL(raw)
      target = { host: u.hostname, port: u.port || '5432' }
      if ((process.env.DATABASE_URL || process.env.POSTGRES_URL || '').includes('[YOUR-PASSWORD]')) target.problem = 'The [YOUR-PASSWORD] placeholder is still in DATABASE_URL.'
      else if (u.hostname.startsWith('db.')) target.problem = 'This is the direct connection. Use the Transaction pooler string (port 6543) instead.'
    } catch {
      target = { problem: 'DATABASE_URL is not a valid URL. If the password has symbols like @ # / ?, reset it in Supabase to letters and numbers only.' }
    }
  }

  let database = 'not checked'
  if (raw && !target.problem) {
    try {
      const [row] = await sql<{ n: number }[]>`select count(*)::int as n from menu_items`
      database = `ok (${row.n} menu items)`
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      database = 'error: ' + msg.replaceAll(raw, '[DATABASE_URL]')
    }
  }

  const set = (k: string) => (process.env[k] ? 'set' : 'missing')
  return Response.json(
    {
      database,
      databaseTarget: target,
      env: {
        DATABASE_URL: set('DATABASE_URL'),
        POSTGRES_URL: set('POSTGRES_URL'),
        NEXT_PUBLIC_SUPABASE_URL: set('NEXT_PUBLIC_SUPABASE_URL'),
        NEXT_PUBLIC_SUPABASE_ANON_KEY: set('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
        ADMIN_EMAILS: set('ADMIN_EMAILS'),
        CRON_SECRET: set('CRON_SECRET'),
        HITPAY_API_KEY: set('HITPAY_API_KEY'),
        VERCEL_ENV: process.env.VERCEL_ENV ?? 'local',
      },
    },
    { headers: { 'cache-control': 'no-store' } },
  )
}
