// Minimal service worker: it makes the app installable and otherwise stays out of the way.
// It never caches the API, the sign-in, or any call traffic, so nothing stale or private is kept on the device.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => {
  // Every request goes to the network as usual.
})
