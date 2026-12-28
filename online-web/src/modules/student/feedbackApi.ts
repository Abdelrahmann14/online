import { api } from "@/lib/api";

/** A student's own note under a video (only they ever see it). */
export type VideoNote = {
  id: string;
  body: string;
  /** Moment of the video it was written at, in seconds (null = not pinned). */
  at_seconds: number | null;
  created_at: string;
  updated_at: string;
};

/** One message of the student's private thread with the staff on a video. */
export type VideoComment = {
  id: string;
  from_staff: boolean;
  author_id: string | null;
  author_name: string | null;
  /** Author's picture version (null = none); bytes at /comments/avatar/{author_id}. */
  author_avatar: number | null;
  body: string;
  at_seconds: number | null;
  created_at: string;
};

const base = (lectureId: string, itemId: string) => `/lectures/${lectureId}/items/${itemId}`;

export const listNotes = (lectureId: string, itemId: string) => api.get<VideoNote[]>(`${base(lectureId, itemId)}/notes`);
export const addNote = (lectureId: string, itemId: string, body: string, at_seconds: number | null) =>
  api.post<VideoNote>(`${base(lectureId, itemId)}/notes`, { body, at_seconds });
export const updateNote = (noteId: string, body: string) => api.patch<VideoNote>(`/notes/${noteId}`, { body });
export const deleteNote = (noteId: string) => api.del<void>(`/notes/${noteId}`);

export const myThread = (lectureId: string, itemId: string) => api.get<VideoComment[]>(`${base(lectureId, itemId)}/comments`);
export const askQuestion = (lectureId: string, itemId: string, body: string, at_seconds: number | null) =>
  api.post<VideoComment>(`${base(lectureId, itemId)}/comments`, { body, at_seconds });

/** A teacher's reply to one of this student's questions (the header bell). */
export type MyReply = {
  id: string;
  lecture_id: string;
  lecture_name: string;
  video_item_id: string;
  video_title: string;
  author_id: string | null;
  author_name: string;
  author_avatar: number | null;
  body: string;
  created_at: string;
  read: boolean;
};

export const myReplies = () => api.get<{ unread: number; items: MyReply[] }>("/comments/my-replies");
/** `until`: the newest reply shown, as the server wrote it; later ones stay unread. */
export const markRepliesRead = (until: string) =>
  api.post<void>(`/comments/my-replies/read?until=${encodeURIComponent(until)}`, {});
