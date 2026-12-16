// Minimal service worker so the owners' admin can be installed as an app.
// Network-first: admin data must always be live, so nothing is cached.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => {})
