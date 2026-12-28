import { api, type Page } from "@/lib/api";
import type {
  AdminQuestion,
  CourseDetail,
  CourseSummary,
  GenerateResult,
  Grade,
  Item,
  Lecture,
  Material,
  MemberLecture,
  OfferDetail,
  OfferSummary,
  Permission,
  Role,
  UserDetail,
  UserSummary,
  VoucherBatch,
  VoucherAudit,
  SignupFieldAdmin,
  GradeAdmin,
  TeamMemberAdmin,
  TopStudentAdmin,
  TopStudentsAdmin,
} from "./types";
import type { Answers, FieldType } from "@/modules/auth/dynamicFields";

/* ── Users / members ── */

export type UserFilters = {
  status?: string;
  grade_id?: string;
  role?: string;
  gender?: string;
  /** Signup day range, "YYYY-MM-DD", inclusive. */
  from?: string;
  to?: string;
};
export type UserListParams = UserFilters & { q?: string; page?: number; size?: number };

export function listUsers(p: UserListParams): Promise<Page<UserSummary>> {
  const qs = new URLSearchParams();
  if (p.q) qs.set("q", p.q);
  for (const k of ["status", "grade_id", "role", "gender", "from", "to"] as const) {
    if (p[k]) qs.set(k, p[k]!);
  }
  qs.set("page", String(p.page ?? 0));
  qs.set("size", String(p.size ?? 10));
  return api.get(`/users?${qs.toString()}`);
}

export const getUser = (id: string) => api.get<UserDetail>(`/users/${id}`);

export type UserBody = {
  first_name: string;
  second_name: string;
  email: string;
  phone?: string | null;
  gender?: string | null;
  grade_id?: string | null;
  /** Signup-form answers {field_key: value}; omitted = unchanged. */
  answers?: Answers;
};

export const createUser = (body: UserBody & { password: string; role_ids?: string[] }) =>
  api.post<UserDetail>("/users", body);
export const updateUser = (id: string, body: UserBody) => api.put<UserDetail>(`/users/${id}`, body);
export const changeUserStatus = (id: string, status: string) =>
  api.put<UserDetail>(`/users/${id}/status`, { status });
export const deleteUser = (id: string) => api.del<void>(`/users/${id}`);
export const assignUserRoles = (id: string, role_ids: string[]) =>
  api.put<UserDetail>(`/users/${id}/roles`, { role_ids });
export const assignUserPermissions = (id: string, permission_ids: string[]) =>
  api.put<UserDetail>(`/users/${id}/permissions`, { permission_ids });
export const setUserPassword = (id: string, password: string) =>
  api.put<void>(`/users/${id}/password`, { password });

/* ── Roles & permissions ── */

export const listRoles = () => api.get<Role[]>("/roles");
export const createRole = (name: string) => api.post<Role>("/roles", { name });
export const renameRole = (id: string, name: string) => api.put<Role>(`/roles/${id}`, { name });
export const setRolePermissions = (id: string, permission_ids: string[]) =>
  api.put<Role>(`/roles/${id}/permissions`, { permission_ids });
export const deleteRole = (id: string) => api.del<void>(`/roles/${id}`);

export const listPermissions = () => api.get<Permission[]>("/permissions");

/* ── Grades ── */

export const listGrades = (activeOnly = false) =>
  api.get<Grade[]>(`/grades${activeOnly ? "?active_only=true" : ""}`);

/* ── Offers ── */

export type OfferBody = {
  name: string;
  brief?: string | null;
  grade_id: string;
  price: number;
  discount?: number | null;
  slug?: string;
  status?: string;
  lecture_ids: string[];
};

export function listOffers(p: { q?: string; grade_id?: string; status?: string; page?: number; size?: number }): Promise<Page<OfferSummary>> {
  const qs = new URLSearchParams();
  if (p.q) qs.set("q", p.q);
  if (p.grade_id) qs.set("grade_id", p.grade_id);
  if (p.status) qs.set("status", p.status);
  qs.set("page", String(p.page ?? 0));
  qs.set("size", String(p.size ?? 10));
  return api.get(`/offers?${qs.toString()}`);
}
export const getOffer = (id: string) => api.get<OfferDetail>(`/offers/${id}`);
export const createOffer = (body: OfferBody) => api.post<OfferDetail>("/offers", body);
export const updateOffer = (id: string, body: OfferBody) => api.put<OfferDetail>(`/offers/${id}`, body);
export const deleteOffer = (id: string) => api.del<void>(`/offers/${id}`);
export const uploadOfferImage = (id: string, file: Blob) =>
  api.upload<{ image_version: number }>(`/offers/${id}/image`, file);
export const deleteOfferImage = (id: string) => api.del<void>(`/offers/${id}/image`);

/* ── Vouchers ── */

export type GenerateBody = { target_type: "grade" | "offer"; offer_id?: string; grade_id?: string; amount: number };
export const generateVouchers = (body: GenerateBody) => api.post<GenerateResult>("/vouchers/generate", body);
export const listBatches = (page = 0, size = 20) =>
  api.get<Page<VoucherBatch>>(`/vouchers/batches?page=${page}&size=${size}`);
export const listBatchCodes = (batchId: string) => api.get<VoucherAudit[]>(`/vouchers/batches/${batchId}/codes`);

export type VoucherAuditParams = {
  q?: string;
  status?: string;
  grade_id?: string;
  created_by?: string;
  offer_id?: string;
  batch_id?: string;
  /** Creation day range, inclusive, YYYY-MM-DD (Egypt time). */
  from?: string;
  to?: string;
  page?: number;
  size?: number;
};
/** Everyone who generated codes ("system:birthday" = birthday gifts). */
export type CodeCreator = { id: string; name: string; codes: number };
export const listCodeCreators = () => api.get<CodeCreator[]>("/vouchers/codes/creators");

export function listVoucherAudit(p: VoucherAuditParams): Promise<Page<VoucherAudit>> {
  const qs = new URLSearchParams();
  if (p.q) qs.set("q", p.q);
  if (p.status) qs.set("status", p.status);
  if (p.grade_id) qs.set("grade_id", p.grade_id);
  if (p.created_by) qs.set("created_by", p.created_by);
  if (p.offer_id) qs.set("offer_id", p.offer_id);
  if (p.batch_id) qs.set("batch_id", p.batch_id);
  if (p.from) qs.set("from", p.from);
  if (p.to) qs.set("to", p.to);
  qs.set("page", String(p.page ?? 0));
  qs.set("size", String(p.size ?? 20));
  return api.get(`/vouchers/codes?${qs.toString()}`);
}

/** Stops one unused code (refused at redeem from then on). Needs void:vouchers. */
export const voidVoucher = (id: string) => api.post<VoucherAudit>(`/vouchers/${id}/void`);

/** «إيقاف الكل»: stops every UNUSED code matching these filters (all pages, server-side).
 *  `expected` = the count the confirm showed; the server refuses if it changed. */
export type VoidFilter = Omit<VoucherAuditParams, "status" | "page" | "size"> & { expected: number };
export const voidVouchersMatching = (f: VoidFilter) => api.post<{ voided: number }>("/vouchers/void", f);

/* ── Enrollments ── */

export const memberLectures = (userId: string) => api.get<MemberLecture[]>(`/users/${userId}/lectures`);
export const enrollManual = (user_id: string, lecture_id: string) =>
  api.post<void>("/enrollments", { user_id, lecture_id });
export const revokeEnrollment = (id: string) => api.put<void>(`/enrollments/${id}/revoke`);

/* ── Courses ── */

export type CourseListParams = { q?: string; grade_id?: string; status?: string; type?: string; page?: number; size?: number };

export function listCourses(p: CourseListParams): Promise<Page<CourseSummary>> {
  const qs = new URLSearchParams();
  if (p.q) qs.set("q", p.q);
  if (p.grade_id) qs.set("grade_id", p.grade_id);
  if (p.status) qs.set("status", p.status);
  if (p.type) qs.set("type", p.type);
  qs.set("page", String(p.page ?? 0));
  qs.set("size", String(p.size ?? 10));
  return api.get(`/courses?${qs.toString()}`);
}

export type CourseBody = { name: string; grade_id: string; description: string; status?: string; type?: string };
export const getCourse = (id: string) => api.get<CourseDetail>(`/courses/${id}`);
export const createCourse = (body: CourseBody) => api.post<CourseDetail>("/courses", body);
export const updateCourse = (id: string, body: CourseBody) => api.put<CourseDetail>(`/courses/${id}`, body);
export const setCourseStatus = (id: string, status: "active" | "inactive") =>
  api.put<CourseDetail>(`/courses/${id}/status`, { status });
export const deleteCourse = (id: string) => api.del<void>(`/courses/${id}`);
export const uploadCourseImage = (id: string, file: Blob) =>
  api.upload<{ image_version: number }>(`/courses/${id}/image`, file);
export const deleteCourseImage = (id: string) => api.del<void>(`/courses/${id}/image`);

/* ── Lectures ── */

export const listLectures = (courseId: string) => api.get<Lecture[]>(`/courses/${courseId}/lectures`);
export const getLecture = (id: string) => api.get<Lecture>(`/lectures/${id}`);
export type LectureBody = { name: string; description: string; price: number; status?: string };
export const createLecture = (courseId: string, body: LectureBody) =>
  api.post<Lecture>(`/courses/${courseId}/lectures`, body);
export const updateLecture = (id: string, body: LectureBody) => api.put<Lecture>(`/lectures/${id}`, body);
export const setLectureStatus = (id: string, status: "active" | "inactive") =>
  api.put<Lecture>(`/lectures/${id}/status`, { status });
export const deleteLecture = (id: string) => api.del<void>(`/lectures/${id}`);

/* ── Lecture items ── */

export const listItems = (lectureId: string) => api.get<Item[]>(`/lectures/${lectureId}/items`);
export const createItem = (lectureId: string, body: unknown) => api.post<Item>(`/lectures/${lectureId}/items`, body);
export const updateItem = (id: string, body: unknown) => api.put<Item>(`/items/${id}`, body);
export const deleteItem = (id: string) => api.del<void>(`/items/${id}`);
/** Publish / unpublish (an exam needs at least one question to be published). */
export const setItemPublished = (id: string, published: boolean) =>
  api.put<Item>(`/items/${id}/publish`, { published });
export const reorderItems = (lectureId: string, ordered_ids: string[]) =>
  api.put<Item[]>(`/lectures/${lectureId}/items/reorder`, { ordered_ids });

/* ── Materials ── */

export const listMaterials = (lectureId: string) => api.get<Material[]>(`/lectures/${lectureId}/materials`);
export const deleteMaterial = (id: string) => api.del<void>(`/materials/${id}`);

/* ── Exam question builder ── */

/** A choice's `id` (when editing) keeps that choice in place, so answers students already saved on it stay linked; no id = new choice. */
export type QuestionBody = {
  text: string;
  points: number;
  choices: { id?: string; text: string; is_correct: boolean }[];
  /** The version an edit started from: 409 if the question changed since. */
  version?: number;
};

export const listQuestions = (examItemId: string) => api.get<AdminQuestion[]>(`/exams/${examItemId}/questions`);
export const createQuestion = (examItemId: string, body: QuestionBody) =>
  api.post<AdminQuestion>(`/exams/${examItemId}/questions`, body);
export const updateQuestion = (id: string, body: QuestionBody) => api.put<AdminQuestion>(`/questions/${id}`, body);
export const deleteQuestion = (id: string) => api.del<void>(`/questions/${id}`);
/** Multipart field "file"; the server re-encodes it. `version`: as in QuestionBody. */
export const uploadQuestionImage = (id: string, file: Blob, version?: number) =>
  api.upload<AdminQuestion>(`/questions/${id}/image${version != null ? `?version=${version}` : ""}`, file);
export const deleteQuestionImage = (id: string) => api.del<AdminQuestion>(`/questions/${id}/image`);

/** Multipart through the shared client: base URL, 401 handling and Arabic errors. */
export function uploadMaterial(lectureId: string, file: File, title: string, description: string): Promise<Material> {
  const fd = new FormData();
  fd.append("file", file);
  if (title) fd.append("title", title);
  if (description) fd.append("description", description);
  return api.post<Material>(`/lectures/${lectureId}/materials`, fd);
}

/* ── Signup form builder ── */

export type SignupFieldBody = {
  label: string;
  type: FieldType;
  placeholder: string | null;
  help_text: string | null;
  options: string[] | null;
  min_value: number | null;
  max_value: number | null;
  required: boolean;
  enabled: boolean;
};

export const listSignupFields = () => api.get<SignupFieldAdmin[]>("/signup-fields");
export const createSignupField = (body: SignupFieldBody) => api.post<SignupFieldAdmin>("/signup-fields", body);
export const updateSignupField = (id: string, body: SignupFieldBody) =>
  api.put<SignupFieldAdmin>(`/signup-fields/${id}`, body);
/** Refused (409) once any student answered the field: disable it instead. */
export const deleteSignupField = (id: string) => api.del<void>(`/signup-fields/${id}`);
/** Hide / show the field on the signup form; answers are always kept. */
export const setSignupFieldEnabled = (id: string, enabled: boolean) =>
  api.put<SignupFieldAdmin>(`/signup-fields/${id}/enabled`, { enabled });
export const reorderSignupFields = (ids: string[]) => api.put<SignupFieldAdmin[]>("/signup-fields/order", { ids });

/* ── Grades (super admin) ── */

export type GradeBody = { label_ar: string; stage: string | null; active: boolean };

export const listGradesAdmin = () => api.get<GradeAdmin[]>("/grades/manage");
export const createGrade = (body: GradeBody) => api.post<Grade>("/grades", body);
export const updateGrade = (id: string, body: GradeBody) => api.put<Grade>(`/grades/${id}`, body);
export const deleteGrade = (id: string) => api.del<void>(`/grades/${id}`);
export const reorderGrades = (ids: string[]) => api.put<GradeAdmin[]>("/grades/order", { ids });

/* ── Top students (landing page) ── */

export const listTopStudents = () => api.get<TopStudentsAdmin>("/top-students");
export const showTopStudents = (visible: boolean) => api.put<TopStudentsAdmin>("/top-students/visible", { visible });
export const createTopStudent = (name: string, photo: Blob) =>
  api.upload<TopStudentAdmin>("/top-students", photo, "POST", { name });
/** What is left out stays as it is. */
export const updateTopStudent = (id: string, change: { name?: string; active?: boolean }) =>
  api.put<TopStudentAdmin>(`/top-students/${id}`, change);
export const uploadTopStudentPhoto = (id: string, photo: Blob) => api.upload<TopStudentAdmin>(`/top-students/${id}/photo`, photo);
export const deleteTopStudent = (id: string) => api.del<void>(`/top-students/${id}`);

/* ── Team (landing page) ── */

export type TeamBody = { name: string; job: string | null; bio: string; active: boolean };
/** `seen`: the person as the form was opened on; a colleague's newer edit answers 409. */
export type TeamEdit = TeamBody & { seen: TeamBody };

export const listTeam = () => api.get<TeamMemberAdmin[]>("/team");
export const createTeamMember = (body: TeamBody) => api.post<TeamMemberAdmin>("/team", body);
export const updateTeamMember = (id: string, body: TeamEdit) => api.put<TeamMemberAdmin>(`/team/${id}`, body);
export const setTeamMemberActive = (id: string, active: boolean) => api.put<TeamMemberAdmin>(`/team/${id}/active`, { active });
export const deleteTeamMember = (id: string) => api.del<void>(`/team/${id}`);
/** `was`: the order on the screen before the move. */
export const reorderTeam = (order: { ids: string[]; was: string[] }) => api.put<TeamMemberAdmin[]>("/team/order", order);
export const uploadTeamPhoto = (id: string, file: Blob) => api.upload<{ photo_version: number }>(`/team/${id}/photo`, file);
