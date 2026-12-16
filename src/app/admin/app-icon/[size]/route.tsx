import { ImageResponse } from 'next/og'
import { BrandMark } from '@/components/brand-mark'

export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const n = (await params).size === '512' ? 512 : 192
  return new ImageResponse(<BrandMark size={n} />, { width: n, height: n, headers: { 'Cache-Control': 'public, max-age=604800, immutable' } })
}
