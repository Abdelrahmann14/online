import type { CodeSent, LoginResponse } from "@/auth/types";
import { api } from "@/lib/api";
import type { UserDetail } from "@/modules/admin/types";
import type { Answers } from "@/modules/auth/dynamicFields";

export type ProfileBody = {
  first_name: string;
  second_name: string;
  phone?: string | null;
  gender?: string | null;
  grade_id?: string | null;
  /** Signup-form answers {field_key: value}; omitted = unchanged. */
  answers?: Answers;
};

export const getProfile = () => api.get<UserDetail>("/profile");
/** Staff editing their own account; a student has the calls below instead. */
export const updateProfile = (body: ProfileBody) => api.put<UserDetail>("/profile", body);
/** A student's grade and school. */
export const updateStudentProfile = (body: { grade_id: string; school?: string }) =>
  api.put<UserDetail>("/profile/student", body);
/** `code` null = changed at once; otherwise the code sent to the new number is needed. */
export const changePhone = (phone: string, current_password: string) =>
  api.post<{ code: CodeSent | null }>("/profile/phone", { phone, current_password });
export const confirmPhone = (id: string, code: string) => api.post<void>(`/profile/phone/${id}`, { code });
export const resendPhoneCode = (id: string) => api.post<CodeSent>(`/profile/phone/${id}/resend`);
/** Profile picture: set or removed from the profile page only. */
export const uploadAvatar = (file: Blob) => api.upload<{ avatar_version: number }>("/profile/avatar", file);
export const removeAvatar = () => api.del<void>("/profile/avatar");
/** Ends every session, this one too: the answer is the session to go on with. */
export const changePassword = (current_password: string, new_password: string) =>
  api.put<LoginResponse>("/profile/password", { current_password, new_password });
