import { useEffect, useMemo, useRef, useState } from "react";
import { permissionOptions } from "@/lib/permissions";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Loader,
  Modal,
  MultiSelect,
  Select,
  StatusBadge,
  Pagination,
  Table,
  TableBar,
  TabPanel,
  Tabs,
  type Column,
  type Option,
} from "@/components/ui";
import { BookOpen, Plus } from "@/components/icons";
import { formatDate, roleLabel } from "@/lib/format";
import type { MemberLecture } from "./types";
import { useClientPaging } from "@/lib/hooks";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { SignupOptions } from "@/auth/types";
import { AnswersGrid, answersFrom, answersPayload, fieldsFrom, type Answers, type FormField } from "@/modules/auth/dynamicFields";
import { useAuth } from "@/auth/AuthContext";
import {
  assignUserPermissions,
  assignUserRoles,
  changeUserStatus,
  createUser,
  enrollManual,
  getUser,
  listCourses,
  listGrades,
  listLectures,
  listPermissions,
  listRoles,
  memberLectures,
  revokeEnrollment,
  setUserPassword,
  updateUser,
  type UserBody,
} from "./api";

const EMPTY: UserBody & { password: string } = {
  first_name: "",
  second_name: "",
  email: "",
  password: "",
  phone: "",
  gender: "",
  grade_id: "",
};

export function MemberModal({ userId, open, onClose }: { userId: string | null; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const { hasPermission, refreshMe } = useAuth();
  const isCreate = userId == null;
  // What this staff member may do here (the server enforces the same).
  const canSaveInfo = hasPermission(isCreate ? "create:users" : "update:users");
  const canSetPassword = hasPermission("update:users");
  const canRoles = hasPermission("associate:users:roles") && hasPermission("read:roles");
  const canPerms = hasPermission("associate:users:permissions") && hasPermission("read:permissions");
  const canToggle = hasPermission("activate:users");
  const [tab, setTab] = useState("info");
  const [form, setForm] = useState(EMPTY);
  const [roles, setRoles] = useState<string[]>([]);
  const [perms, setPerms] = useState<string[]>([]);
  const [newPassword, setNewPassword] = useState("");
  const [answers, setAnswers] = useState<Answers>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});

  // Read again on every open: the form is saved whole, so one filled from an old
  // copy would undo what the student or a colleague changed since.
  const detail = useQuery({
    queryKey: ["user", userId],
    queryFn: () => getUser(userId!),
    enabled: open && !isCreate,
    staleTime: 0,
  });
  const rolesQ = useQuery({ queryKey: ["roles"], queryFn: listRoles, enabled: open && canRoles });
  const permsQ = useQuery({ queryKey: ["permissions"], queryFn: listPermissions, enabled: open && canPerms });
  const gradesQ = useQuery({ queryKey: ["grades"], queryFn: () => listGrades(false), enabled: open });
  // New members: the fields currently on the signup form. Existing members:
  // their profile's fields (shown ones + hidden ones that hold an answer).
  const formOptionsQ = useQuery({
    queryKey: ["signup-options"],
    queryFn: () => api.get<SignupOptions>("/auth/signup/options"),
    enabled: open && isCreate,
  });
  const formFields: FormField[] = useMemo(
    () => (isCreate ? (formOptionsQ.data?.fields ?? []) : fieldsFrom(detail.data?.extra_fields ?? [])),
    [isCreate, formOptionsQ.data, detail.data],
  );

  useEffect(() => {
    if (!open) return;
    setTab("info");
    setNewPassword("");
    setFieldErrors({});
    if (isCreate) {
      setAnswers({});
      setForm(EMPTY);
      setRoles([]);
      setPerms([]);
    }
  }, [open, isCreate]);

  // Each part of the form is seeded once per open (and per member): re-seeded
  // on every open, so edits discarded by closing the modal don't come back,
  // but never by a refetch (e.g. after saving the roles), which would wipe
  // edits not saved yet.
  const seeded = useRef({ info: "", roles: "", perms: "" });
  useEffect(() => {
    if (open) return;
    seeded.current = { info: "", roles: "", perms: "" };
    setFilled("");
  }, [open]);
  const [filled, setFilled] = useState("");
  const seedKey = open && userId ? userId : "";

  useEffect(() => {
    if (seedKey && detail.data && !detail.isFetching && seeded.current.info !== seedKey) {
      seeded.current.info = seedKey;
      setFilled(seedKey);
      const d = detail.data;
      setForm({
        first_name: d.first_name,
        second_name: d.second_name,
        email: d.email,
        password: "",
        phone: d.phone ?? "",
        gender: d.gender ?? "",
        grade_id: d.grade_id ?? "",
      });
      setAnswers(answersFrom(d.extra_fields));
    }
  }, [seedKey, detail.data, detail.isFetching]);

  const roleOptions: Option[] = useMemo(
    () => (rolesQ.data ?? []).map((r) => ({ value: r.id, label: roleLabel(r.name) })),
    [rolesQ.data],
  );
  const permOptions: Option[] = useMemo(
    () => permissionOptions(permsQ.data ?? []),
    [permsQ.data],
  );
  const gradeOptions: Option[] = useMemo(
    () => (gradesQ.data ?? []).map((g) => ({ value: g.id, label: g.label_ar })),
    [gradesQ.data],
  );

  // Map current role names / perm codes to ids for the selectors when editing.
  useEffect(() => {
    if (seedKey && detail.data && !detail.isFetching && rolesQ.data && seeded.current.roles !== seedKey) {
      seeded.current.roles = seedKey;
      setRoles(rolesQ.data.filter((r) => detail.data!.roles.includes(r.name)).map((r) => r.id));
    }
  }, [seedKey, detail.data, detail.isFetching, rolesQ.data]);
  useEffect(() => {
    if (seedKey && detail.data && !detail.isFetching && permsQ.data && seeded.current.perms !== seedKey) {
      seeded.current.perms = seedKey;
      setPerms(permsQ.data.filter((p) => detail.data!.direct_permissions.includes(p.code)).map((p) => p.id));
    }
  }, [seedKey, detail.data, detail.isFetching, permsQ.data]);

  function set<K extends keyof typeof form>(k: K, v: (typeof form)[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  function invalidate() {
    qc.invalidateQueries({ queryKey: ["users"] });
    if (userId) qc.invalidateQueries({ queryKey: ["user", userId] });
  }

  const saveInfo = useMutation({
    mutationFn: async () => {
      const body: UserBody = {
        first_name: form.first_name,
        second_name: form.second_name,
        email: form.email,
        phone: form.phone || null,
        gender: form.gender || null,
        grade_id: form.grade_id || null,
        answers: answersPayload(formFields, answers),
      };
      if (isCreate) return createUser({ ...body, password: form.password, role_ids: canRoles ? roles : [] });
      return updateUser(userId!, body);
    },
    onSuccess: () => {
      toast.success(isCreate ? "تم إنشاء الطالب" : "تم حفظ التعديلات");
      invalidate();
      onClose();
    },
    onError: (e) => {
      if (e instanceof ApiError) setFieldErrors(e.errors);
      toast.error(errorMessage(e, isCreate ? "تعذّر إنشاء الطالب" : "تعذّر حفظ البيانات"));
    },
  });

  const saveRoles = useMutation({
    mutationFn: () => assignUserRoles(userId!, roles),
    onSuccess: () => {
      toast.success("تم تحديث الأدوار");
      invalidate();
      void refreshMe();
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر تحديث الأدوار")),
  });

  const savePerms = useMutation({
    mutationFn: () => assignUserPermissions(userId!, perms),
    onSuccess: () => {
      toast.success("تم تحديث الصلاحيات");
      invalidate();
      void refreshMe();
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر تحديث الصلاحيات")),
  });

  const toggleStatus = useMutation({
    mutationFn: () => changeUserStatus(userId!, detail.data!.status === "active" ? "inactive" : "active"),
    onSuccess: () => {
      toast.success("تم تحديث الحالة");
      invalidate();
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر تغيير حالة الحساب")),
  });

  const savePassword = useMutation({
    mutationFn: () => setUserPassword(userId!, newPassword),
    onSuccess: () => {
      toast.success("تم تغيير كلمة المرور");
      setNewPassword("");
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر تغيير كلمة المرور")),
  });

  const tabs = isCreate
    ? [{ id: "info", label: "البيانات" }]
    : [
        { id: "info", label: "البيانات" },
        ...(canToggle || canRoles || canPerms ? [{ id: "access", label: "الأدوار والصلاحيات" }] : []),
        // Their lectures come from the enrollments API.
        ...(hasPermission("read:enrollments") ? [{ id: "lectures", label: "المحاضرات" }] : []),
        ...(canSetPassword ? [{ id: "password", label: "كلمة المرور" }] : []),
      ];

  const detailFailed = !isCreate && detail.isError && filled !== userId;
  const loadingDetail = !isCreate && !detailFailed && filled !== userId;
  const ready = !loadingDetail && !detailFailed;

  const title = isCreate
    ? "إضافة طالب"
    : detail.data
      ? `${detail.data.first_name} ${detail.data.second_name}`
      : "بيانات الطالب";

  const closeBtn = (
    <Button variant="ghost" onClick={onClose}>
      {tab === "info" ? "إلغاء" : "إغلاق"}
    </Button>
  );

  let footer: React.ReactNode = closeBtn;
  if (ready && tab === "info" && canSaveInfo) {
    footer = (
      <>
        <Button loading={saveInfo.isPending} onClick={() => saveInfo.mutate()}>
          {isCreate ? "إنشاء" : "حفظ"}
        </Button>
        {closeBtn}
      </>
    );
  } else if (ready && tab === "access" && detail.data) {
    // Saving before the lists loaded would wipe the member's roles/permissions.
    footer = (
      <>
        {canRoles && (
          <Button loading={saveRoles.isPending} disabled={!rolesQ.isSuccess} onClick={() => saveRoles.mutate()}>
            حفظ الأدوار
          </Button>
        )}
        {canPerms && (
          <Button
            variant={canRoles ? "outline" : "primary"}
            loading={savePerms.isPending}
            disabled={!permsQ.isSuccess}
            onClick={() => savePerms.mutate()}
          >
            حفظ الصلاحيات
          </Button>
        )}
        {closeBtn}
      </>
    );
  } else if (ready && tab === "password" && canSetPassword) {
    footer = (
      <>
        <Button
          loading={savePassword.isPending}
          disabled={newPassword.length < 6}
          onClick={() => savePassword.mutate()}
        >
          تعيين كلمة المرور
        </Button>
        {closeBtn}
      </>
    );
  }

  return (
    <Modal open={open} onClose={onClose} wide title={title} footer={footer}>
      {loadingDetail ? (
        <Loader />
      ) : detailFailed ? (
        <ErrorState message="تعذّر تحميل بيانات الطالب" error={detail.error} onRetry={() => detail.refetch()} />
      ) : (
        <div className="flex flex-col gap-20">
          <Tabs tabs={tabs} active={tab} onChange={setTab} />
          <TabPanel tabs={tabs} active={tab} className="flex flex-col gap-20">

          {tab === "info" && detail.data && (
            <p className="text-caption text-mid-gray">
              {detail.data.signup_source === "self" ? "سجّل بنفسه من صفحة إنشاء الحساب" : "أضافه فريق المنصة"} ·{" "}
              {formatDate(detail.data.created_at)}
            </p>
          )}
          {tab === "info" && (
            <div className="grid grid-cols-1 gap-16 sm:grid-cols-2">
              <Field label="الاسم الأول" value={form.first_name} onChange={(e) => set("first_name", e.target.value)} />
              <Field label="الاسم الثاني" value={form.second_name} onChange={(e) => set("second_name", e.target.value)} />
              <Field label="البريد الإلكتروني" type="email" dir="ltr" value={form.email} onChange={(e) => set("email", e.target.value)} />
              {isCreate && (
                <div className="flex flex-col gap-6">
                  <Field label="كلمة المرور" type="password" value={form.password} onChange={(e) => set("password", e.target.value)} />
                  <p className="text-caption text-mid-gray">6 أحرف على الأقل.</p>
                </div>
              )}
              <Field label="الهاتف" dir="ltr" value={form.phone ?? ""} onChange={(e) => set("phone", e.target.value)} />
              <Select
                label="النوع"
                value={form.gender || null}
                onChange={(v) => set("gender", v ?? "")}
                options={[
                  { value: "male", label: "ذكر" },
                  { value: "female", label: "أنثى" },
                ]}
              />
              <Select label="الصف" value={form.grade_id || null} onChange={(v) => set("grade_id", v ?? "")} options={gradeOptions} />
              {isCreate && canRoles && (
                <div className="sm:col-span-2">
                  <MultiSelect label="الأدوار" values={roles} onChange={setRoles} options={roleOptions} />
                </div>
              )}
            </div>
          )}

          {tab === "info" && formFields.length > 0 && (
            <section className="flex flex-col gap-12 border-t border-fog pt-16">
              <div className="flex flex-col gap-4">
                <h3 className="text-body-sm font-semibold text-strong">بيانات نموذج التسجيل</h3>
                <p className="text-caption text-mid-gray">الحقول التي يحددها المدرس من صفحة «نموذج التسجيل».</p>
              </div>
              <AnswersGrid
                fields={formFields}
                answers={answers}
                errors={fieldErrors}
                onChange={(k, v) => {
                  setAnswers((a) => ({ ...a, [k]: v }));
                  setFieldErrors((e) => ({ ...e, [k]: undefined }));
                }}
              />
            </section>
          )}

          {tab === "access" && !isCreate && detail.data && (
            <div className="flex flex-col gap-20">
              <div className="flex flex-wrap items-center gap-12">
                <span className="text-caption text-mid-gray">الحالة:</span>
                <StatusBadge status={detail.data.status} />
                {canToggle && (
                  <Button variant="outline" loading={toggleStatus.isPending} onClick={() => toggleStatus.mutate()}>
                    {detail.data.status === "active" ? "إيقاف الحساب" : "تفعيل الحساب"}
                  </Button>
                )}
              </div>

              {canRoles &&
                (rolesQ.isError ? (
                  <ErrorState message="تعذّر تحميل الأدوار" error={rolesQ.error} onRetry={() => rolesQ.refetch()} />
                ) : (
                  <MultiSelect label="الأدوار" values={roles} onChange={setRoles} options={roleOptions} />
                ))}

              {canPerms &&
                (permsQ.isError ? (
                  <ErrorState message="تعذّر تحميل الصلاحيات" error={permsQ.error} onRetry={() => permsQ.refetch()} />
                ) : (
                  <MultiSelect label="صلاحيات مباشرة (إضافية)" values={perms} onChange={setPerms} options={permOptions} />
                ))}
            </div>
          )}

          {tab === "lectures" && !isCreate && hasPermission("read:enrollments") && <MemberLecturesTab userId={userId!} />}

          {tab === "password" && !isCreate && canSetPassword && (
            <div className="flex max-w-sm flex-col gap-6">
              <Field
                label="كلمة مرور جديدة"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <p className="text-caption text-mid-gray">6 أحرف على الأقل.</p>
            </div>
          )}
          </TabPanel>
        </div>
      )}
    </Modal>
  );
}

const SOURCE_LABELS: Record<string, string> = { voucher: "كود", offer: "عرض", manual: "يدوي" };

function MemberLecturesTab({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const lecturesQ = useQuery({ queryKey: ["member-lectures", userId], queryFn: () => memberLectures(userId) });
  const paging = useClientPaging(lecturesQ.data ?? []);
  const [confirmRevoke, setConfirmRevoke] = useState<MemberLecture | null>(null);
  const [adding, setAdding] = useState(false);
  // Manual activation also needs the courses list to pick a lecture from.
  const canEnroll = hasPermission("create:enrollments") && hasPermission("read:courses");

  const revoke = useMutation({
    mutationFn: (enrollmentId: string) => revokeEnrollment(enrollmentId),
    onSuccess: () => {
      toast.success("تم إلغاء الاشتراك");
      qc.invalidateQueries({ queryKey: ["member-lectures", userId] });
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر إلغاء الاشتراك")),
  });

  const columns: Column<MemberLecture>[] = [
    { header: "المحاضرة", cell: (m) => <span className="font-semibold text-strong">{m.lecture_name}</span> },
    { header: "الكورس", cell: (m) => m.course_name },
    { header: "المصدر", cell: (m) => SOURCE_LABELS[m.source] ?? m.source },
    {
      header: "الحالة",
      cell: (m) => <Badge tone={m.status === "active" ? "success" : "danger"}>{m.status === "active" ? "مفعّل" : "ملغى"}</Badge>,
    },
    { header: "التاريخ", cell: (m) => formatDate(m.created_at) },
    {
      header: "",
      cell: (m) =>
        m.status === "active" && hasPermission("revoke:enrollments") ? (
          <Button
            variant="ghost"
            className="px-12 py-6 text-danger-fg hover:bg-danger-soft"
            onClick={() => setConfirmRevoke(m)}
          >
            إلغاء الاشتراك
          </Button>
        ) : null,
    },
  ];

  if (lecturesQ.isError)
    return <ErrorState message="تعذّر تحميل المحاضرات" error={lecturesQ.error} onRetry={() => lecturesQ.refetch()} />;

  return (
    <>
      {canEnroll && (
        <div className="flex justify-end">
          <Button variant="outline" onClick={() => setAdding(true)}>
            <Plus className="size-[16px]" />
            تفعيل محاضرة للطالب
          </Button>
        </div>
      )}
      <TableBar label="عدد الاشتراكات" total={paging.total} size={paging.size} onSize={paging.setSize} />
      <Table
        columns={columns}
        rows={paging.pageRows}
        keyOf={(m) => m.enrollment_id}
        loading={lecturesQ.isLoading}
        empty={
          <EmptyState
            icon={BookOpen}
            title="لا توجد اشتراكات"
            compact
          />
        }
      />
      <Pagination page={paging.page} totalPages={paging.totalPages} onPage={paging.setPage} />
      <ConfirmDialog
        open={confirmRevoke != null}
        onClose={() => setConfirmRevoke(null)}
        onConfirm={() => revoke.mutateAsync(confirmRevoke!.enrollment_id).then(() => undefined)}
        title="إلغاء الاشتراك"
        message={`إلغاء اشتراك الطالب في «${confirmRevoke?.lecture_name ?? ""}»؟ سيفقد الوصول إلى المحاضرة.`}
        confirmLabel="إلغاء الاشتراك"
        danger
      />
      {canEnroll && (
        <EnrollLectureModal
          open={adding}
          onClose={() => setAdding(false)}
          userId={userId}
          owned={(lecturesQ.data ?? []).filter((m) => m.status === "active").map((m) => m.lecture_id)}
        />
      )}
    </>
  );
}

/** Manual activation: pick a course, then one of its lectures the student
 *  does not already have, and open it for them. */
function EnrollLectureModal({
  open,
  onClose,
  userId,
  owned,
}: {
  open: boolean;
  onClose: () => void;
  userId: string;
  owned: string[];
}) {
  const qc = useQueryClient();
  const [courseId, setCourseId] = useState<string | null>(null);
  const [lectureId, setLectureId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setCourseId(null);
    setLectureId(null);
  }, [open]);

  const coursesQ = useQuery({
    queryKey: ["courses", { all: true }],
    queryFn: () => listCourses({ size: 200 }),
    enabled: open,
  });
  const lecturesQ = useQuery({
    queryKey: ["lectures", courseId],
    queryFn: () => listLectures(courseId!),
    enabled: open && courseId != null,
  });

  const courseOptions: Option[] = useMemo(
    () =>
      (coursesQ.data?.content ?? []).map((c) => ({
        value: c.id,
        label: c.grade_label ? `${c.name} (${c.grade_label})` : c.name,
      })),
    [coursesQ.data],
  );
  const lectureOptions: Option[] = useMemo(() => {
    const have = new Set(owned);
    return (lecturesQ.data ?? []).filter((l) => !have.has(l.id)).map((l) => ({ value: l.id, label: l.name }));
  }, [lecturesQ.data, owned]);

  const enroll = useMutation({
    mutationFn: () => enrollManual(userId, lectureId!),
    onSuccess: () => {
      toast.success("تم تفعيل المحاضرة للطالب");
      qc.invalidateQueries({ queryKey: ["member-lectures", userId] });
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر تفعيل المحاضرة")),
  });

  const noLectures = courseId != null && lecturesQ.isSuccess && lectureOptions.length === 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="تفعيل محاضرة للطالب"
      footer={
        <>
          <Button loading={enroll.isPending} disabled={!lectureId} onClick={() => enroll.mutate()}>
            تفعيل
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={enroll.isPending}>
            إلغاء
          </Button>
        </>
      }
    >
      {coursesQ.isError ? (
        <ErrorState message="تعذّر تحميل الكورسات" error={coursesQ.error} onRetry={() => coursesQ.refetch()} />
      ) : lecturesQ.isError ? (
        <ErrorState message="تعذّر تحميل المحاضرات" error={lecturesQ.error} onRetry={() => lecturesQ.refetch()} />
      ) : (
        <div className="flex flex-col gap-16">
          {(coursesQ.isLoading || lecturesQ.isFetching) && <Loader />}
          <Select
            label="الكورس"
            value={courseId}
            onChange={(v) => {
              setCourseId(v || null);
              setLectureId(null);
            }}
            options={courseOptions}
          />
          {courseId != null && (
            <Select label="المحاضرة" value={lectureId} onChange={(v) => setLectureId(v || null)} options={lectureOptions} />
          )}
          {noLectures && (
            <p className="text-caption text-mid-gray">
              {lecturesQ.data?.length ? "الطالب مشترك في كل محاضرات هذا الكورس." : "لا توجد محاضرات في هذا الكورس."}
            </p>
          )}
          <p className="text-caption text-mid-gray">تُفتح المحاضرة للطالب فوراً بدون كود.</p>
        </div>
      )}
    </Modal>
  );
}
