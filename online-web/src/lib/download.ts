import { API_BASE_URL, ApiError } from "./api";
import { getToken } from "./session";

/** Authenticated file download. A plain <a href> can't carry the Bearer token
 *  (it lives in localStorage), so fetch the blob and save it client-side. */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  } catch {
    throw new ApiError(0, "تعذّر الاتصال بالخادم. تأكد من الإنترنت وحاول مرة أخرى");
  }
  if (!res.ok) {
    throw new ApiError(
      res.status,
      res.status === 401 || res.status === 403
        ? "لا يمكنك تنزيل هذا الملف حالياً"
        : res.status === 404
          ? "الملف غير موجود، ربما تم حذفه"
          : "تعذّر تنزيل الملف. حاول مرة أخرى",
    );
  }
  let blob: Blob;
  try {
    blob = await res.blob();
  } catch {
    throw new ApiError(0, "انقطع الاتصال قبل اكتمال التنزيل. حاول مرة أخرى");
  }
  saveBlob(blob, filenameOf(res, fallbackName));
}

/** The name the server gave the file (Content-Disposition), else `fallback`. */
export function filenameOf(res: Response, fallback: string): string {
  const match = /filename\*=(?:UTF-8'')?"?([^";]+)"?/i.exec(res.headers.get("content-disposition") ?? "");
  try {
    return match ? decodeURIComponent(match[1]) : fallback;
  } catch {
    return fallback; // malformed header
  }
}

export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Safari asks before it saves, and a large file takes a while to be written:
  // letting go of the address too early leaves an empty or missing file.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
