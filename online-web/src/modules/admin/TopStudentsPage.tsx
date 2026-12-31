import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  FieldError,
  IconButton,
  Loader,
  Modal,
  PageHeader,
  Switch,
} from "@/components/ui";
import { Eye, EyeOff, ImagePlus, Pencil, Plus, Trash2, Trophy } from "@/components/icons";
import { AuthedImage } from "@/components/AuthedImage";
import { errorMessage } from "@/lib/api";
import { GLOBE_FROM } from "@/modules/public/landing/topStudentsApi";
import {
  createTopStudent,
  deleteTopStudent,
  listTopStudents,
  showTopStudents,
  updateTopStudent,
  uploadTopStudentPhoto,
} from "./api";
import { framedJpeg, framePicture, PhotoFramer, TOP_STUDENT_PHOTO, type Framed } from "./PhotoFramer";
import type { TopStudentAdmin, TopStudentsAdmin } from "./types";

const KEY = ["top-students-admin"];
const photoPath = (s: TopStudentAdmin) => `/top-students/${s.id}/photo`;

/** The teacher's top students: photos and names on the landing page. */
export function TopStudentsPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: listTopStudents });
  const students = q.data?.students ?? [];
  const [editing, setEditing] = useState<TopStudentAdmin | "new" | null>(null);
  const [deleting, setDeleting] = useState<TopStudentAdmin | null>(null);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: KEY });
    qc.invalidateQueries({ queryKey: ["public-top-students"] });
  };

  const show = useMutation({
    mutationFn: showTopStudents,
    onSuccess: (now: TopStudentsAdmin) => {
      qc.setQueryData(KEY, now);
      toast.success(now.visible ? "تم إظهار قسم الأوائل" : "تم إخفاء قسم الأوائل");
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر حفظ التعديل")),
    onSettled: refresh,
  });

  const toggle = useMutation({
    mutationFn: (s: TopStudentAdmin) => updateTopStudent(s.id, { active: !s.active }),
    onSuccess: (s) => toast.success(s.active ? "تم إظهار الطالب" : "تم إخفاء الطالب"),
    onError: (e) => toast.error(errorMessage(e, "تعذّر حفظ التعديل")),
    onSettled: refresh,
  });

  const del = useMutation({
    mutationFn: deleteTopStudent,
    onSuccess: () => toast.success("تم حذف الطالب من الأوائل"),
    onError: (e) => toast.error(errorMessage(e, "تعذّر الحذف")),
    onSettled: refresh,
  });

  const shown = students.filter((s) => s.active).length;
  const addButton = (
    <Button onClick={() => setEditing("new")}>
      <Plus className="size-[16px]" />
      إضافة طالب
    </Button>
  );

  return (
    <div className="flex flex-col gap-24">
      <PageHeader title="الأوائل" actions={q.data && addButton} />

      {q.isLoading ? (
        <Loader />
      ) : q.isError ? (
        <ErrorState message="تعذّر تحميل الأوائل" error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <>
          <Card>
            <Switch
              checked={show.isPending ? show.variables : q.data!.visible}
              disabled={show.isPending}
              onChange={(v) => show.mutate(v)}
              label="إظهار قسم الأوائل في الصفحة الرئيسية"
              description={
                shown >= GLOBE_FROM
                  ? "تظهر الصور على كرة تدور، وتنفتح عند النزول في الصفحة."
                  : `تظهر الصور في صف عادي، وتتحول إلى كرة تدور عندما يصبح عدد الظاهرين ${GLOBE_FROM} أو أكثر.`
              }
            />
          </Card>

          {students.length === 0 ? (
            <Card>
              <EmptyState
                icon={Trophy}
                title="لا يوجد أوائل بعد"
                hint="أضف صورة كل طالب واسمه، وسيظهر قسم الأوائل في الصفحة الرئيسية."
                action={addButton}
              />
            </Card>
          ) : (
            <ul className="grid grid-cols-2 gap-12 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] sm:gap-16">
              {students.map((s) => (
                <li key={s.id} className="overflow-hidden rounded-cards border border-fog bg-pure-white shadow-card">
                  <div className="relative aspect-square bg-fog">
                    <AuthedImage
                      path={photoPath(s)}
                      version={s.photo_version}
                      className={`size-full object-cover ${s.active ? "" : "opacity-40"}`}
                    />
                    {!s.active && (
                      <span className="absolute start-8 top-8">
                        <Badge tone="warning">مخفي</Badge>
                      </span>
                    )}
                  </div>
                  <p
                    title={s.name}
                    className={`truncate px-12 pt-10 text-center text-body-sm font-semibold ${s.active ? "text-strong" : "text-mid-gray"}`}
                  >
                    {s.name}
                  </p>
                  <div className="flex justify-center gap-4 p-8">
                    <IconButton
                      label={s.active ? `إخفاء ${s.name}` : `إظهار ${s.name}`}
                      onClick={() => toggle.mutate(s)}
                      disabled={toggle.isPending && toggle.variables.id === s.id}
                    >
                      {s.active ? <EyeOff className="size-[16px]" /> : <Eye className="size-[16px]" />}
                    </IconButton>
                    <IconButton label={`تعديل ${s.name}`} onClick={() => setEditing(s)}>
                      <Pencil className="size-[16px]" />
                    </IconButton>
                    <IconButton label={`حذف ${s.name}`} tone="danger" onClick={() => setDeleting(s)}>
                      <Trash2 className="size-[16px]" />
                    </IconButton>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {editing && (
        <StudentEditor student={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={refresh} />
      )}

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await del.mutateAsync(deleting.id);
        }}
        title="حذف من الأوائل"
        message={deleting ? `حذف «${deleting.name}» وصورته؟ لا يمكن التراجع. لإبعاده مؤقتًا، استخدم الإخفاء.` : ""}
        confirmLabel="حذف"
        danger
      />
    </div>
  );
}

function StudentEditor({
  student,
  onClose,
  onSaved,
}: {
  student: TopStudentAdmin | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(student?.name ?? "");
  const [picked, setPicked] = useState<Framed | null>(null);
  const [errors, setErrors] = useState<{ name?: string; photo?: string }>({});
  const file = useRef<HTMLInputElement>(null);

  const save = useMutation({
    mutationFn: async (_another: boolean) => {
      const photo = picked && (await framedJpeg(picked));
      if (!student) return void (await createTopStudent(name.trim(), photo!));
      if (name.trim() !== student.name) await updateTopStudent(student.id, { name: name.trim() });
      if (photo) await uploadTopStudentPhoto(student.id, photo);
    },
    onSuccess: (_d, another) => {
      toast.success(student ? "تم حفظ التعديل" : `تمت إضافة «${name.trim()}»`);
      if (!another) return onClose();
      setName("");
      setPicked(null);
      setErrors({});
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر الحفظ")),
    onSettled: onSaved,
  });

  function submit(another = false) {
    if (save.isPending) return;
    const missing = {
      photo: picked || student ? undefined : "اختر صورة",
      name: name.trim() ? undefined : "اكتب اسم الطالب",
    };
    setErrors(missing);
    if (!missing.photo && !missing.name) save.mutate(another);
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={student ? `تعديل «${student.name}»` : "إضافة طالب إلى الأوائل"}
      footer={
        <>
          <Button loading={save.isPending} onClick={() => submit()}>
            {student ? "حفظ" : "إضافة"}
          </Button>
          {!student && (
            <Button variant="outline" disabled={save.isPending} onClick={() => submit(true)}>
              إضافة ثم طالب آخر
            </Button>
          )}
          <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
            إلغاء
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-20"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="mx-auto flex w-[220px] flex-col gap-12">
          {picked ? (
            <PhotoFramer value={picked} onChange={setPicked} />
          ) : (
            <button
              type="button"
              onClick={() => file.current?.click()}
              aria-label={student ? "تغيير الصورة" : "اختيار صورة"}
              className={`block aspect-square w-full overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/50 ${
                student ? "" : "border border-dashed border-accent-line bg-soft-white hover:border-brand"
              }`}
              style={{ borderRadius: TOP_STUDENT_PHOTO.radius }}
            >
              {student ? (
                <AuthedImage path={photoPath(student)} version={student.photo_version} className="size-full object-cover" />
              ) : (
                <span className="flex size-full flex-col items-center justify-center gap-6 px-16 text-center">
                  <ImagePlus className="size-[28px] text-brand" />
                  <span className="text-body-sm font-semibold text-charcoal">اختر صورة الطالب</span>
                </span>
              )}
            </button>
          )}
          {errors.photo && <FieldError message={errors.photo} />}
          {picked && <p className="text-center text-caption text-mid-gray">اسحب الصورة لضبط مكان الوجه</p>}
          {(picked || student) && (
            <Button type="button" variant="outline" onClick={() => file.current?.click()}>
              <ImagePlus className="size-[16px]" />
              تغيير الصورة
            </Button>
          )}
          <input
            ref={file}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              if (f.size > 30 * 1024 * 1024) return void toast.error("حجم الصورة أكبر من 30 ميجابايت");
              try {
                setPicked(await framePicture(f, TOP_STUDENT_PHOTO));
                setErrors((x) => ({ ...x, photo: undefined }));
              } catch {
                toast.error("تعذّر قراءة الصورة. استخدم صورة JPG أو PNG");
              }
            }}
          />
        </div>
        <Field
          id="top-student-name"
          label="اسم الطالب"
          value={name}
          maxLength={80}
          onChange={(e) => {
            setName(e.target.value);
            setErrors((x) => ({ ...x, name: undefined }));
          }}
          error={errors.name}
        />
      </form>
    </Modal>
  );
}
