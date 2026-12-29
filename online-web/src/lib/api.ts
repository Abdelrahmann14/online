// Thin fetch client. Same-origin /api (or VITE_API_URL), attaches the Bearer
// token, and normalizes RFC-7807 problem responses to an ApiError carrying the
// Arabic `detail`. A genuine 401 triggers a session drop via the onUnauthorized
// hook (wired by AuthProvider) so a stale token cannot wedge the app.

import { asset } from "./asset";
import { getToken, setToken } from "./session";

/**
 * A build published without its API (GitHub Pages) has two states:
 * - for visitors, nothing is sent anywhere, so a password typed there never
 *   leaves the page;
 * - on the developer's own computer, opened once with ?local=1, it uses the API
 *   running on that computer, and keeps doing so there (?local=0 turns it off).
 * It is asked for, not detected: looking for a local server by itself would make
 * the browser ask every visitor for access to their own network.
 */
const PUBLISHED_WITHOUT_API = import.meta.env.VITE_NO_API === "1";
const LOCAL_API = PUBLISHED_WITHOUT_API && localApiWanted();
const NO_API = PUBLISHED_WITHOUT_API && !LOCAL_API;

function localApiWanted(): boolean {
  const KEY = "online.localApi";
  try {
    const asked = new URLSearchParams(window.location.search).get("local");
    if (asked === "1") localStorage.setItem(KEY, "1");
    else if (asked === "0") localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

// Empty counts as not set: the Pages build passes the variable on even when there is none.
const BASE_URL = LOCAL_API ? "http://localhost:8001/api" : import.meta.env.VITE_API_URL || "/api";
/** The API root every request uses; also for plain <img src> URLs. */
export const API_BASE_URL = BASE_URL;

/**
 * What the landing page shows from the server, saved as files next to the site
 * (public/snapshot, made by `npm run snapshot`). They stand in for it where there
 * is none, and when it cannot be reached (a closed tunnel, say): without them a
 * visitor on a phone gets half a page.
 */
let fromFiles = NO_API;
const IN_SNAPSHOT = /^\/public\/[a-z-]+$/;
const snapshotOf = (path: string, type: "json" | "jpg") => asset(`snapshot${path}.${type}`);

/** Address of a picture anyone may see, e.g. "/public/courses/{id}/image". */
export const publicPicture = (path: string, version: number) =>
  fromFiles ? snapshotOf(path, "jpg") : `${BASE_URL}${path}?v=${version}`;

async function fromSnapshot<T>(path: string, message: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(snapshotOf(path, "json"), { signal }).catch(() => null);
  if (!res?.ok || !res.headers.get("content-type")?.includes("json")) throw new ApiError(0, message);
  fromFiles = true; // its pictures too
  return (await res.json()) as T;
}

export class ApiError extends Error {
  status: number;
  detail: string;
  reference?: string;
  /** Per-field Arabic messages ({field: message}) from validation failures. */
  errors: Record<string, string>;

  constructor(status: number, detail: string, reference?: string, errors: Record<string, string> = {}) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
    this.reference = reference;
    this.errors = errors;
  }
}

let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: () => void): void {
  onUnauthorized = fn;
}

type Options = {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
  /** Leave the saved token out (signing in): with it, a wrong password would
   *  read as "the session died" and drop a session that is only unchecked. */
  anonymous?: boolean;
};

async function request<T>(path: string, opts: Options = {}): Promise<T> {
  const saved = !opts.method && opts.body === undefined && IN_SNAPSHOT.test(path);
  if (NO_API) {
    if (saved) return fromSnapshot<T>(path, NO_API_MESSAGE, opts.signal);
    throw new ApiError(0, NO_API_MESSAGE);
  }
  const headers: Record<string, string> = { Accept: "application/json" };
  const token = opts.anonymous ? null : getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let body: BodyInit | undefined;
  if (opts.body instanceof FormData) {
    body = opts.body; // the browser sets the multipart boundary itself
  } else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
      headers,
      body,
      signal: opts.signal,
    });
    if (saved) fromFiles = false;
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    if (saved) return fromSnapshot<T>(path, NETWORK_MESSAGE, opts.signal);
    throw new ApiError(0, NETWORK_MESSAGE);
  }

  // 401 with a token = the session died. Without one (login form) it is the
  // server's own answer, e.g. wrong password, handled below like any error.
  if (res.status === 401 && token) {
    // Only when that token is still the session: a late answer to a request
    // sent before signing in again (another account) must not end this one.
    if (getToken() === token) {
      setToken(null);
      onUnauthorized?.();
    }
    throw new ApiError(401, "انتهت الجلسة. سجّل الدخول من جديد");
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const contentType = res.headers.get("content-type") ?? "";
  const isJson = contentType.includes("json");
  const payload = isJson ? await res.json().catch(() => null) : null;

  if (!res.ok) {
    const raw = payload?.detail as string | undefined;
    // The backend speaks Arabic; anything else (stack-ish/English text) is
    // technical noise, so the user sees a plain status-based message instead.
    const detail = raw && ARABIC.test(raw) ? raw : statusMessage(res.status);
    const reference = payload?.reference as string | undefined;
    const errors: Record<string, string> = {};
    if (payload?.errors && typeof payload.errors === "object") {
      for (const [k, v] of Object.entries(payload.errors as Record<string, unknown>)) {
        if (typeof v === "string" && ARABIC.test(v)) errors[k] = v;
      }
    }
    throw new ApiError(res.status, detail, reference, errors);
  }

  return payload as T;
}

const ARABIC = /[؀-ۿ]/;
const NO_API_MESSAGE = "هذه نسخة للعرض فقط، والدخول والكورسات غير متاحين فيها الآن";
const NETWORK_MESSAGE = LOCAL_API
  ? "تعذّر الاتصال بالخادم على هذا الجهاز. تأكد أنه يعمل وأن المتصفح مسموح له بالوصول إليه"
  : "تعذّر الاتصال بالخادم. تأكد من الإنترنت وحاول مرة أخرى";

function statusMessage(status: number): string {
  if (status === 401) return "بيانات الدخول غير صحيحة";
  if (status === 403) return "ليست لديك صلاحية لتنفيذ هذا الإجراء";
  if (status === 404) return "العنصر غير موجود، ربما تم حذفه";
  if (status === 409) return "تعارض مع بيانات موجودة. راجع المدخلات وحاول مرة أخرى";
  if (status === 413) return "الملف أكبر من الحجم المسموح";
  if (status === 429) return "محاولات كثيرة. انتظر قليلاً ثم حاول مرة أخرى";
  if (status >= 500) return "حدث خطأ في الخادم ولم يكتمل الإجراء. حاول بعد قليل";
  return "تعذّر إتمام الطلب. راجع المدخلات وحاول مرة أخرى";
}

/** Human message for any thrown value: the API's Arabic detail when present,
 *  otherwise the caller's context-specific fallback. */
export function errorMessage(e: unknown, fallback: string): string {
  return e instanceof ApiError ? e.detail : fallback;
}

export const api = {
  signIn: <T>(body: unknown) => request<T>("/auth/login", { method: "POST", body, anonymous: true }),
  get: <T>(path: string, signal?: AbortSignal) => request<T>(path, { signal }),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: "POST", body }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: "PUT", body }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: "PATCH", body }),
  del: <T>(path: string) => request<T>(path, { method: "DELETE" }),
  /** Multipart upload of one file under the field name "file", with any other `fields`. */
  upload: <T>(path: string, file: Blob, method = "PUT", fields: Record<string, string> = {}) => {
    const fd = new FormData();
    for (const [name, value] of Object.entries(fields)) fd.append(name, value);
    fd.append("file", file);
    return request<T>(path, { method, body: fd });
  },
};

/** Authenticated binary GET (e.g. an avatar) as an object URL. */
export async function fetchObjectUrl(path: string, signal?: AbortSignal): Promise<string> {
  if (NO_API) throw new ApiError(0, NO_API_MESSAGE);
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(0, NETWORK_MESSAGE);
  }
  if (!res.ok) throw new ApiError(res.status, statusMessage(res.status));
  return URL.createObjectURL(await res.blob());
}

/** Spring Page<T> shape, typed once. */
export type Page<T> = {
  content: T[];
  number: number;
  size: number;
  total_elements: number;
  total_pages: number;
};
