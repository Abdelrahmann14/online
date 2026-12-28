// Device notifications: what the bells show, shown by the phone or the laptop
// too, even while the platform is closed. The server pushes them
// (PushDispatcher); the service worker shows them (public/sw.js).
import { useSyncExternalStore } from "react";
import { API_BASE_URL, api } from "@/lib/api";
import { activeServiceWorker, isInstalled, isIos, serviceWorkerRegistration } from "@/lib/pwa";
import { getToken } from "@/lib/session";

/**
 * Where this device stands:
 * - "unsupported": the browser cannot do it;
 * - "ios-install": an iPhone in Safari, which allows it only once the platform
 *   is added to the home screen and opened from there;
 * - "ask": supported and not asked yet, so it waits for the user to press;
 * - "denied": refused, and only the browser's site settings can undo it;
 * - "on": notices reach this device.
 */
export type PushState = "unsupported" | "ios-install" | "ask" | "denied" | "on";

function supported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function current(): PushState {
  if (!supported()) return isIos() && !isInstalled() ? "ios-install" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  return Notification.permission === "granted" ? "on" : "ask";
}

let state: PushState = typeof window === "undefined" ? "unsupported" : current();
const listeners = new Set<() => void>();
function refresh() {
  const next = current();
  if (next !== state) {
    state = next;
    listeners.forEach((l) => l());
  }
}

/** Components following the state; the window's focus listener lives while there is one. */
let subscribers = 0;
function subscribe(l: () => void) {
  listeners.add(l);
  // The permission can change in the browser's site settings while the app
  // is open; coming back to the window is when that shows.
  if (subscribers++ === 0) window.addEventListener("focus", refresh);
  return () => {
    listeners.delete(l);
    if (--subscribers === 0) window.removeEventListener("focus", refresh);
  };
}

export function usePushState(): PushState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => "unsupported",
  );
}

type PushConfig = { enabled: boolean; public_key?: string };

let config: Promise<PushConfig> | null = null;
function pushConfig(): Promise<PushConfig> {
  config ??= api.get<PushConfig>("/push/config").catch((e) => {
    config = null; // try again next time
    throw e;
  });
  return config;
}

/**
 * Whether the server sends device notifications at all (it needs its keys).
 * Until it does, offering «تفعيل الإشعارات» would ask the browser for a
 * permission that leads nowhere.
 */
export async function pushAvailable(): Promise<boolean> {
  try {
    const cfg = await pushConfig();
    return cfg.enabled && Boolean(cfg.public_key);
  } catch {
    return false;
  }
}

function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(b64url.length / 4) * 4, "=");
  const raw = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a);
  return x.every((v, i) => v === b[i]);
}

/**
 * What was already reported, so a re-render does not re-post it: the endpoint,
 * and the session it was reported in. A new password starts a new session, and
 * until it reports the address the server counts this device as signed out.
 */
let reported: { endpoint: string; token: string | null } | null = null;
/** The sign-out still unsubscribing this device, if any (dropPush). */
let dropping: Promise<void> | null = null;
/** Sign-outs so far: a syncPush that began before one must not undo it. */
let signOuts = 0;

/**
 * Makes sure this device is subscribed and the server knows it, when the
 * permission is already there. Runs on every sign-in and app start: a device
 * whose push address changed, or that signed in as somebody else, is put right
 * without anyone pressing anything. Never asks for the permission itself.
 * Resolves to whether the server has this device now.
 */
export async function syncPush(): Promise<boolean> {
  const at = signOuts;
  // A sign-out still unsubscribing would otherwise drop the address made here.
  if (dropping) await dropping;
  if (current() !== "on" || !navigator.onLine) return false;
  const reg = await activeServiceWorker();
  if (!reg || at !== signOuts) return false;
  const cfg = await pushConfig();
  if (!cfg.enabled || !cfg.public_key || at !== signOuts) return false;

  const key = keyBytes(cfg.public_key);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options.applicationServerKey, key)) {
    // Subscribed under another server key: that address can no longer be used.
    await sub.unsubscribe().catch(() => {});
    sub = null;
  }
  if (at !== signOuts) return false;
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const token = getToken();
  if (at === signOuts) {
    if (reported?.endpoint === sub.endpoint && reported.token === token) return true;
    await api.post("/push/subscriptions", sub.toJSON());
  }
  if (at !== signOuts) {
    // Signed out while the address was being made or on its way: the sign-out
    // did not see it. A later sign-in makes its own.
    if (getToken() === null || getToken() === token) await sub.unsubscribe().catch(() => {});
    return false;
  }
  reported = { endpoint: sub.endpoint, token };
  return true;
}

/**
 * The user pressed «تفعيل الإشعارات»: asks the browser (only allowed from a
 * click), then subscribes. Resolves to the state the device ends up in; fails
 * when it is allowed but could not be registered.
 */
export async function enablePush(): Promise<PushState> {
  if (!supported()) return current();
  await Notification.requestPermission();
  refresh();
  if (current() === "on" && !(await syncPush())) throw new Error("not registered");
  return current();
}

/**
 * Sign-out: this device stops receiving the account's notices. The server is
 * told with the token of the account that is leaving (passed in, since the
 * session is already cleared), quickly so a dead line never holds up signing
 * out; then the subscription itself is dropped, so even a server that was not
 * reached is answered "gone" on its next push. Its banners in the tray go too.
 */
export function dropPush(token: string | null): Promise<void> {
  signOuts++;
  reported = null;
  setDeviceBadge(0);
  // One after the other, and kept so the next sign-in's syncPush waits for it.
  const run = (dropping ?? Promise.resolve()).then(() => unsubscribe(token));
  dropping = run;
  void run.then(() => {
    if (dropping === run) dropping = null;
  });
  return run;
}

async function unsubscribe(token: string | null): Promise<void> {
  await clearDeviceNotifications();
  try {
    const reg = await serviceWorkerRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    if (token && navigator.onLine) {
      await Promise.race([
        fetch(`${API_BASE_URL}/push/subscriptions/remove`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        }).catch(() => {}),
        new Promise((r) => setTimeout(r, 2000)),
      ]);
    }
    await sub.unsubscribe();
  } catch {
    /* nothing to undo */
  }
}

/** Once the bell is opened, the banners in the tray are read too. */
export async function clearDeviceNotifications(): Promise<void> {
  try {
    const reg = await serviceWorkerRegistration();
    for (const n of (await reg?.getNotifications()) ?? []) n.close();
  } catch {
    /* not supported here */
  }
}

/** The bell's unread count on the installed app's icon, where the system shows one. */
export function setDeviceBadge(count: number) {
  if (!("setAppBadge" in navigator)) return;
  (count > 0 ? navigator.setAppBadge(count) : navigator.clearAppBadge()).catch(() => {});
}
