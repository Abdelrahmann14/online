import { api } from "@/lib/api";

export type ResultMode = "on_submit" | "at_time" | "hidden";
/** Right answers show after every attempt, or once all of them were used. */
export type AnswersMode = "each_attempt" | "last_attempt";

export type ExamInfo = {
  item_id: string;
  name: string;
  duration_minutes: number;
  pass_percentage: number;
  max_attempts: number | null;
  attempts_used: number;
  can_attempt: boolean;
  best_score: number | null;
  locked: boolean;
  /** An unfinished attempt is still open: starting resumes it. */
  resumable: boolean;
  /** An earlier exam in the lecture isn't taken yet. */
  blocked?: boolean;
  question_count: number;
  total_points: number;
  result_mode: ResultMode;
  result_at: string | null;
  lecture_id: string;
  answers_mode?: AnswersMode;
  /** The unfinished attempt is open on another device right now. */
  elsewhere?: boolean;
};

export type StudentChoice = { id: string; text: string };
export type StudentQuestion = {
  id: string;
  text: string | null;
  points: number;
  has_image: boolean;
  image_version: number | null;
  /** More than one correct choice: checkboxes instead of radios. */
  multi: boolean;
  choices: StudentChoice[];
};
export type SavedAnswer = { question_id: string; choice_ids: string[] };

export type AttemptStart = {
  attempt_id: string;
  started_at: string;
  /** null = untimed */
  deadline: string | null;
  server_now: string;
  duration_minutes: number;
  resumed: boolean;
  exam_name: string;
  lecture_id: string;
  /** Already in this attempt's own random order. */
  questions: StudentQuestion[];
  saved: SavedAnswer[];
};

export type AttemptStatus = "in_progress" | "submitted" | "expired";

export type AttemptResult = {
  attempt_id: string;
  status: AttemptStatus;
  auto_submitted: boolean;
  result_visible: boolean;
  result_available_at: string | null;
  score_pct: number | null;
  passed: boolean | null;
  correct: number | null;
  total: number | null;
  score_points: number | null;
  total_points: number | null;
  time_spent_seconds: number | null;
  duration_minutes: number;
  answered: number;
  exam_item_id: string;
  lecture_id: string;
  /** The attempt's own pass mark; missing from a server not restarted since. */
  pass_percentage?: number;
  /** The review (right answers) can be opened now; missing = yes. */
  answers_visible?: boolean;
};

export type ReviewChoice = { id: string; text: string; is_correct: boolean };
export type ReviewQuestion = {
  id: string;
  text: string | null;
  points: number;
  earned: number;
  has_image: boolean;
  image_version: number | null;
  multi: boolean;
  chosen_ids: string[];
  choices: ReviewChoice[];
};
export type AttemptReview = {
  attempt_id: string;
  exam_name: string;
  score_pct: number | null;
  passed: boolean | null;
  score_points: number | null;
  total_points: number | null;
  time_spent_seconds: number | null;
  duration_minutes: number;
  questions: ReviewQuestion[];
};

export type ActiveAttempt = {
  attempt_id: string;
  exam_item_id: string;
  lecture_id: string;
  exam_name: string;
  deadline: string | null;
};

export type QuizResultRow = {
  attempt_id: string;
  exam_item_id: string;
  lecture_id: string;
  exam_name: string;
  attempt_no: number;
  status: AttemptStatus;
  auto_submitted: boolean;
  submitted_at: string | null;
  result_visible: boolean;
  result_available_at: string | null;
  score_pct: number | null;
  passed: boolean | null;
  score_points: number | null;
  total_points: number | null;
  time_spent_seconds: number | null;
  duration_minutes: number;
  /** The attempt's own pass mark: the teacher may have changed the exam's since. */
  pass_percentage: number | null;
  lecture_name: string | null;
  /** The review (right answers) can be opened now; missing = yes. */
  answers_visible?: boolean;
};

export const getExamInfo = (itemId: string) => api.get<ExamInfo>(`/student/exams/${itemId}`);
/** `resume`: go on with the unfinished attempt; 409 if it is over by now (never begins another). */
export const startAttempt = (itemId: string, resume: boolean) =>
  api.post<AttemptStart>(`/student/exams/${itemId}/attempts${resume ? "?resume=true" : ""}`);
/** PUT { choice_ids } here saves one answer (also sent with keepalive as the page closes). */
export const answerPath = (attemptId: string, questionId: string) => `/student/attempts/${attemptId}/answers/${questionId}`;
export const saveAnswer = (attemptId: string, questionId: string, choiceIds: string[]) =>
  api.put<void>(answerPath(attemptId, questionId), { choice_ids: choiceIds });
/** The exam page is still open on this device. 423 = another device has it now, 409 = the attempt is over. */
export const stillHere = (attemptId: string) => api.post<void>(`/student/attempts/${attemptId}/here`);
/** `answers`: only those the server hasn't got yet; it already holds the rest. */
export const submitAttempt = (attemptId: string, answers: SavedAnswer[]) =>
  api.post<AttemptResult>(`/student/attempts/${attemptId}/submit`, { answers });
export const getAttemptReview = (attemptId: string) => api.get<AttemptReview>(`/student/attempts/${attemptId}/review`);
/** 204 = nothing in progress → null (react-query can't hold undefined). */
export const getActiveAttempt = async () => (await api.get<ActiveAttempt | undefined>("/student/attempts/active")) ?? null;
export const quizResults = () => api.get<QuizResultRow[]>("/student/quiz-results");

export const ACTIVE_ATTEMPT_KEY = ["active-attempt"] as const;

/* ── Shared formatting ── */

/** 750 → "12:30" (minutes can exceed 59). */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** 750 → "12 د 30 ث"; 720 → "12 د"; 30 → "30 ث". */
export function shortDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m === 0) return `${r} ث`;
  return r ? `${m} د ${r} ث` : `${m} د`;
}

/** Points may come back as decimals ("17.00"): show 17, 17.5. */
export function pts(n: number | null | undefined): string {
  if (n == null) return "-";
  return String(Math.round(Number(n) * 100) / 100);
}
