// The old app keeps itself in the browser and answers before the server does, so a redirect alone
// never reaches people who have been here before. This replaces it, removes it, and reloads.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      // A page can only be reloaded by the worker in charge of it.
      await self.clients.claim();
      const pages = await self.clients.matchAll({ type: 'window' });
      await Promise.all((await caches.keys()).map(key => caches.delete(key)));
      await self.registration.unregister();
      await Promise.all(pages.map(page => page.navigate(page.url).catch(() => {})));
    })(),
  );
});
