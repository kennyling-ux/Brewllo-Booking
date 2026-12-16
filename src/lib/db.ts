import 'server-only'
import postgres from 'postgres'

type Sql = postgres.Sql<Record<string, never>>
const g = globalThis as unknown as { __brewlloSql?: Sql }

/**
 * DATABASE_URL, or POSTGRES_URL when the database is linked through Supabase's Vercel integration
 * (its transaction-pooler string). Pooler hint params that Postgres would reject are dropped.
 */
export function databaseUrl(): string | undefined {
  const raw = process.env.DATABASE_URL || process.env.POSTGRES_URL
  if (!raw) return undefined
  try {
    const u = new URL(raw)
    for (const k of ['supa', 'pgbouncer', 'connection_limit']) u.searchParams.delete(k)
    return u.toString()
  } catch {
    return raw
  }
}

function create(): Sql {
  const url = databaseUrl()
  if (!url) throw new Error('DATABASE_URL (or POSTGRES_URL) is not set. See README > Go live.')
  return postgres(url, {
    // Supabase's transaction pooler (port 6543) doesn't support prepared statements.
    prepare: false,
    max: process.env.NODE_ENV === 'production' ? 3 : 5,
    idle_timeout: 20,
    connect_timeout: 10,
    transform: postgres.camel,
    // Keep `date` columns as YYYY-MM-DD strings (Malaysia-time nights), not JS Dates.
    types: { date: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x } },
  }) as unknown as Sql
}

/** Lazily created so builds and pages without data never need a database. */
export const sql: Sql = new Proxy((() => {}) as unknown as Sql, {
  get(_t, prop) {
    const s = (g.__brewlloSql ??= create())
    const v = (s as unknown as Record<string | symbol, unknown>)[prop]
    return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(s) : v
  },
  apply(_t, _this, args) {
    const s = (g.__brewlloSql ??= create())
    return (s as unknown as (...a: unknown[]) => unknown)(...args)
  },
})

export type Tx = postgres.TransactionSql<Record<string, never>>
