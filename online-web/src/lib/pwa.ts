// The installed app: the service worker (public/sw.js, notifications only,
// nothing cached) and the browser's offer to install the platform as an app of
// its own on a laptop or a phone.
import { useSyncExternalStore } from "react";
import { asset } from "@/lib/asset";

/**
 * Registers the worker that shows notifications on the device. Called once
 * somebody is signed in (DeviceSetup): a visitor on the landing page has no use
 * for it. The worker caches nothing, so the dev server runs it too.
 */
export function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  const register = () => {
    navigator.serviceWorker.register(asset("sw.js")).catch(() => {
      /* an old browser, or a private window that refuses it: the site runs as before */
    });
  };
  // After the page's own files, so the worker's download never competes with them.
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}

/** The worker this page runs under, if any. */
export async function serviceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

/** The worker once it is active (a push subscription needs one), or null if none becomes active in time. */
export async function activeServiceWorker(timeoutMs = 20_000): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
  ]);
}

/** Already running as the installed app, not in a browser tab. */
export function isInstalled(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** iPhone and iPad (an iPad reports itself as a Mac with a touch screen). */
export function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/**
 * Chrome and Edge announce, once per page load, that the platform can be
 * installed. The announcement is kept so «تثبيت التطبيق» can raise the
 * browser's own install dialog. Listened for from the first moment, since it
 * can fire before React has drawn anything.
 */
let installEvent: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installEvent = e as InstallPromptEvent;
    changed();
  });
  window.addEventListener("appinstalled", () => {
    installEvent = null;
    changed();
  });
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

/** True while the browser holds an install offer for this page. */
export function useCanInstall(): boolean {
  return useSyncExternalStore(subscribe, () => installEvent !== null, () => false);
}

/** Opens the browser's install dialog. Must run from a click. */
export async function installApp(): Promise<void> {
  const e = installEvent;
  if (!e) return;
  try {
    await e.prompt();
  } finally {
    // The offer is single-use either way.
    installEvent = null;
    changed();
  }
}
