import { api, API_BASE_URL, ApiError, publicPicture } from "@/lib/api";

/** The server's own "no": closed to this person, or gone. What was on screen
 *  goes too, unlike when a refresh merely failed on a weak line. */
export const refused = (e: unknown) => e instanceof ApiError && (e.status === 403 || e.status === 404);

/** Course card. Counts, time and price cover the course's active lectures.
 *  Prices from the catalog are what the student pays: 0 in a center course. */
export type CatalogCourse = {
  id: string;
  name: string;
  grade_label: string | null;
  lecture_count: number;
  description: string | null;
  image_version: number | null;
  total_seconds: number;
  total_price: number;
  type: "online" | "center";
  /** How many of lecture_count are open to the student. */
  owned_count: number;
};
export type CatalogLecture = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  item_count: number;
  /** Published items by type. */
  video_count: number;
  exam_count: number;
  total_seconds: number;
  /** The student already owns this lecture. */
  enrolled: boolean;
};
export type CatalogCourseDetail = {
  id: string;
  name: string;
  grade_label: string | null;
  description: string | null;
  image_version: number | null;
  total_seconds: number;
  total_price: number;
  lectures: CatalogLecture[];
  /** Older servers omit it (treated as online). */
  type?: "online" | "center";
};
/** A lecture item with the student's own progress. Limits are null when
 *  unlimited; fields of the other item type are null. */
export type CatalogItem = {
  id: string;
  type: "video" | "exam";
  title: string;
  duration_seconds: number | null;
  max_views: number | null;
  views_used: number | null;
  duration_minutes: number | null;
  max_attempts: number | null;
  attempts_used: number | null;
  /** Video finished, or exam passed. */
  completed: boolean;
  /** Waits behind an exam the student hasn't taken yet. */
  blocked: boolean;
};
export type CatalogMaterial = { id: string; title: string; file_type: string | null };
export type CatalogLectureContent = {
  id: string;
  name: string;
  items: CatalogItem[];
  materials: CatalogMaterial[];
  course_id: string | null;
  course_name: string | null;
};

/** A lecture that is not open to the student: why, and what opens it. */
export type LectureDoor = {
  id: string;
  name: string;
  course_id: string;
  course_name: string;
  /** Opens without a code. */
  free: boolean;
  /** It can be opened or bought now. */
  available: boolean;
  /** The student had it: it left their offer, or staff took it back. */
  closed_by: "offer" | "staff" | null;
};

/** The signed-in student's own grade courses. */
export const myCourses = () => api.get<CatalogCourse[]>("/catalog/my-courses");
/** Public cover URL; null when the course has no image. */
export const courseImageUrl = (id: string, version: number | null) =>
  version == null ? null : publicPicture(`/public/courses/${id}/image`, version);
export const catalogCourse = (id: string) => api.get<CatalogCourseDetail>(`/catalog/courses/${id}`);
export const catalogLecture = (id: string) => api.get<CatalogLectureContent>(`/catalog/lectures/${id}`);
export const lectureDoor = (id: string) => api.get<LectureDoor>(`/catalog/lectures/${id}/door`);

/** A lecture the student owns (active enrollment). */
export type MyLecture = {
  id: string;
  name: string;
  course_id: string | null;
  course_name: string;
  grade_label: string | null;
  video_count: number;
  exam_count: number;
  source: "voucher" | "offer" | "manual" | string;
  enrolled_at: string;
  /** Older servers omit it (treated as online). */
  course_type?: "online" | "center";
};
export const myLectures = () => api.get<MyLecture[]>("/catalog/my-lectures");

/** One «جديد» notice in the header bell: a course, lecture or offer that
 *  reached the student's grade, or content added to a lecture later. */
export type Notice = {
  kind: "lecture" | "course" | "offer" | "item";
  /** The lecture / course / offer / item itself. */
  id: string;
  title: string;
  /** kind=item only. */
  item_type: "video" | "exam" | "file" | null;
  lecture_id: string | null;
  lecture_name: string | null;
  course_id: string | null;
  course_name: string | null;
  course_type: "online" | "center" | null;
  /** lecture: its price; offer: what the student pays. */
  price: number | null;
  /** When it reached students. */
  at: string;
  /** The student already owns the lecture. */
  enrolled: boolean;
  read: boolean;
};
/** One lecture inside an offer, and whether the student already has it. */
export type CatalogOfferLecture = { id: string; name: string; price: number; course_id: string; course_name: string; owned: boolean };
/** An active offer of the student's grade; lectures_value = their prices added up one by one. */
export type CatalogOffer = {
  id: string;
  name: string;
  brief: string | null;
  grade_label?: string | null;
  /** Cover picture version; null = no picture. */
  image_version?: number | null;
  price: number;
  /** EGP off the price; null when the offer has no discount. */
  discount: number | null;
  /** What the student pays: price minus discount (older servers omit it). */
  final_price?: number;
  lectures_value: number;
  lecture_count: number;
  owned_count: number;
  lectures: CatalogOfferLecture[];
};
export const myOffers = () => api.get<CatalogOffer[]>("/catalog/offers");
/** Public cover URL of an offer; null when it has no picture. */
export const offerImageUrl = (id: string, version: number | null | undefined) =>
  version == null ? null : `${API_BASE_URL}/public/offers/${id}/image?v=${version}`;

export const newLectures = () => api.get<{ unread: number; items: Notice[] }>("/catalog/new-lectures");
/** `until`: the newest notice shown, as the server wrote it; later ones stay unread. */
export const markNewLecturesRead = (until: string) =>
  api.post<void>(`/catalog/new-lectures/read?until=${encodeURIComponent(until)}`, {});
