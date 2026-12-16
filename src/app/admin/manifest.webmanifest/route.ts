export function GET() {
  return Response.json(
    {
      name: 'Brewllo admin',
      short_name: 'Brewllo',
      start_url: '/admin',
      scope: '/admin',
      display: 'standalone',
      background_color: '#14100d',
      theme_color: '#14100d',
      icons: [
        { src: '/admin/app-icon/192', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
        { src: '/admin/app-icon/512', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
      ],
    },
    { headers: { 'Content-Type': 'application/manifest+json' } },
  )
}
