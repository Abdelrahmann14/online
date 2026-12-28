import { api } from "@/lib/api";
import type { Page } from "@/lib/api";
import type { VideoComment } from "@/modules/student/feedbackApi";

export type { VideoComment };

/** One student's private thread on one video, as the staff inbox lists it. */
export type CommentThread = {
  student_id: string;
  student_name: string;
  student_phone: string | null;
  video_item_id: string;
  video_title: string;
  lecture_id: string;
  lecture_name: string;
  course_name: string;
  last_body: string;
  last_from_staff: boolean;
  last_at: string;
  /** Student messages no staff member opened yet. */
  unread: number;
  total: number;
};

export const unreadComments = () => api.get<{ count: number }>("/comments/unread-count");
/** One page of threads (unread first, then newest); q searches student / phone / video / lecture / course. */
export function commentThreads(p: { filter: "waiting" | "all"; q?: string; page?: number; size?: number }) {
  const qs = new URLSearchParams({ filter: p.filter, page: String(p.page ?? 0), size: String(p.size ?? 30) });
  if (p.q) qs.set("q", p.q);
  return api.get<Page<CommentThread>>(`/comments/threads?${qs.toString()}`);
}
/** One thread's line in the inbox, wherever it stands in it. */
export const commentThreadSummary = (studentId: string, itemId: string) =>
  api.get<CommentThread>(`/comments/threads/${studentId}/${itemId}/summary`);
export const commentThread = (studentId: string, itemId: string) =>
  api.get<VideoComment[]>(`/comments/threads/${studentId}/${itemId}`);
export const replyComment = (studentId: string, itemId: string, body: string) =>
  api.post<VideoComment>(`/comments/threads/${studentId}/${itemId}`, { body });
