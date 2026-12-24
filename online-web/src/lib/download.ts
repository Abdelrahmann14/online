import { ApiError } from "./api";
import { getToken } from "./session";

const BASE_URL = import.meta.env.VITE_API_URL ?? "/api";

/** Authenticated file download. A plain <a href> can't carry the Bearer token
 *  (it lives in localStorage), so fetch the blob and save it client-side. */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  } catch {
    throw new ApiError(0, "تعذّر الاتصال بالخادم. تأكد من الإنترنت وحاول مرة أخرى");
  }
  if (!res.ok) {
    throw new ApiError(
      res.status,
      res.status === 401 || res.status === 403 ? "لا يمكنك تنزيل هذا الملف حالياً" : "تعذّر تنزيل الملف. حاول مرة أخرى",
    );
  }
  const blob = await res.blob();
  const disposition = res.headers.get("content-disposition") ?? "";
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
  const name = match ? decodeURIComponent(match[1]) : fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
