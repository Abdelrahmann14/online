import { api } from "@/lib/api";

export type NamedCount = { key: string; label: string; value: number };

export type DashboardTotals = {
  students: number;
  students_new: number;
  students_active: number;
  staff: number;
  grades: number;
  courses_online: number;
  courses_center: number;
  courses_hidden: number;
  lectures_active: number;
  lectures_hidden: number;
  videos: number;
  video_seconds: number;
  exams: number;
  questions: number;
  materials: number;
  offers_active: number;
  vouchers_total: number;
  vouchers_used: number;
  vouchers_unused: number;
  enrollments_active: number;
};

export type KpiKey = "signups" | "enrollments" | "value" | "codes_used" | "views" | "attempts" | "questions";

/** Range total, the total of the range before it, and one value per day (oldest first). */
export type Kpi = { key: KpiKey; value: number; previous: number; series: number[] };

export type Ref = { id: string | null; course_id: string | null; lecture_id: string | null; name: string | null; detail: string | null };

export type AttentionKey = "unanswered" | "empty_lectures" | "exams_no_questions" | "empty_courses" | "low_codes";
export type Attention = { key: AttentionKey; count: number; items: Ref[] };

/** `opened`: students it was opened for in the range; `value`: its own codes at its price (not what offers opened). */
export type LectureStat = { id: string; course_id: string; name: string; course_name: string; opened: number; value: number };
export type VideoStat = {
  id: string;
  lecture_id: string;
  course_id: string;
  title: string;
  lecture_name: string;
  views: number;
  viewers: number;
  completions: number;
};
export type ExamStat = {
  id: string;
  lecture_id: string;
  course_id: string;
  name: string;
  lecture_name: string;
  attempts: number;
  avg_score: number | null;
  pass_rate: number | null;
};
export type StudentStat = {
  id: string;
  name: string;
  grade: string | null;
  views: number;
  completions: number;
  attempts: number;
  avg_score: number | null;
};
export type DashboardEvent = { type: "signup" | "enroll" | "exam" | "question"; at: string; who: string; what: string | null; detail: string | null };

export type DashboardData = {
  days: number;
  from: string;
  to: string;
  totals: DashboardTotals;
  kpis: Kpi[];
  attention: Attention[];
  students_by_grade: NamedCount[];
  gender: NamedCount[];
  top_lectures: LectureStat[];
  top_videos: VideoStat[];
  exams: { attempts: number; avg_score: number | null; pass_rate: number | null; hardest: ExamStat[] };
  codes_by_grade: { grade: string; unused: number; used: number }[];
  vouchers_by_status: NamedCount[];
  enrollments_by_source: NamedCount[];
  /** Empty, like `birthdays`, for staff who may not see the students (read:users); `recent` then has no names. */
  top_students: StudentStat[];
  recent: DashboardEvent[];
  birthdays: { name: string; grade: string | null; age: number | null }[];
  upcoming_results: { exam: string; lecture_name: string; at: string }[];
};

export type DashboardRange = 7 | 30 | 90;

export const getDashboard = (days: DashboardRange) => api.get<DashboardData>(`/admin/dashboard?days=${days}`);
