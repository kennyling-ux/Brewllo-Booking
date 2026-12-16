import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import { authConfigured, currentOwner, isOwnerEmail, supabaseServer } from '@/lib/auth'
import { env } from '@/lib/env'

export const metadata = { title: 'Owner sign in', robots: { index: false } }

async function sendLink(formData: FormData) {
  'use server'
  const email = String(formData.get('email') || '').trim().toLowerCase()
  // Only owners get a link; everyone sees the same message.
  if (email && isOwnerEmail(email) && authConfigured()) {
    const supabase = await supabaseServer()
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: `${env.siteUrl}/admin/auth/callback`, shouldCreateUser: true } })
    if (error) console.error('owner sign-in link failed', error.message)
  }
  redirect('/admin/login?sent=1')
}

export default async function Login({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  await connection()
  if (await currentOwner()) redirect('/admin')
  const sp = await searchParams
  return (
    <main className="screen no-bar stack g4" style={{ paddingTop: '18dvh' }}>
      <span className="brand">Brewllo admin</span>
      <h1 className="t-title">Sign in</h1>
      {!authConfigured() && <p className="notice amber">Supabase Auth isn&rsquo;t configured yet. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.</p>}
      {sp.sent ? (
        <p className="notice green" role="status">If that email belongs to an owner, a sign-in link is on its way. Open it on this phone.</p>
      ) : (
        <form action={sendLink} className="stack g4">
          <p className="t-body muted">We&rsquo;ll email you a sign-in link. No password.</p>
          {sp.error && <p className="notice red">That link didn&rsquo;t work or has expired. Send a new one.</p>}
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" className="input" autoComplete="email" inputMode="email" required />
          </div>
          <button className="btn btn-primary btn-block">Email me a link</button>
        </form>
      )}
    </main>
  )
}
