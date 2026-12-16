import { redirect } from 'next/navigation'

export default async function BookIndex({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = new URLSearchParams(await searchParams)
  const q = sp.toString()
  redirect(sp.get('type') ? `/book/date?${q}` : `/book/type${q ? `?${q}` : ''}`)
}
