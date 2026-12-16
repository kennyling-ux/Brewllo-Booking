import 'server-only'
import postgres from 'postgres'

type Sql = postgres.Sql<Record<string, never>>
const g = globalThis as unknown as { __brewlloSql?: Sql }

function create(): Sql {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set. See README > Setup.')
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
