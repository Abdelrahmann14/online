import { api } from "@/lib/api";

/** The student's birthday gift box (season 1 Aug → 31 May; see BirthdayGiftService). */
export type BirthdayGift = {
  /** "ready" = still closed; "opened" = opened, shown until the birthday ends. */
  state: "ready" | "opened";
  birthday: string;
  first_name: string;
  gender: "male" | "female" | null;
  /** The age they turn, when the birth date looks real. */
  age: number | null;
  grade_label: string;
  /** Free-lecture code for their grade; only once opened. */
  code: string | null;
  code_used: boolean | null;
  /** Staff stopped the code: it opens nothing any more. */
  code_stopped?: boolean | null;
  opened_at: string | null;
};

/** null = no gift to show now (204). */
export const getBirthdayGift = async () => (await api.get<BirthdayGift | undefined>("/birthday-gift")) ?? null;

export const openBirthdayGift = () => api.post<BirthdayGift>("/birthday-gift/open");
