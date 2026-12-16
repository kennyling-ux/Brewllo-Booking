import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import './globals.css'

// Inter variable, self-hosted by next/font, Latin subset only.
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' })

const site = process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000')

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: 'Brewllo · Book a night', template: '%s · Brewllo' },
  description: 'Book a table, a group night or catering at Brewllo. Invite friends so everyone picks their own food and drinks, and pay at the counter.',
  openGraph: { siteName: 'Brewllo', type: 'website' },
  appleWebApp: { title: 'Brewllo', statusBarStyle: 'black-translucent' },
  formatDetection: { telephone: false },
}

export const viewport: Viewport = {
  themeColor: '#14100d',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  )
}
