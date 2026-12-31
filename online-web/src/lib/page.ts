import { lazy, type ComponentType } from "react";

/** The site is published again while this tab is open: the files its other pages
 *  live in are gone from the server, and loading the site again brings the new
 *  ones. Once a minute at most, so a file that is really missing cannot loop. */
function reloadForNewVersion(): boolean {
  if (!navigator.onLine) return false;
  const KEY = "online.reloadedAt";
  try {
    if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < 60_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

/** Fetches a page's code; the loader stays up while the site reloads. */
export const fetchPage = <T,>(load: () => Promise<T>): Promise<T> =>
  load().catch((e: unknown) => {
    if (reloadForNewVersion()) return new Promise<never>(() => {});
    throw e;
  });

/** A page in a file of its own, fetched the first time it is opened. */
export const page = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) =>
  lazy(() => fetchPage(load).then((m) => ({ default: m[name] })));
