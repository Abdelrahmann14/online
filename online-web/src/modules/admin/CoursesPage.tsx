import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  ActiveToggle,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Loader,
  FloatField,
  Modal,
  PageHeader,
  TableBar,
  Pagination,
  SearchInput,
  Select,
  StatusBadge,
  Table,
  type Column,
  type Option,
} from "@/components/ui";
import { BookOpen, ImagePlus, Pencil, Plus, Search, Trash2 } from "@/components/icons";
import { toWholeJpeg } from "@/lib/image";
import { CourseCover } from "@/modules/student/CourseCard";
import { courseImageUrl } from "@/modules/student/catalog";
import { useAuth } from "@/auth/AuthContext";
import { errorMessage } from "@/lib/api";
import { useDebounced } from "@/lib/hooks";
import {
  createCourse,
  deleteCourseImage,
  uploadCourseImage,
  deleteCourse,
  listCourses,
  listGrades,
  setCourseStatus,
  updateCourse,
  type CourseBody,
} from "./api";
import type { CourseSummary } from "./types";

export function CoursesPage() {
  const nav = useNavigate();
  const { hasPermission } = useAuth();
  const [q, setQ] = useState("");
  const debouncedQ = useDebounced(q);
  const [gradeId, setGradeId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [type, setType] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const [editing, setEditing] = useState<CourseSummary | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState<CourseSummary | null>(null);

  const gradesQ = useQuery({ queryKey: ["grades"], queryFn: () => listGrades(false) });
  const gradeOptions: Option[] = useMemo(
    () => [{ value: "", label: "كل الصفوف" }, ...(gradesQ.data ?? []).map((g) => ({ value: g.id, label: g.label_ar }))],
    [gradesQ.data],
  );

  const coursesQ = useQuery({
    queryKey: ["courses", { q: debouncedQ, gradeId, status, type, page, size }],
    queryFn: () =>
      listCourses({ q: debouncedQ, grade_id: gradeId ?? undefined, status: status ?? undefined, type: type ?? undefined, page, size }),
    placeholderData: keepPreviousData,
  });
  // After deleting the last row of the last page, step back to the last existing page.
  const totalPages = coursesQ.data?.total_pages;
  useEffect(() => {
    if (totalPages != null && !coursesQ.isPlaceholderData && page > Math.max(0, totalPages - 1)) setPage(Math.max(0, totalPages - 1));
  }, [totalPages, page, coursesQ.isPlaceholderData]);

  const qc = useQueryClient();
  const del = useMutation({
    mutationFn: (id: string) => deleteCourse(id),
    onSuccess: () => {
      toast.success("تم حذف الكورس");
      qc.invalidateQueries({ queryKey: ["courses"] });
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر حذف الكورس")),
  });

  const toggle = useMutation({
    mutationFn: (c: CourseSummary) => setCourseStatus(c.id, c.status === "active" ? "inactive" : "active"),
    onSuccess: (saved) => {
      toast.success(saved.status === "active" ? "تم تفعيل الكورس" : "تم إيقاف الكورس");
      qc.invalidateQueries({ queryKey: ["courses"] });
      qc.invalidateQueries({ queryKey: ["course", saved.id] });
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر تغيير حالة الكورس")),
  });

  const canCreate = hasPermission("create:courses");
  const canUpdate = hasPermission("update:courses");
  const openCreate = () => { setEditing(null); setModalOpen(true); };
  const filtered = !!q.trim() || !!gradeId || !!status || !!type;

  const columns: Column<CourseSummary>[] = [
    {
      header: "الاسم",
      cell: (c) => (
        <span className="flex items-center gap-10">
          <CourseCover src={courseImageUrl(c.id, c.image_version)} className="aspect-video w-[72px] shrink-0 rounded-[8px] [&>svg]:size-[16px] [&>span]:!text-[1.6rem]" />
          <span className="font-semibold text-strong">{c.name}</span>
        </span>
      ),
    },
    { header: "الصف", cell: (c) => c.grade_label ?? "-" },
    { header: "النوع", cell: (c) => (c.type === "center" ? "سنتر" : "أونلاين") },
    { header: "المحاضرات", cell: (c) => <span className="font-numeric">{c.lecture_count}</span> },
    {
      header: "الحالة",
      cell: (c) =>
        canUpdate ? (
          <ActiveToggle
            active={c.status === "active"}
            label={c.status === "active" ? "إيقاف الكورس" : "تفعيل الكورس"}
            busy={toggle.isPending && toggle.variables?.id === c.id}
            onToggle={() => toggle.mutate(c)}
            showState
          />
        ) : (
          <StatusBadge status={c.status} />
        ),
    },
    {
      header: "",
      cell: (c) => (
        <div className="flex items-center gap-4">
          {canUpdate && (
            <IconButton label="تعديل" onClick={() => { setEditing(c); setModalOpen(true); }}>
              <Pencil className="size-[16px]" />
            </IconButton>
          )}
          {hasPermission("delete:courses") && (
            <IconButton label="حذف" tone="danger" onClick={() => setConfirmDel(c)}>
              <Trash2 className="size-[16px]" />
            </IconButton>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-24">
      <PageHeader
        title="الكورسات"
        actions={
          canCreate && (
            <Button onClick={openCreate}>
              <Plus className="size-[16px]" />
              كورس جديد
            </Button>
          )
        }
      />

      <div className="flex flex-wrap items-end gap-12">
        <SearchInput
          label="بحث"
          value={q}
          onChange={(v) => { setQ(v); setPage(0); }}
          placeholder="اسم الكورس"
          className="w-full sm:w-[18rem]"
        />
        <div className="w-full sm:w-[13rem]">
          <Select label="الصف" value={gradeId} onChange={(v) => { setGradeId(v || null); setPage(0); }} options={gradeOptions} placeholder="كل الصفوف" />
        </div>
        <div className="w-full sm:w-[11rem]">
          <Select label="الحالة" value={status} onChange={(v) => { setStatus(v || null); setPage(0); }}
            options={[{ value: "", label: "الكل" }, { value: "active", label: "مفعّل" }, { value: "inactive", label: "موقوف" }]} placeholder="الكل" />
        </div>
        <div className="w-full sm:w-[10rem]">
          <Select label="النوع" value={type} onChange={(v) => { setType(v || null); setPage(0); }}
            options={[{ value: "", label: "الكل" }, { value: "online", label: "أونلاين" }, { value: "center", label: "سنتر" }]} placeholder="الكل" />
        </div>
        {(q || gradeId || status || type) && (
          <Button variant="ghost" onClick={() => { setQ(""); setGradeId(null); setStatus(null); setType(null); setPage(0); }}>
            مسح الفلاتر
          </Button>
        )}
      </div>

      {coursesQ.isError ? (
        <ErrorState message="تعذّر تحميل الكورسات" error={coursesQ.error} onRetry={() => coursesQ.refetch()} />
      ) : (
        <div>
          <TableBar label="عدد الكورسات" total={coursesQ.data?.total_elements ?? 0} size={size} onSize={(s) => { setSize(s); setPage(0); }} />
          <Table
            columns={columns}
            rows={coursesQ.data?.content ?? []}
            keyOf={(c) => c.id}
            loading={coursesQ.isLoading}
            onRowClick={(c) => nav(`/admin/courses/${c.id}/lectures`)}
            empty={
              filtered ? (
                <EmptyState icon={Search} title="لا توجد كورسات مطابقة للفلاتر" hint="جرّب كلمة أخرى أو امسح الفلاتر." />
              ) : (
                <EmptyState
                  icon={BookOpen}
                  title="لا توجد كورسات بعد"
                  action={
                    canCreate && (
                      <Button onClick={openCreate}>
                        <Plus className="size-[16px]" />
                        كورس جديد
                      </Button>
                    )
                  }
                />
              )
            }
          />
          <Pagination page={coursesQ.data?.number ?? 0} totalPages={coursesQ.data?.total_pages ?? 0} onPage={setPage} />
        </div>
      )}

      <CourseModal open={modalOpen} course={editing} onClose={() => setModalOpen(false)} />
      <ConfirmDialog
        open={confirmDel != null}
        onClose={() => setConfirmDel(null)}
        onConfirm={() => del.mutateAsync(confirmDel!.id)}
        title="حذف الكورس"
        message={`حذف «${confirmDel?.name}» وكل محاضراته وملفاتها؟ لا يمكن التراجع.`}
        confirmLabel="حذف"
        danger
      />
    </div>
  );
}

function CourseModal({ open, course, onClose }: { open: boolean; course: CourseSummary | null; onClose: () => void }) {
  const qc = useQueryClient();
  const gradesQ = useQuery({ queryKey: ["grades"], queryFn: () => listGrades(false) });
  const gradeOptions: Option[] = useMemo(() => (gradesQ.data ?? []).map((g) => ({ value: g.id, label: g.label_ar })), [gradesQ.data]);
  const [form, setForm] = useState<CourseBody>({ name: "", grade_id: "", description: "", status: "active", type: "online" });
  // Cover: a new picked file (uploaded after save), or removal of the current one.
  const [cover, setCover] = useState<Blob | null>(null);
  const [dropCover, setDropCover] = useState(false);
  /** The picked picture is still being prepared: saving now would leave it out. */
  const [preparing, setPreparing] = useState(false);
  /** Which opening of the window a picture was picked in: one ready too late must not land on the next course. */
  const opening = useRef(0);
  const [preview, setPreview] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    opening.current++;
    if (open) {
      setPreparing(false);
      setForm(course
        ? { name: course.name, grade_id: course.grade_id, description: course.description ?? "", status: course.status, type: course.type }
        : { name: "", grade_id: "", description: "", status: "active", type: "online" });
      setCover(null);
      setDropCover(false);
    }
  }, [open, course]);

  useEffect(() => {
    if (!cover) return setPreview(null);
    const url = URL.createObjectURL(cover);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [cover]);

  const currentCover = course && !dropCover ? courseImageUrl(course.id, course.image_version) : null;
  const shownCover = preview ?? currentCover;
  // The type decides who pays for lectures already there.
  const typeChange =
    !course || !course.lecture_count || form.type === course.type
      ? null
      : form.type === "center"
        ? "بعد الحفظ تصبح كل محاضرات هذا الكورس مجانية لطلاب الصف."
        : "بعد الحفظ تُباع محاضرات هذا الكورس بالسعر المسجل لكل منها، وما سعره 0 يبقى مجانيًا. راجع الأسعار من صفحة المحاضرات.";

  const save = useMutation({
    mutationFn: async () => {
      // Status is toggled from the table row on edit; omit it so the full PUT leaves it unchanged.
      const body = { ...form, name: form.name.trim(), description: form.description.trim(), status: course ? undefined : form.status };
      const saved = course ? await updateCourse(course.id, body) : await createCourse(body);
      // The course exists now: an image failure must not look like a failed save
      // (pressing "إنشاء" again would create a duplicate course).
      try {
        if (cover) await uploadCourseImage(saved.id, cover);
        else if (dropCover && course?.image_version != null) await deleteCourseImage(saved.id);
        return { id: saved.id, imageError: null as unknown };
      } catch (imageError) {
        return { id: saved.id, imageError };
      }
    },
    onSuccess: ({ id, imageError }) => {
      qc.invalidateQueries({ queryKey: ["courses"] });
      qc.invalidateQueries({ queryKey: ["course", id] });
      if (imageError) {
        const why = errorMessage(imageError, "حدثت مشكلة أثناء الرفع");
        toast.error(`${course ? "تم حفظ الكورس" : "تم إنشاء الكورس"}، لكن تعذّر حفظ الصورة: ${why}. حاول مرة أخرى من تعديل الكورس`);
      } else {
        toast.success(course ? "تم الحفظ" : "تم إنشاء الكورس");
      }
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر حفظ الكورس")),
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={course ? "تعديل كورس" : "كورس جديد"}
      footer={
        <>
          <Button loading={save.isPending || preparing} disabled={!form.name.trim() || !form.grade_id || !form.description.trim()} onClick={() => save.mutate()}>
            {course ? "حفظ" : "إنشاء"}
          </Button>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
        </>
      }
    >
      {gradesQ.isLoading ? (
        <Loader />
      ) : (
        <div className="flex flex-col gap-16">
          <div className="flex flex-col gap-8">
            <span className="text-caption font-semibold text-charcoal">صورة الكورس</span>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="group relative w-full max-w-[360px] overflow-hidden rounded-buttons border border-dashed border-accent-line text-start transition hover:border-brand"
            >
              {shownCover ? (
                <img src={shownCover} alt="" className="aspect-video w-full object-cover" />
              ) : (
                <span className="flex aspect-video w-full flex-col items-center justify-center gap-6 bg-soft-white text-mid-gray">
                  <ImagePlus className="size-[28px] text-brand" />
                  <span className="text-body-sm font-semibold text-charcoal">اختر صورة للكورس</span>
                  <span className="text-caption">بمقاس صورة فيديو يوتيوب: 1280×720</span>
                </span>
              )}
            </button>
            {shownCover && (
              <div className="flex flex-wrap gap-8">
                <Button variant="outline" onClick={() => fileRef.current?.click()}>
                  <ImagePlus className="size-[16px]" />
                  تغيير الصورة
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setCover(null);
                    setDropCover(true);
                  }}
                >
                  <Trash2 className="size-[16px]" />
                  إزالة
                </Button>
              </div>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                if (f.size > 30 * 1024 * 1024) return void toast.error("حجم الصورة أكبر من 30 ميجابايت");
                const mine = opening.current;
                setPreparing(true);
                try {
                  const picture = await toWholeJpeg(f, 1280, 720);
                  if (mine !== opening.current) return;
                  setCover(picture);
                  setDropCover(false);
                } catch {
                  if (mine === opening.current) toast.error("تعذّر قراءة هذه الصورة. جرّب صورة JPG أو PNG");
                } finally {
                  if (mine === opening.current) setPreparing(false);
                }
              }}
            />
          </div>
          <Field label="اسم الكورس" name="course-name" maxLength={190} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          <FloatField label="وصف الكورس" htmlFor="course-description">
            <textarea
              id="course-description"
              placeholder=" "
              rows={4}
              maxLength={2000}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              className="field-box min-h-[110px] resize-y"
            />
          </FloatField>
          <Select label="الصف" value={form.grade_id || null} onChange={(v) => setForm((f) => ({ ...f, grade_id: v ?? "" }))} options={gradeOptions} />
          <div className={`grid grid-cols-1 gap-16 ${course ? "" : "sm:grid-cols-2"}`}>
            <Select label="النوع" value={form.type ?? "online"} onChange={(v) => setForm((f) => ({ ...f, type: v ?? "online" }))}
              options={[{ value: "online", label: "أونلاين" }, { value: "center", label: "سنتر" }]} />
            {!course && (
              <Select label="الحالة" value={form.status ?? "active"} onChange={(v) => setForm((f) => ({ ...f, status: v ?? "active" }))}
                options={[{ value: "active", label: "مفعّل" }, { value: "inactive", label: "موقوف" }]} />
            )}
          </div>
          {typeChange && <p className="text-caption font-semibold text-strong">{typeChange}</p>}
          {!course && (
            <p className="flex items-center gap-6 text-caption text-mid-gray">
              <BookOpen className="size-[16px] shrink-0" />
              بعد الإنشاء اضغط على الكورس لإدارة محاضراته.
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}
