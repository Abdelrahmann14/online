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
export type SignupOptions = {
  enabled: boolean;
  grades: SignupGrade[];
  fields: FormField[];
  /** Numbers must be on WhatsApp, and a code sent to the student's own follows the form. */
  verify_whatsapp: boolean;
};

/** A six-digit code on its way to `phone`. `seconds` = how long it still works. */
export type CodeSent = { id: string; phone: string; seconds: number; sends_left: number };

/** "code" = type the code just sent, "review" = the account waits for staff, "done" = signed in. */
export type SignupResult =
  | { step: "code"; code: CodeSent; session: null }
  | { step: "review"; code: null; session: null; request_id: string }
  | { step: "done"; code: null; session: LoginResponse };
