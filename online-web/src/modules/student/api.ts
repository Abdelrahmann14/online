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
export const updateProfile = (body: ProfileBody) => api.put<UserDetail>("/profile", body);
/** Profile picture: set or removed from the profile page only. */
export const uploadAvatar = (file: Blob) => api.upload<{ avatar_version: number }>("/profile/avatar", file);
export const removeAvatar = () => api.del<void>("/profile/avatar");
export const changePassword = (current_password: string, new_password: string) =>
  api.put<void>("/profile/password", { current_password, new_password });
