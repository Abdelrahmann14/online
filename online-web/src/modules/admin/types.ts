import type { AnswerValue, FormField } from "@/modules/auth/dynamicFields";
export type Grade = {
  id: string;
  label_ar: string;
  /** Free-text group heading (e.g. "المرحلة الثانوية"); null = ungrouped. */
  stage: string | null;
  sort_order: number;
  active: boolean;
};

/** Grade as the super admin manages it, with what points at it. */
export type GradeAdmin = Grade & {
  courses: number;
  offers: number;
  students: number;
  /** Signups of this grade not accepted yet. */
  requests?: number;
};

export type Permission = { id: string; code: string };

export type Role = { id: string; name: string; permissions: Permission[] };

export type UserSummary = {
  id: string;
  first_name: string;
  second_name: string;
  email: string;
  phone: string | null;
  grade_id: string | null;
  grade_label: string | null;
  status: string;
  roles: string[];
  /** "self" = registered from the public signup page, "admin" = added by staff. */
  signup_source: "admin" | "self";
  created_at: string;
  /** Short stable member number (1, 2, 3...). */
  user_no: number;
};

/* ── Catalog ── */

export type CourseSummary = {
  id: string;
  name: string;
  grade_id: string;
  grade_label: string | null;
  status: string;
  type: string;
  lecture_count: number;
  description: string | null;
  /** Cover version (epoch ms); null = no image. */
  image_version: number | null;
};

export type CourseDetail = CourseSummary & { created_at: string };

export type Lecture = {
  id: string;
  course_id: string;
  name: string;
  description: string | null;
  price: number;
  status: string;
  item_count: number;
};

export type VideoDetail = {
  title: string;
  description: string | null;
  external_ref: string;
  duration_seconds: number | null;
  max_views: number | null;
};

export type ExamDetail = {
  name: string;
  duration_minutes: number | null;
  pass_percentage: number | null;
  max_attempts: number | null;
  /** When the student sees the score + review. Older servers omit it (= on_submit). */
  result_mode?: ResultMode;
  /** ISO instant; set only with result_mode "at_time". */
  result_at?: string | null;
  answers_mode?: AnswersMode;
};

export type ResultMode = "on_submit" | "at_time" | "hidden";
/** Right answers show after every attempt, or (with a limit) once all of them were used. */
export type AnswersMode = "each_attempt" | "last_attempt";

export type Item = {
  id: string;
  type: "video" | "exam";
  sort_order: number;
  video: VideoDetail | null;
  exam: ExamDetail | null;
  /** Visible to students. Drafts are hidden, never block the sequence and are never announced. */
  published: boolean;
  published_at: string | null;
  /** Exams only (0 for videos): questions with a text or a picture. An exam is published only with at least one. */
  question_count: number;
};

export type AdminChoice = { id: string; text: string; is_correct: boolean; sort_order: number };
export type AdminQuestion = {
  id: string;
  /** May be blank for an image-only question. */
  text: string | null;
  /** 1..100; older servers omit it (= 1). */
  points?: number;
  sort_order: number;
  has_image?: boolean;
  /** Image version (epoch ms); null = no image. */
  image_version?: number | null;
  choices: AdminChoice[];
  /** Moves on every edit; sent back with one, so it never overwrites somebody else's. */
  version?: number;
};

export type Material = {
  id: string;
  lecture_id: string;
  title: string;
  file_type: string | null;
  description: string | null;
  sort_order: number;
  created_at: string;
  /** Optional: newer servers send the file size. */
  size_bytes?: number | null;
};

/* ── Offers & vouchers ── */

export type OfferSummary = {
  id: string;
  name: string;
  grade_id: string;
  grade_label: string | null;
  price: number;
  discount: number | null;
  slug: string;
  status: string;
  lecture_count: number;
  /** Codes generated for this offer, and how many are still unused (older servers omit them). */
  codes_total?: number;
  codes_unused?: number;
  /** Students who used one of its codes. */
  buyers?: number;
  /** Cover picture version; null = no picture (older servers omit it). */
  image_version?: number | null;
};

export type OfferDetail = {
  id: string;
  name: string;
  brief: string | null;
  grade_id: string;
  grade_label: string | null;
  price: number;
  discount: number | null;
  slug: string;
  status: string;
  lecture_ids: string[];
  image_version?: number | null;
};

export type VoucherBatch = {
  id: string;
  target_type: string;
  lecture_id: string | null;
  offer_id: string | null;
  grade_id: string | null;
  amount: number;
  used: number;
  /** Codes of the batch stopped from the admin. */
  voided: number;
  created_at: string;
};

/** One code's whole story: generated (who/when) → used (who/when/on which lecture). */
export type VoucherAudit = {
  id: string;
  code: string;
  status: "unused" | "used" | "void";
  target_type: "grade" | "lecture" | "offer";
  batch_id: string | null;
  grade_name: string | null;
  created_by_name: string | null;
  created_at: string;
  redeemed_by: string | null;
  redeemed_by_name: string | null;
  redeemed_by_phone: string | null;
  redeemed_at: string | null;
  lecture_name: string | null;
  course_name: string | null;
  offer_name: string | null;
  /** Set when the code was stopped (status void). */
  voided_at: string | null;
  voided_by_name: string | null;
};

export type GenerateResult = { batch_id: string; target_type: string; amount: number; codes: string[] };

export type MemberLecture = {
  enrollment_id: string;
  lecture_id: string;
  lecture_name: string;
  course_name: string;
  source: string;
  status: string;
  created_at: string;
  /** Staff who gave it by hand / last took it back, and when (null before this was recorded). */
  granted_by_name?: string | null;
  revoked_by_name?: string | null;
  revoked_at?: string | null;
};

export type UserDetail = {
  id: string;
  first_name: string;
  second_name: string;
  email: string;
  phone: string | null;
  gender: string | null;
  grade_id: string | null;
  grade_label: string | null;
  status: string;
  roles: string[];
  direct_permissions: string[];
  created_at: string;
  signup_source: "admin" | "self";
  /** The teacher's signup fields with this member's answers, in form order. */
  extra_fields: ExtraField[];
  /** The phone answered with the code sent to it on WhatsApp. */
  phone_verified: boolean;
};

/* ── Signup form builder ── */

export type SignupFieldAdmin = FormField & {
  enabled: boolean;
  sort_order: number;
  /** How many students answered this field (its type is locked once > 0). */
  answer_count: number;
};

/** One signup field on a member profile: definition + raw answer + readable text. */
export type ExtraField = { field: FormField; value: AnswerValue | null; display: string | null };

/* ── Top students ── */

/** A photo and a name on the landing page; not an account. */
export type TopStudentAdmin = { id: string; name: string; active: boolean; photo_version: number };
/** `visible`: the switch over the whole part of the landing page. */
export type TopStudentsAdmin = { visible: boolean; students: TopStudentAdmin[] };

/* ── Team ── */

/** Someone on the teacher's team. `photo_version` null = no photo yet, so the
 *  landing page leaves them out. */
export type TeamMemberAdmin = {
  id: string;
  name: string;
  job: string | null;
  bio: string;
  active: boolean;
  photo_version: number | null;
};
