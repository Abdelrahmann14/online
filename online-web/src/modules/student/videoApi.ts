import { api } from "@/lib/api";

export type PlayGrant = {
  provider: string;
  video_id: string;
  views_used: number;
  max_views: number | null;
  /** "Name · phone" drawn over the player (older servers omit it). */
  watermark?: string;
};

export type StudentStats = {
  completed_videos: number;
  completed_exams: number;
  average_score: number | null;
  enrolled_lectures: number;
};

export const playGrant = (lectureId: string, itemId: string) =>
  api.post<PlayGrant>(`/lectures/${lectureId}/items/${itemId}/video/play-grant`);

export const completeVideo = (lectureId: string, itemId: string) =>
  api.post<void>(`/lectures/${lectureId}/items/${itemId}/video/complete`);

export const getStats = () => api.get<StudentStats>("/stats");
