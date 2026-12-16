import 'server-only'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { createServerClient } from '@supabase/ssr'
import { env } from './env'

// Owners sign in with an email link (Supabase Auth). Only addresses in ADMIN_EMAILS get in.

export async function supabaseServer() {
  const store = await cookies()
  return createServerClient(env.supabaseUrl!, env.supabaseAnonKey!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const c of list) store.set(c.name, c.value, c.options)
        } catch {
          // called from a Server Component: the proxy refreshes the session instead
        }
      },
    },
  })
}

export const authConfigured = () => Boolean(env.supabaseUrl && env.supabaseAnonKey)

export async function currentOwner(): Promise<string | null> {
  if (env.adminDevBypass) return 'dev@localhost'
  if (!authConfigured()) return null
  const supabase = await supabaseServer()
  const { data } = await supabase.auth.getUser()
  const email = data.user?.email?.toLowerCase()
  return email && env.adminEmails.includes(email) ? email : null
}

export async function requireOwner(): Promise<string> {
  const who = await currentOwner()
  if (!who) redirect('/admin/login')
  return who
}

export function isOwnerEmail(email: string) {
  return env.adminEmails.includes(email.trim().toLowerCase())
}
