importScripts("https://storage.googleapis.com/workbox-cdn/releases/7.4.1/workbox-sw.js");

// The experiment's own files, so that it works offline. The assets shared with
// other experiments are not in this list: see below.
workbox.precaching.precacheAndRoute(self.__WB_MANIFEST);

// Shared assets have a version in their path and never change, so one download
// serves every experiment of the lab.
const SHARED_ASSETS = new URL(self.__SHARED_ASSETS, self.location.href).href;
workbox.routing.registerRoute(
  ({ url }) => url.href.startsWith(SHARED_ASSETS),
  new workbox.strategies.CacheFirst({
    cacheName: "vlabs-shared-assets",
    plugins: [
      new workbox.cacheableResponse.CacheableResponsePlugin({ statuses: [200] }),
      new workbox.expiration.ExpirationPlugin({ maxEntries: 100, purgeOnQuotaError: true }),
    ],
  })
);

// Everything else a page loads can change without its URL changing. Answer from
// the cache and refresh it for the next visit.
workbox.routing.registerRoute(
  ({ request }) => ["script", "style", "font", "image"].includes(request.destination),
  new workbox.strategies.StaleWhileRevalidate({
    plugins: [new workbox.cacheableResponse.CacheableResponsePlugin({ statuses: [200] })],
  })
);
