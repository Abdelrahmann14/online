import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { Link } from "react-router-dom";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  FieldError,
  IconButton,
  Loader,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Table,
  TableBar,
  type Column,
  type Option,
} from "@/components/ui";
import { CalendarDays, Pencil, Plus, Search, Trash2 } from "@/components/icons";
import { useAuth } from "@/auth/AuthContext";
import { ApiError, errorMessage } from "@/lib/api";
import { DAY_MINUTES, DAYS, formatDays, formatMinute } from "@/lib/schedule";
import { listGrades } from "./api";
import { addTime, deleteTime, listCenters, listTimes, updateTime, type TimeAdmin, type TimeFields } from "./centersApi";

const KEY = ["schedule-admin"];
const fieldsOf = (t: TimeAdmin): TimeFields => ({
  center_id: t.center_id,
  grade_id: t.grade_id,
  days: t.days,
  start: t.start,
  end: t.end,
  note: t.note,
});

/** The teacher's weekly times in the centers, as shown on the landing page. */
export function SchedulePage() {
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const q = useQuery({ queryKey: KEY, queryFn: listTimes });
  const centersQ = useQuery({ queryKey: ["centers-admin"], queryFn: listCenters });
  const gradesQ = useQuery({ queryKey: ["grades"], queryFn: () => listGrades(false) });

  const [center, setCenter] = useState<string | null>(null);
  const [grade, setGrade] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(25);
  const [editing, setEditing] = useState<TimeAdmin | "new" | null>(null);
  const [deleting, setDeleting] = useState<TimeAdmin | null>(null);

  // What is hidden is still picked here; it only does not show on the landing page.
  const named = (label: string, active: boolean) => (active ? label : `${label} (مخفي)`);
  const centers: Option[] = (centersQ.data ?? []).map((c) => ({ value: c.id, label: named(c.name, c.active) }));
  const grades: Option[] = (gradesQ.data ?? []).map((g) => ({ value: g.id, label: named(g.label_ar, g.active) }));

  const filtering = !!(center || grade || day);
  const rows = useMemo(
    () =>
      (q.data ?? [])
        .filter((t) => (!center || t.center_id === center) && (!grade || t.grade_id === grade) && (!day || t.days.includes(Number(day))))
        .sort((a, b) => (day ? 0 : a.days[0] - b.days[0]) || a.start - b.start),
    [q.data, center, grade, day],
  );
  const pages = Math.ceil(rows.length / size);
  const at = Math.min(page, Math.max(0, pages - 1));

  const refresh = () => {
    qc.invalidateQueries({ queryKey: KEY });
    qc.invalidateQueries({ queryKey: ["centers-admin"] });
    qc.invalidateQueries({ queryKey: ["public-centers"] });
  };

  const del = useMutation({
    mutationFn: deleteTime,
    onSuccess: () => toast.success("تم حذف الموعد"),
    onError: (e) => toast.error(errorMessage(e, "تعذّر الحذف")),
    onSettled: refresh,
  });

  const addButton = centers.length > 0 && (
    <Button onClick={() => setEditing("new")}>
      <Plus className="size-[16px]" />
      إضافة موعد
    </Button>
  );

  const columns: Column<TimeAdmin>[] = [
    { header: "الأيام", cell: (t) => <span className="font-semibold">{formatDays(t.days)}</span> },
    {
      header: "الوقت",
      cell: (t) => (
        <span className="whitespace-nowrap">
          من {formatMinute(t.start)} إلى {formatMinute(t.end)}
        </span>
      ),
    },
    { header: "الصف", cell: (t) => t.grade },
    { header: "السنتر", cell: (t) => t.center },
    { header: "ملاحظة", cell: (t) => t.note ?? <span className="text-mid-gray">لا توجد</span> },
    {
      header: "",
      cell: (t) => (
        <div className="flex items-center gap-4">
          <IconButton label="تعديل" onClick={() => setEditing(t)}>
            <Pencil className="size-[16px]" />
          </IconButton>
          <IconButton label="حذف" tone="danger" onClick={() => setDeleting(t)}>
            <Trash2 className="size-[16px]" />
          </IconButton>
        </div>
      ),
    },
  ];

  const failed = [q, centersQ, gradesQ].find((x) => x.isError);
  const filter = (set: (v: string | null) => void) => (v: string | null) => {
    set(v || null);
    setPage(0);
  };

  return (
    <div className="flex flex-col gap-24">
      <PageHeader title="جدول المواعيد" actions={addButton} />

      {q.isLoading || centersQ.isLoading || gradesQ.isLoading ? (
        <Loader />
      ) : failed ? (
        <ErrorState
          message="تعذّر تحميل الجدول"
          error={failed.error}
          onRetry={() => [q, centersQ, gradesQ].forEach((x) => x.isError && x.refetch())}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-12">
            <div className="w-full sm:w-[14rem]">
              <Select
                label="السنتر"
                value={center}
                onChange={filter(setCenter)}
                options={[{ value: "", label: "كل السناتر" }, ...centers]}
                placeholder="كل السناتر"
              />
            </div>
            <div className="w-full sm:w-[14rem]">
              <Select
                label="الصف"
                value={grade}
                onChange={filter(setGrade)}
                options={[{ value: "", label: "كل الصفوف" }, ...grades]}
                placeholder="كل الصفوف"
              />
            </div>
            <div className="w-full sm:w-[11rem]">
              <Select
                label="اليوم"
                value={day}
                onChange={filter(setDay)}
                options={[{ value: "", label: "كل الأيام" }, ...DAYS.map((d, i) => ({ value: String(i), label: d }))]}
                placeholder="كل الأيام"
              />
            </div>
            {filtering && (
              <Button
                variant="ghost"
                onClick={() => {
                  setCenter(null);
                  setGrade(null);
                  setDay(null);
                  setPage(0);
                }}
              >
                مسح الفلاتر
              </Button>
            )}
          </div>
          <div>
            <TableBar label="عدد المواعيد" total={rows.length} size={size} onSize={(s) => { setSize(s); setPage(0); }} />
            <Table
              columns={columns}
              rows={rows.slice(at * size, (at + 1) * size)}
              keyOf={(t) => t.id}
              empty={
                filtering ? (
                  <EmptyState icon={Search} title="لا توجد مواعيد مطابقة للفلاتر" />
                ) : centers.length === 0 ? (
                  <EmptyState
                    icon={CalendarDays}
                    title="أضف السناتر أولًا"
                    hint="كل موعد في الجدول مرتبط بسنتر."
                    action={
                      hasPermission("update:centers") && (
                        <Link
                          to="/admin/centers"
                          className="inline-flex items-center rounded-buttons bg-aubergine px-16 py-10 text-body-sm font-semibold text-white hover:bg-plum-shadow"
                        >
                          الانتقال إلى السناتر
                        </Link>
                      )
                    }
                  />
                ) : (
                  <EmptyState
                    icon={CalendarDays}
                    title="لا توجد مواعيد بعد"
                    hint="أضف أول موعد، وسيظهر قسم المواعيد في الصفحة الرئيسية."
                    action={addButton}
                  />
                )
              }
            />
            <Pagination page={at} totalPages={pages} onPage={setPage} />
          </div>
        </>
      )}

      {editing && (
        <TimeEditor
          time={editing === "new" ? null : editing}
          centers={centers}
          grades={grades}
          onClose={() => setEditing(null)}
          onSaved={refresh}
        />
      )}

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await del.mutateAsync(deleting.id);
        }}
        title="حذف الموعد"
        message={
          deleting
            ? `حذف موعد «${deleting.grade}» في «${deleting.center}»، ${formatDays(deleting.days)} الساعة ${formatMinute(deleting.start)}؟ لا يمكن التراجع.`
            : ""
        }
        confirmLabel="حذف"
        danger
      />
    </div>
  );
}

const FIELDS = ["center_id", "grade_id", "days", "start", "end", "note"];

function TimeEditor({
  time,
  centers,
  grades,
  onClose,
  onSaved,
}: {
  time: TimeAdmin | null;
  centers: Option[];
  grades: Option[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const qc = useQueryClient();
  const [form, setForm] = useState<TimeFields>(
    time
      ? fieldsOf(time)
      : { center_id: centers.length === 1 ? centers[0].value : "", grade_id: "", days: [], start: 16 * 60, end: 18 * 60, note: null },
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  /** The time as this form knows it: what the server compares an edit with. */
  const seen = useRef(time && fieldsOf(time));

  const set = (patch: Partial<TimeFields>) => {
    setForm((f) => ({ ...f, ...patch }));
    setErrors((x) => ({ ...x, ...Object.fromEntries(Object.keys(patch).map((k) => [k, ""])) }));
  };

  const save = useMutation({
    mutationFn: () => (time ? updateTime(time.id, { ...form, seen: seen.current! }) : addTime(form)),
    onSuccess: () => {
      toast.success(time ? "تم حفظ التعديل" : "تمت إضافة الموعد");
      onSaved();
      onClose();
    },
    onError: async (e) => {
      const errs = e instanceof ApiError ? e.errors : {};
      if (time && e instanceof ApiError && e.status === 409) {
        // A colleague was here first. What is picked stays, and saving again is a choice.
        onSaved();
        const now = await qc.fetchQuery({ queryKey: KEY, queryFn: listTimes }).catch(() => null);
        const fresh = now?.find((t) => t.id === time.id);
        if (fresh) seen.current = fieldsOf(fresh);
      }
      if (FIELDS.some((k) => errs[k])) setErrors(errs);
      else toast.error(errorMessage(e, "تعذّر الحفظ"));
    },
  });

  function submit() {
    if (save.isPending) return;
    const missing: Record<string, string> = {};
    if (!form.center_id) missing.center_id = "اختر السنتر";
    if (!form.grade_id) missing.grade_id = "اختر الصف";
    if (!form.days.length) missing.days = "اختر يومًا واحدًا على الأقل";
    if (form.end <= form.start) missing.end = "وقت النهاية يجب أن يكون بعد وقت البداية";
    setErrors(missing);
    if (!Object.keys(missing).length) save.mutate();
  }

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={time ? "تعديل الموعد" : "إضافة موعد"}
      footer={
        <>
          <Button loading={save.isPending} onClick={submit}>
            {time ? "حفظ" : "إضافة"}
          </Button>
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
        <div className="grid gap-16 sm:grid-cols-2">
          <Select
            label="السنتر"
            value={form.center_id || null}
            onChange={(v) => set({ center_id: v ?? "" })}
            options={centers}
            error={errors.center_id || undefined}
          />
          <Select
            label="الصف"
            value={form.grade_id || null}
            onChange={(v) => set({ grade_id: v ?? "" })}
            options={grades}
            error={errors.grade_id || undefined}
          />
        </div>

        <div role="group" aria-label="الأيام" className="flex flex-col gap-8">
          <p className="text-body-sm font-semibold text-strong">الأيام</p>
          <div className="flex flex-wrap gap-8">
            {DAYS.map((d, i) => {
              const on = form.days.includes(i);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set({ days: on ? form.days.filter((x) => x !== i) : [...form.days, i].sort((a, b) => a - b) })}
                  className={`min-h-[40px] rounded-buttons border px-12 text-body-sm font-semibold ${
                    on ? "border-aubergine bg-aubergine text-white" : "border-field-line text-charcoal hover:bg-purple-haze"
                  }`}
                >
                  {d}
                </button>
              );
            })}
          </div>
          {errors.days && <FieldError message={errors.days} />}
        </div>

        <div className="grid gap-20 sm:grid-cols-2">
          <TimeField
            label="من الساعة"
            value={form.start}
            // The lesson keeps its length when it moves.
            onChange={(start) => set({ start, end: Math.min(DAY_MINUTES, start + Math.max(15, form.end - form.start)) })}
            error={errors.start || undefined}
          />
          {/* 12:00 at night is the end of the same day, not its start. */}
          <TimeField label="إلى الساعة" value={form.end} onChange={(end) => set({ end: end || DAY_MINUTES })} error={errors.end || undefined} />
        </div>

        <Field
          id="time-note"
          label="ملاحظة (اختياري)"
          placeholder="مثال: مجموعة البنات"
          value={form.note ?? ""}
          maxLength={60}
          onChange={(e) => set({ note: e.target.value || null })}
          error={errors.note || undefined}
        />
      </form>
    </Modal>
  );
}

const HOURS: Option[] = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));

/** A time of day in minutes after midnight, picked as hour, minute and half of the day. */
function TimeField({ label, value, onChange, error }: { label: string; value: number; onChange: (minute: number) => void; error?: string }) {
  const h = Math.floor(value / 60) % 24;
  const minute = value % 60;
  const pick = (hour12: number, min: number, pm: boolean) => onChange(((hour12 % 12) + (pm ? 12 : 0)) * 60 + min);
  const minutes = [...new Set([...Array.from({ length: 12 }, (_, i) => i * 5), minute])].sort((a, b) => a - b);
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-8">
      <p className="text-body-sm font-semibold text-strong">{label}</p>
      <div className="grid grid-cols-[1fr_1fr_1.45fr] gap-6 sm:gap-8">
        <Select label="ساعة" value={String(h % 12 || 12)} onChange={(v) => pick(Number(v), minute, h >= 12)} options={HOURS} />
        <Select
          label="دقيقة"
          value={String(minute)}
          onChange={(v) => pick(h % 12, Number(v), h >= 12)}
          options={minutes.map((m) => ({ value: String(m), label: String(m).padStart(2, "0") }))}
        />
        <Select
          label="ص / م"
          value={h >= 12 ? "pm" : "am"}
          onChange={(v) => pick(h % 12, minute, v === "pm")}
          options={[
            { value: "am", label: "صباحًا" },
            { value: "pm", label: "مساءً" },
          ]}
        />
      </div>
      {error && <FieldError message={error} />}
    </div>
  );
}
