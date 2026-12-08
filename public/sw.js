// Minimal service worker: it makes the app installable and otherwise stays out of the way.
// It never caches the API, the sign-in, or any call traffic, so nothing stale or private is kept on the device.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('Incoming Nomino call', {
    body: 'Open Nomino to answer.', icon: '/icon-192.png', tag: 'nomino-invite'
  }))
})
self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({type:'window', includeUncontrolled:true})
    const tab = tabs.find(client => /^(\/app(?:\/(?:dashboard|calls|wallet|account))?\/?|\/id\/[^/]+|\/@[^/]+)$/.test(new URL(client.url).pathname))
    if (tab) await tab.focus()
    else await self.clients.openWindow('/app')
  })())
})
self.addEventListener('fetch', () => {
  // Every request goes to the network as usual.
})
