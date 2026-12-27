import { api } from "@/lib/api";

export type RedeemResult = {
  /** "free" = it needed no code (one sent with it stays unspent). */
  target_type: string;
  /** Newly opened lectures; 0 = the student had it already and no code was spent. */
  enrolled_lectures: number;
  offer_name?: string | null;
  /** Every lecture the code covers, now open to the student. */
  lecture_ids?: string[];
};

/** A paid online lecture a grade code can open. */
export type BuyableLecture = { id: string; name: string; price: number; course_id: string; course_name: string };
export type CheckResult = { target_type: "grade" | "lecture" | "offer"; grade_id: string; grade_name: string | null; lectures: BuyableLecture[] };

/** Validate a code without spending it. */
export const checkCode = (code: string) => api.post<CheckResult>("/redeem/check", { code });

export const redeem = (code: string) => api.post<RedeemResult>("/redeem", { code });

/** "شراء" one lecture: free ones need no code; paid ones need a code that covers it. */
export const buyLecture = (lectureId: string, code?: string) =>
  api.post<RedeemResult>(`/redeem/lectures/${lectureId}`, code ? { code } : {});
