/* The installed app's service worker (served as /sw.js, registered by src/lib/pwa.ts).
 *
 * Online only, on purpose: it caches nothing and never answers a request, so
 * every page and every file comes from the server exactly as in a browser tab,
 * and with no connection the app fails like any website. Its one job is
 * device notifications: show what the server pushes (PushDispatcher) and open
 * the right screen when one is tapped.
 */

/** A path on this site: "/x", never "//host" or "/\host" (another site). */
const IN_APP = /^\/(?![/\\])/;
/** The folder the site is served from: "" at the root of a domain. */
const BASE = new URL(self.registration.scope).pathname.replace(/\/$/, "");

/** The platform's open windows, the one in front first. Another site may live on
 *  the same domain (GitHub Pages gives each project a folder): not its windows. */
async function appWindows() {
  const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const front = (c) => (c.focused ? 2 : c.visibilityState === "visible" ? 1 : 0);
  return all.filter((c) => c.url.startsWith(self.registration.scope)).sort((a, b) => front(b) - front(a));
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(notify(data));
});

async function notify(data) {
  // The bell's count on the app icon, where the system shows one.
  if (typeof data.unread === "number" && self.navigator.setAppBadge) {
    try {
      if (data.unread > 0) await self.navigator.setAppBadge(data.unread);
      else await self.navigator.clearAppBadge();
    } catch {
      /* not supported here */
    }
  }
  // An open window refreshes its bell now instead of on its next poll.
  for (const c of await appWindows()) {
    c.postMessage({ type: "online:notification" });
  }
  // Always shown, even with the app in front: Safari withdraws the permission
  // from a site that receives a push and shows nothing.
  const link = typeof data.link === "string" && IN_APP.test(data.link) ? data.link : "/user";
  await self.registration.showNotification(data.title || "منصة مستر تامر", {
    body: data.body || "",
    icon: `${BASE}/icons/icon-192.png?v=4`,
    badge: `${BASE}/icons/badge-96.png?v=4`,
    dir: "rtl",
    lang: "ar",
    // A newer message about the same thing replaces the older one in the tray.
    tag: data.tag || undefined,
    renotify: Boolean(data.tag),
    timestamp: Date.now(),
    data: { url: link, state: data.state || null },
  });
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { url: link, state = null } = event.notification.data || {};
  const url = typeof link === "string" && IN_APP.test(link) ? link : "/user";
  event.waitUntil(
    (async () => {
      const [win] = await appWindows();
      // Focus first: the click's permission to raise a window is short-lived.
      // A window that can't be raised (closing, asleep) leaves the tap to a new one.
      if (win && (await win.focus().then(() => true, () => false))) {
        // The app moves itself there (no reload, nothing typed is lost).
        win.postMessage({ type: "online:open", url, state });
        return;
      }
      // A new window gets no state: a video's questions panel travels in the
      // address instead (the lecture page reads ?questions= and drops it).
      const itemId = state && state.questionsFor && state.questionsFor.itemId;
      await self.clients.openWindow(
        typeof itemId === "string" && itemId
          ? `${BASE}${url}${url.includes("?") ? "&" : "?"}questions=${encodeURIComponent(itemId)}`
          : BASE + url,
      );
    })(),
  );
});
