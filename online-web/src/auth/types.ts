import type { Answers, FormField } from "@/modules/auth/dynamicFields";

// Mirrors the backend AuthUser (Jackson serializes snake_case).
export type AuthUser = {
  id: string;
  first_name: string;
  second_name: string;
  email: string;
  roles: string[];
  permissions: string[];
  /** Profile-picture version (epoch ms); null = no picture. */
  avatar_version: number | null;
};

export type LoginResponse = {
  token: string;
  user: AuthUser;
};

/** Core account fields (always required) + the teacher's configured fields. */
export type SignupBody = {
  first_name: string;
  second_name: string;
  email: string;
  password: string;
  phone: string;
  grade_id: string;
  gender: "male" | "female";
  /** {field_key: value} for the fields the teacher added to the form. */
  answers: Answers;
  /** Honeypot, always empty for people. */
  website: string;
};

export type SignupGrade = { id: string; label: string; stage: string | null };
export type SignupOptions = { enabled: boolean; grades: SignupGrade[]; fields: FormField[] };
