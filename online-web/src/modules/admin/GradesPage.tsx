import { useMemo, useState } from "react";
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
  IconButton,
  Loader,
  Modal,
  PageHeader,
  Switch,
} from "@/components/ui";
import { ArrowDown, ArrowUp, Eye, EyeOff, GraduationCap, Pencil, Plus, Trash2 } from "@/components/icons";
import { useAuth } from "@/auth/AuthContext";
import { ApiError, errorMessage } from "@/lib/api";
import { groupByStage } from "@/lib/grades";
import { createGrade, deleteGrade, listGradesAdmin, reorderGrades, updateGrade, type GradeBody } from "./api";
import type { GradeAdmin } from "./types";

/** Every query that shows grades anywhere on the platform. */
const GRADE_KEYS = [["grades"], ["grades-admin"], ["signup-options"], ["public-overview"], ["catalog"]];

export function GradesPage() {
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const canCreate = hasPermission("create:grades");
  const canUpdate = hasPermission("update:grades");
  const canDelete = hasPermission("delete:grades");

  const q = useQuery({ queryKey: ["grades-admin"], queryFn: listGradesAdmin });
  const grades = q.data ?? [];
  const [editing, setEditing] = useState<GradeAdmin | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<GradeAdmin | null>(null);

  const refresh = () => GRADE_KEYS.forEach((k) => qc.invalidateQueries({ queryKey: k }));

  const toggle = useMutation({
    mutationFn: (g: GradeAdmin) => updateGrade(g.id, { label_ar: g.label_ar, stage: g.stage, active: !g.active }),
    onSuccess: (_d, g) => toast.success(g.active ? "تم إخفاء الصف" : "تم إظهار الصف"),
    onError: (e) => toast.error(errorMessage(e, "تعذّر حفظ التعديل")),
    onSettled: refresh,
  });

  const reorder = useMutation({
    mutationFn: (ids: string[]) => reorderGrades(ids),
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: ["grades-admin"] });
      const prev = qc.getQueryData<GradeAdmin[]>(["grades-admin"]);
      if (prev) {
        const byId = new Map(prev.map((g) => [g.id, g]));
        qc.setQueryData(["grades-admin"], ids.map((id) => byId.get(id)!).filter(Boolean));
      }
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["grades-admin"], ctx.prev);
      toast.error(errorMessage(e, "تعذّر حفظ الترتيب"));
    },
    onSettled: refresh,
  });

  const del = useMutation({
    mutationFn: (id: string) => deleteGrade(id),
    onSuccess: () => {
      toast.success("تم حذف الصف");
      refresh();
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر حذف الصف")),
  });

  /** Swap `g` with its neighbour inside the same stage group only; the full
   *  list goes to the server with just those two swapped. */
  function move(group: GradeAdmin[], pos: number, dir: -1 | 1) {
    const other = group[pos + dir];
    if (!other) return;
    const ids = grades.map((g) => g.id);
    const a = ids.indexOf(group[pos].id);
    const b = ids.indexOf(other.id);
    if (a < 0 || b < 0) return;
    [ids[a], ids[b]] = [ids[b], ids[a]];
    reorder.mutate(ids);
  }

  const stages = useMemo(
    () => [...new Set(grades.map((g) => g.stage).filter((s): s is string => !!s))],
    [grades],
  );
  const groups = groupByStage(grades, (g) => g.stage);

  return (
    <div className="flex flex-col gap-24">
      <PageHeader
        title="الصفوف والمراحل"
        actions={
          canCreate && (
            <Button onClick={() => setCreating(true)}>
              <Plus className="size-[16px]" />
              إضافة صف
            </Button>
          )
        }
      />

      {q.isLoading ? (
        <Loader />
      ) : q.isError ? (
        <ErrorState message="تعذّر تحميل الصفوف" error={q.error} onRetry={() => q.refetch()} />
      ) : grades.length === 0 ? (
        <Card>
          <EmptyState
            icon={GraduationCap}
            title="لا توجد صفوف بعد"
            hint="أضف أول صف دراسي ليختاره الطلاب عند التسجيل وتربط به الكورسات."
            action={
              canCreate ? (
                <Button onClick={() => setCreating(true)}>
                  <Plus className="size-[16px]" />
                  إضافة صف
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-20">
          {groups.map((grp) => (
            <section key={grp.stage ?? "-"} className="flex flex-col gap-8">
              <h2 className="text-caption font-semibold text-mid-gray">{grp.stage ?? "بدون مرحلة"}</h2>
              <ol className="flex flex-col gap-8">
                {grp.items.map((g, pos) => {
                  return (
                    <li
                      key={g.id}
                      className={`flex flex-wrap items-center gap-12 rounded-cards border bg-pure-white px-16 py-12 shadow-card ${
                        g.active ? "border-fog" : "border-dashed border-fog bg-canvas"
                      }`}
                    >
                      {canUpdate && (
                        <div className="flex flex-col">
                          <IconButton
                            label="تحريك لأعلى"
                            onClick={() => move(grp.items, pos, -1)}
                            disabled={pos === 0 || reorder.isPending}
                          >
                            <ArrowUp className="size-[16px]" />
                          </IconButton>
                          <IconButton
                            label="تحريك لأسفل"
                            onClick={() => move(grp.items, pos, 1)}
                            disabled={pos === grp.items.length - 1 || reorder.isPending}
                          >
                            <ArrowDown className="size-[16px]" />
                          </IconButton>
                        </div>
                      )}
                      <span
                        className={`flex size-[40px] shrink-0 items-center justify-center rounded-buttons ${
                          g.active ? "bg-purple-haze text-brand" : "bg-fog text-mid-gray"
                        }`}
                      >
                        <GraduationCap className="size-[18px]" />
                      </span>
                      <div className="flex min-w-[10rem] flex-1 flex-col gap-4">
                        <span className={`text-body-sm font-semibold ${g.active ? "text-strong" : "text-mid-gray"}`}>
                          {g.label_ar}
                        </span>
                        <span className="flex flex-wrap items-center gap-6 text-caption text-mid-gray">
                          {!g.active && <Badge tone="warning">مخفي</Badge>}
                          <span>
                            <span className="font-numeric">{g.courses}</span> كورس
                          </span>
                          ·
                          <span>
                            <span className="font-numeric">{g.students}</span> طالب
                          </span>
                          {g.offers > 0 && (
                            <>
                              ·
                              <span>
                                <span className="font-numeric">{g.offers}</span> عرض
                              </span>
                            </>
                          )}
                        </span>
                      </div>
                      <div className="ms-auto flex items-center gap-4">
                        {canUpdate && (
                          <>
                            <IconButton label={g.active ? "إخفاء الصف" : "إظهار الصف"} onClick={() => toggle.mutate(g)}>
                              {g.active ? <EyeOff className="size-[16px]" /> : <Eye className="size-[16px]" />}
                            </IconButton>
                            <IconButton label="تعديل" onClick={() => setEditing(g)}>
                              <Pencil className="size-[16px]" />
                            </IconButton>
                          </>
                        )}
                        {canDelete && (
                          <IconButton label="حذف" tone="danger" onClick={() => setDeleting(g)}>
                            <Trash2 className="size-[16px]" />
                          </IconButton>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}

      {(creating || editing) && (
        <GradeEditor
          grade={editing}
          stages={stages}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={refresh}
        />
      )}

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await del.mutateAsync(deleting.id);
        }}
        title="حذف الصف"
        message={
          !deleting
            ? ""
            : deleting.courses > 0 || deleting.offers > 0
              ? `«${deleting.label_ar}» مرتبط بكورسات أو عروض، لذا لن يُحذف. انقلها إلى صف آخر أولاً، أو أخفِ الصف بدلاً من حذفه.`
              : deleting.students + (deleting.requests ?? 0) > 0
                ? `سيُحذف «${deleting.label_ar}»، وسيصبح المسجّلون فيه بدون صف حتى يختاروا صفاً آخر من حساباتهم: ${[
                    deleting.students > 0 && `الطلاب (${deleting.students})`,
                    !!deleting.requests && `طلبات التسجيل التي لم تُقبل بعد (${deleting.requests})`,
                  ]
                    .filter(Boolean)
                    .join("، ")}.`
                : `سيُحذف «${deleting.label_ar}» من المنصة.`
        }
        confirmLabel="حذف"
        danger
      />
    </div>
  );
}

/** Server error keys the editor renders under a field. */
const EDITOR_FIELDS = ["label_ar", "stage"];

function GradeEditor({
  grade,
  stages,
  onClose,
  onSaved,
}: {
  grade: GradeAdmin | null;
  stages: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const isNew = !grade;
  const [label, setLabel] = useState(grade?.label_ar ?? "");
  const [stage, setStage] = useState(grade?.stage ?? "");
  const [active, setActive] = useState(grade?.active ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: () => {
      const body: GradeBody = { label_ar: label.trim(), stage: stage.trim() || null, active };
      return isNew ? createGrade(body) : updateGrade(grade.id, body);
    },
    onSuccess: () => {
      toast.success(isNew ? "تمت إضافة الصف" : "تم حفظ الصف");
      onSaved();
      onClose();
    },
    onError: (e) => {
      // Field errors go under their fields; anything that maps to no rendered
      // field (or no field map at all) still reaches the user as a toast.
      const errs = e instanceof ApiError ? e.errors : {};
      const keys = Object.keys(errs);
      const shown = keys.filter((k) => EDITOR_FIELDS.includes(k));
      const unmapped = keys.filter((k) => !EDITOR_FIELDS.includes(k));
      if (shown.length) setErrors(errs);
      if (!shown.length) toast.error(errorMessage(e, "تعذّر حفظ الصف"));
      else if (unmapped.length) toast.error(errs[unmapped[0]]);
    },
  });

  function submit() {
    if (save.isPending) return;
    if (!label.trim()) {
      setErrors({ label_ar: "اكتب اسم الصف" });
      return;
    }
    save.mutate();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={isNew ? "إضافة صف" : `تعديل «${grade.label_ar}»`}
      footer={
        <>
          <Button loading={save.isPending} onClick={submit}>
            {isNew ? "إضافة الصف" : "حفظ"}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
            إلغاء
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-16"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field
          id="grade-label"
          label="اسم الصف (كما يظهر للطلاب)"
          placeholder="مثال: الصف الأول الثانوي"
          value={label}
          maxLength={120}
          autoFocus
          onChange={(e) => {
            setLabel(e.target.value);
            setErrors((x) => ({ ...x, label_ar: "" }));
          }}
          error={errors.label_ar || undefined}
        />
        <div className="flex flex-col gap-6">
          <Field
            id="grade-stage"
            label="المرحلة (اختياري)"
            placeholder="مثال: المرحلة الثانوية"
            list="grade-stages"
            value={stage}
            maxLength={120}
            onChange={(e) => setStage(e.target.value)}
            error={errors.stage || undefined}
          />
          <datalist id="grade-stages">
            {stages.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          <p className="text-caption text-mid-gray">الصفوف التي لها نفس المرحلة تظهر تحت عنوان واحد.</p>
          {stages.length > 0 && (
            <div className="flex flex-wrap gap-6">
              {stages.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStage(s)}
                  className={`rounded-pills border px-10 py-4 text-caption font-semibold transition ${
                    stage === s ? "border-aubergine bg-purple-haze text-brand" : "border-fog text-charcoal hover:bg-purple-haze"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="rounded-cards border border-fog p-16">
          <Switch
            checked={active}
            onChange={setActive}
            label="ظاهر في المنصة"
            description="الصف المخفي لا يظهر في التسجيل ولا الصفحة الرئيسية، وتبقى كورساته وطلابه كما هم."
          />
        </div>
      </form>
    </Modal>
  );
}
