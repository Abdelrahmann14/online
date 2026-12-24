// The one theme state. <html data-theme> is set before first paint by the
// inline script in index.html (same key); this module only switches it.
import { useSyncExternalStore } from "react";

export type Theme = "dark" | "light";

const KEY = "online.theme";
const listeners = new Set<() => void>();

export function getTheme(): Theme {
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

export function setTheme(t: Theme) {
  document.documentElement.setAttribute("data-theme", t);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "dark" ? "#1a1d21" : "#e6e3ea");
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* private mode: theme still applies for this visit */
  }
  listeners.forEach((l) => l());
}

// Another tab changed the theme.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === KEY && (e.newValue === "dark" || e.newValue === "light") && e.newValue !== getTheme()) {
      setTheme(e.newValue);
    }
  });
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, getTheme, () => "dark" as Theme);
  return { theme, toggle: () => setTheme(theme === "dark" ? "light" : "dark") };
}
