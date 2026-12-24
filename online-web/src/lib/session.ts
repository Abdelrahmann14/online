// The JWT lives in memory (fast, survives no reload) mirrored to localStorage
// (survives reload). Read synchronously at module load so the first API call
// already carries the token - closing the first-request race.

const STORAGE_KEY = "online.token";

let token: string | null = readInitial();

function readInitial(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function getToken(): string | null {
  return token;
}

export function setToken(value: string | null): void {
  token = value;
  try {
    if (value) localStorage.setItem(STORAGE_KEY, value);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private mode / blocked storage: memory copy still works this session.
  }
}

// Another tab signed in, out, or as somebody else: this tab follows it. A
// reload is the simplest way to drop everything the old account had loaded.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    // key null = that storage was cleared as a whole.
    if (e.key !== null && e.key !== STORAGE_KEY) return;
    const next = readInitial();
    if (next === token) return;
    token = next;
    window.location.reload();
  });
}
