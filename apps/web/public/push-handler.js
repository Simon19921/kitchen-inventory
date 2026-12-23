// Expiry alerts (M4), loaded into the app's service worker (vite.config.ts, workbox.importScripts).
// Shows the notification the server sent, and opens the app on the alert screen when tapped.

/** Only paths inside this app (never another site). */
function appPath(url) {
  // "/\\host" is read as "//host" by browsers.
  return typeof url === 'string' && /^\/(?![/\\])/.test(url) ? url : '/'
}

/** Asks an open app to go there itself, so what is on screen (a photo review, typed text) is
 *  kept. False when nothing answers within a second (an older version of the page). */
function askToOpen(client, path) {
  return new Promise((resolve) => {
    const channel = new MessageChannel()
    const done = (answered) => {
      clearTimeout(timer)
      channel.port1.close()
      resolve(answered)
    }
    const timer = setTimeout(() => done(false), 1000)
    channel.port1.onmessage = () => done(true)
    client.postMessage({ type: 'open', url: path }, [channel.port2])
  })
}

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = {}
  }
  event.waitUntil(
    self.registration.showNotification(typeof data.title === 'string' ? data.title : 'Kitchen Inventory', {
      body: typeof data.body === 'string' ? data.body : '',
      tag: typeof data.tag === 'string' ? data.tag : 'expiry',
      renotify: true,
      icon: '/icons/v2/orange/pwa-192x192.png',
      data: { url: appPath(data.url) },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const path = appPath(event.notification.data && event.notification.data.url)
  const url = new URL(path, self.location.origin).href
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const open = windows.find((w) => new URL(w.url).origin === self.location.origin)
      if (open) {
        await open.focus()
        if (!(await askToOpen(open, path)) && 'navigate' in open) await open.navigate(url).catch(() => undefined)
        return
      }
      await self.clients.openWindow(url)
    })(),
  )
})
