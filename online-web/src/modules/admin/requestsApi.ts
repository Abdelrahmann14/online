import { api, type Page } from "@/lib/api";

/* ── New accounts waiting for staff ── */

/** "rejected" = sent back to the student to correct and send again; never final. */
export type RequestStatus = "pending" | "approved" | "rejected";

export type SignupRequestRow = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  /** The number answered with the code sent to it on WhatsApp. */
  phone_verified: boolean;
  gender: "male" | "female" | null;
  grade_label: string | null;
  answers: { label: string; value: string }[];
  created_at: string;
  decided_at: string | null;
  decided_by: string | null;
  /** What the student was asked to correct; on a waiting request, last time. */
  reason: string | null;
  /** The approval message on WhatsApp; null = none. */
  message_status: "queued" | "sent" | "failed" | null;
  message_error: "not_connected" | "resting" | "busy" | "not_on_whatsapp" | "refused" | "failed" | null;
};

export type SignupRules = { verify_whatsapp: boolean; review_requests: boolean };
export type SignupSettings = SignupRules & {
  /** Numbers can be checked now. */
  whatsapp_connected: boolean;
  /** WhatsApp asked the number to rest until then. */
  resting_until: string | null;
  waiting: number;
};

export const listRequests = (status: RequestStatus, q: string, page: number, size: number) =>
  api.get<Page<SignupRequestRow>>(
    `/signup-requests?${new URLSearchParams({ status, q, page: String(page), size: String(size) })}`,
  );
export const waitingRequests = () => api.get<{ count: number }>("/signup-requests/count");
/** `from`: the list they were picked from; one a colleague moved out of it meanwhile is skipped. */
export const approveRequests = (ids: string[], from: RequestStatus) =>
  api.post<{ approved: number }>("/signup-requests/approve", { ids, from });
export const rejectRequest = (id: string, reason: string) =>
  api.post<void>(`/signup-requests/${id}/reject`, { reason });
export const getSignupSettings = () => api.get<SignupSettings>("/signup-requests/settings");
/** Only the switch that was turned: a colleague may be turning the other one. */
export const setSignupSettings = (rules: Partial<SignupRules>) => api.put<SignupSettings>("/signup-requests/settings", rules);

/* ── The platform's WhatsApp number ── */

export type WhatsAppStatus = {
  /** "resting" = WhatsApp restricted the number for a while; "down" = the bridge itself does not answer. */
  state: "off" | "starting" | "qr" | "connected" | "reconnecting" | "resting" | "down";
  problem: "qr_expired" | "logged_out" | "replaced" | "locked" | "banned" | "failed" | null;
  /** The code to scan, as a data: image. */
  qr: string | null;
  phone: string | null;
  name: string | null;
  since: string | null;
  /** No number is checked before this time (WhatsApp said to slow down). */
  resting_until: string | null;
  /** Numbers checked in the last hour, and the most allowed. */
  used_hour: number;
  cap_hour: number;
};

export const getWhatsApp = () => api.get<WhatsAppStatus>("/whatsapp");
export const linkWhatsApp = () => api.post<WhatsAppStatus>("/whatsapp/link");
export const unlinkWhatsApp = () => api.post<WhatsAppStatus>("/whatsapp/unlink");
