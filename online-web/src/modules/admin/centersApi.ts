import { api } from "@/lib/api";

/** A place the teacher teaches in, on the landing page. */
export type CenterFields = { name: string; address: string; map_url: string; active: boolean };
/** `photo_version` null = no photo. `times`: how many times the schedule has there. */
export type CenterAdmin = CenterFields & { id: string; photo_version: number | null; times: number };
/** `seen`: the center as the form was opened on, so a colleague's newer edit is not undone unseen. */
export type CenterBody = CenterFields & { seen?: CenterFields };

export const listCenters = () => api.get<CenterAdmin[]>("/centers");
export const createCenter = (body: CenterBody) => api.post<CenterAdmin>("/centers", body);
export const updateCenter = (id: string, body: CenterBody) => api.put<CenterAdmin>(`/centers/${id}`, body);
export const setCenterActive = (id: string, active: boolean) => api.put<CenterAdmin>(`/centers/${id}/active`, { active });
export const deleteCenter = (id: string) => api.del<void>(`/centers/${id}`);
/** `was`: the order the caller was looking at (refused if it changed meanwhile). */
export const reorderCenters = (order: { ids: string[]; was: string[] }) => api.put<CenterAdmin[]>("/centers/order", order);
export const uploadCenterPhoto = (id: string, file: Blob) => api.upload<CenterAdmin>(`/centers/${id}/photo`, file);
export const deleteCenterPhoto = (id: string) => api.del<CenterAdmin>(`/centers/${id}/photo`);

/** One group's weekly time in a center (days and minutes: lib/schedule). */
export type TimeFields = {
  center_id: string;
  grade_id: string;
  days: number[];
  start: number;
  end: number;
  note: string | null;
};
export type TimeAdmin = TimeFields & { id: string; center: string; grade: string };
export type TimeBody = TimeFields & { seen?: TimeFields };

export const listTimes = () => api.get<TimeAdmin[]>("/schedule");
export const addTime = (body: TimeBody) => api.post<void>("/schedule", body);
export const updateTime = (id: string, body: TimeBody) => api.put<void>(`/schedule/${id}`, body);
export const deleteTime = (id: string) => api.del<void>(`/schedule/${id}`);
