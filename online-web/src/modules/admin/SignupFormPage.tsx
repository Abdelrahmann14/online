import { useEffect, useMemo, useState } from "react";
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
import { ArrowDown, ArrowUp, Eye, EyeOff, FormInput, Lock, Pencil, Plus, Trash2, X } from "@/components/icons";
import { useAuth } from "@/auth/AuthContext";
import { ApiError, errorMessage } from "@/lib/api";
import {
  asciiDigits,
  BOUNDED_TYPES,
  CHOICE_TYPES,
  DynamicField,
  FIELD_TYPES,
  typeMeta,
  validateField,
  type AnswerValue,
  type FieldType,
  type FormField,
} from "@/modules/auth/dynamicFields";
import {
  createSignupField,
  deleteSignupField,
  listSignupFields,
  reorderSignupFields,
  setSignupFieldEnabled,
  updateSignupField,
  type SignupFieldBody,
} from "./api";
import type { SignupFieldAdmin } from "./types";

/** Hard-wired account fields: shown so the teacher sees the whole form, never editable. */
const CORE_FIELDS = [
  "الاسم الكامل",
  "البريد الإلكتروني",
  "كلمة المرور",
  "الصف الدراسي",
  "النوع",
  "رقم الموبايل",
];

function bodyOf(f: SignupFieldAdmin): SignupFieldBody {
  return {
    label: f.label,
    type: f.type,
    placeholder: f.placeholder,
    help_text: f.help_text,
    options: CHOICE_TYPES.includes(f.type) ? f.options : null,
    min_value: f.min_value,
    max_value: f.max_value,
    required: f.required,
    enabled: f.enabled,
  };
}

export function SignupFormPage() {
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const canEdit = hasPermission("update:signup:fields");
  const fieldsQ = useQuery({
    queryKey: ["signup-fields"],
    queryFn: listSignupFields,
  });
  const fields = fieldsQ.data ?? [];

  const [editing, setEditing] = useState<SignupFieldAdmin | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<SignupFieldAdmin | null>(null);
  const [disabling, setDisabling] = useState<SignupFieldAdmin | null>(null);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["signup-fields"] });
    qc.invalidateQueries({ queryKey: ["signup-options"] });
  };

  const quickUpdate = useMutation({
    mutationFn: ({ f, patch }: { f: SignupFieldAdmin; patch: Partial<SignupFieldBody> }) =>
      updateSignupField(f.id, { ...bodyOf(f), ...patch }),
    onMutate: async ({ f, patch }) => {
      await qc.cancelQueries({ queryKey: ["signup-fields"] });
      const prev = qc.getQueryData<SignupFieldAdmin[]>(["signup-fields"]);
      qc.setQueryData<SignupFieldAdmin[]>(["signup-fields"], (list) =>
        list?.map((x) => (x.id === f.id ? ({ ...x, ...patch } as SignupFieldAdmin) : x)),
      );
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["signup-fields"], ctx.prev);
      toast.error(errorMessage(e, "تعذّر حفظ التعديل"));
    },
    onSettled: refresh,
  });

  const reorder = useMutation({
    mutationFn: (ids: string[]) => reorderSignupFields(ids),
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: ["signup-fields"] });
      const prev = qc.getQueryData<SignupFieldAdmin[]>(["signup-fields"]);
      if (prev) {
        const byId = new Map(prev.map((f) => [f.id, f]));
        qc.setQueryData(["signup-fields"], ids.map((id) => byId.get(id)!).filter(Boolean));
      }
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["signup-fields"], ctx.prev);
      toast.error(errorMessage(e, "تعذّر حفظ الترتيب"));
    },
    onSettled: refresh,
  });

  function move(index: number, dir: -1 | 1) {
    const ids = fields.map((f) => f.id);
    const j = index + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j], ids[index]];
    reorder.mutate(ids);
  }

  const del = useMutation({
    mutationFn: (id: string) => deleteSignupField(id),
    onSuccess: () => {
      toast.success("تم حذف الحقل");
      refresh();
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر حذف الحقل")),
  });

  /** Answered fields are never deleted: they are disabled (hidden from the
   *  signup form) and their answers stay in the students' profiles. */
  const setEnabled = useMutation({
    mutationFn: ({ f, enabled }: { f: SignupFieldAdmin; enabled: boolean }) => setSignupFieldEnabled(f.id, enabled),
    onMutate: async ({ f, enabled }) => {
      await qc.cancelQueries({ queryKey: ["signup-fields"] });
      const prev = qc.getQueryData<SignupFieldAdmin[]>(["signup-fields"]);
      qc.setQueryData<SignupFieldAdmin[]>(["signup-fields"], (list) =>
        list?.map((x) => (x.id === f.id ? { ...x, enabled } : x)),
      );
      return { prev };
    },
    onSuccess: (_d, { enabled }) => toast.success(enabled ? "تم تفعيل الحقل" : "تم تعطيل الحقل"),
    onError: (e, { enabled }, ctx) => {
      if (ctx?.prev) qc.setQueryData(["signup-fields"], ctx.prev);
      toast.error(errorMessage(e, enabled ? "تعذّر تفعيل الحقل" : "تعذّر تعطيل الحقل"));
    },
    onSettled: refresh,
  });

  const visible = fields.filter((f) => f.enabled);

  return (
    <div className="flex flex-col gap-24">
      <PageHeader
        title="نموذج التسجيل"
        actions={
          canEdit && (
            <Button onClick={() => setCreating(true)}>
              <Plus className="size-[16px]" />
              إضافة حقل
            </Button>
          )
        }
      />

      <div className="grid grid-cols-1 items-start gap-24 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-24">
          {/* Core fields */}
          <Card className="!p-20">
            <div className="flex items-start gap-12">
              <span className="flex size-[36px] shrink-0 items-center justify-center rounded-pills bg-purple-haze text-brand">
                <Lock className="size-[18px]" />
              </span>
              <div className="flex min-w-0 flex-col gap-10">
                <div className="flex flex-col gap-4">
                  <h2 className="text-body font-bold text-strong">البيانات الأساسية</h2>
                  <p className="text-caption text-mid-gray">
                    إجبارية دائماً لأن الحساب لا يعمل بدونها، ولا يمكن تعديلها أو إخفاؤها.
                  </p>
                </div>
                <ul className="flex flex-wrap gap-6">
                  {CORE_FIELDS.map((c) => (
                    <li key={c}>
                      <Badge tone="neutral">{c}</Badge>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Card>

          {/* Configurable fields */}
          <section className="flex flex-col gap-12">
            <div className="flex flex-wrap items-baseline justify-between gap-8">
              <h2 className="text-body font-bold text-strong">البيانات الإضافية</h2>
              {fieldsQ.data && (
                <span className="text-caption text-mid-gray">
                  <span className="font-numeric">{visible.length}</span> ظاهر من{" "}
                  <span className="font-numeric">{fields.length}</span>
                </span>
              )}
            </div>

            {fieldsQ.isLoading ? (
              <Loader />
            ) : fieldsQ.isError ? (
              <ErrorState message="تعذّر تحميل حقول النموذج" error={fieldsQ.error} onRetry={() => fieldsQ.refetch()} />
            ) : fields.length === 0 ? (
              <Card>
                <EmptyState
                  icon={FormInput}
                  title="لا توجد حقول إضافية"
                  hint="الطالب سيكتب البيانات الأساسية فقط. أضف حقلاً لتجمع أي معلومة أخرى تحتاجها."
                  action={
                    canEdit ? (
                      <Button onClick={() => setCreating(true)}>
                        <Plus className="size-[16px]" />
                        إضافة حقل
                      </Button>
                    ) : undefined
                  }
                />
              </Card>
            ) : (
              <ol className="flex flex-col gap-8">
                {fields.map((f, i) => (
                  <FieldRow
                    key={f.id}
                    field={f}
                    first={i === 0}
                    last={i === fields.length - 1}
                    canEdit={canEdit}
                    busy={reorder.isPending}
                    onUp={() => move(i, -1)}
                    onDown={() => move(i, 1)}
                    onEdit={() => setEditing(f)}
                    onDelete={() => setDeleting(f)}
                    onDisable={() => setDisabling(f)}
                    onEnable={() => setEnabled.mutate({ f, enabled: true })}
                    enableBusy={setEnabled.isPending && setEnabled.variables?.f.id === f.id}
                    onToggle={(patch) => quickUpdate.mutate({ f, patch })}
                  />
                ))}
              </ol>
            )}
          </section>
        </div>

        {/* Live preview of what the student fills in */}
        <aside className="lg:sticky lg:top-24">
          <Card className="!p-20">
            <div className="mb-16 flex flex-col gap-4">
              <h2 className="text-body font-bold text-strong">كما يراه الطالب</h2>
              <p className="text-caption text-mid-gray">معاينة للبيانات الإضافية في خطوة «بياناتك الدراسية».</p>
            </div>
            {visible.length === 0 ? (
              <p className="rounded-buttons bg-canvas px-12 py-10 text-caption text-mid-gray">
                لا توجد حقول إضافية ظاهرة. سيكتب الطالب البيانات الأساسية فقط.
              </p>
            ) : (
              <FormPreview fields={visible} />
            )}
          </Card>
        </aside>
      </div>

      {(creating || editing) && (
        <FieldEditor
          field={editing}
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
        title="حذف الحقل"
        message={deleting ? `سيُحذف حقل «${deleting.label}» من نموذج التسجيل.` : ""}
        confirmLabel="حذف"
        danger
      />

      <ConfirmDialog
        open={!!disabling}
        onClose={() => setDisabling(null)}
        onConfirm={async () => {
          if (disabling) await setEnabled.mutateAsync({ f: disabling, enabled: false });
        }}
        title="تعطيل الحقل"
        message={
          disabling
            ? `أجاب ${disabling.answer_count} طالب على حقل «${disabling.label}»، لذا لا يمكن حذفه. سيُعطّل الحقل فلا يظهر للطلاب الجدد في نموذج التسجيل، وتبقى الإجابات السابقة محفوظة وظاهرة في ملف كل طالب. يمكنك تفعيله مرة أخرى في أي وقت.`
            : ""
        }
        confirmLabel="تعطيل"
      />
    </div>
  );
}

/* ───────────────────────────── row ───────────────────────────── */

function FieldRow({
  field: f,
  first,
  last,
  canEdit,
  busy,
  onUp,
  onDown,
  onEdit,
  onDelete,
  onDisable,
  onEnable,
  enableBusy,
  onToggle,
}: {
  field: SignupFieldAdmin;
  first: boolean;
  last: boolean;
  canEdit: boolean;
  busy: boolean;
  onUp: () => void;
  onDown: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onDisable: () => void;
  onEnable: () => void;
  enableBusy: boolean;
  onToggle: (patch: Partial<SignupFieldBody>) => void;
}) {
  const meta = typeMeta(f.type);
  const Icon = meta.icon;
  return (
    <li
      className={`flex flex-wrap items-center gap-12 rounded-cards border bg-pure-white px-16 py-12 shadow-card transition ${
        f.enabled ? "border-fog" : "border-dashed border-fog bg-canvas"
      }`}
    >
      {canEdit && (
        <div className="flex flex-col">
          <IconButton label="تحريك لأعلى" onClick={onUp} disabled={first || busy}>
            <ArrowUp className="size-[16px]" />
          </IconButton>
          <IconButton label="تحريك لأسفل" onClick={onDown} disabled={last || busy}>
            <ArrowDown className="size-[16px]" />
          </IconButton>
        </div>
      )}
      <span
        className={`flex size-[40px] shrink-0 items-center justify-center rounded-buttons ${
          f.enabled ? "bg-purple-haze text-brand" : "bg-fog text-mid-gray"
        }`}
      >
        <Icon className="size-[18px]" />
      </span>
      <div className="flex min-w-[10rem] flex-1 flex-col gap-4">
        <span className={`text-body-sm font-semibold ${f.enabled ? "text-strong" : "text-mid-gray"}`}>{f.label}</span>
        <span className="flex flex-wrap items-center gap-6 text-caption text-mid-gray">
          {meta.label}
          {f.enabled ? (
            f.required ? (
              <Badge tone="brand">إجباري</Badge>
            ) : (
              <Badge tone="neutral">اختياري</Badge>
            )
          ) : (
            <Badge tone="warning">معطّل</Badge>
          )}
          {f.answer_count > 0 && (
            <span>
              · <span className="font-numeric">{f.answer_count}</span> إجابة
            </span>
          )}
        </span>
      </div>
      {canEdit && (
        <div className="ms-auto flex items-center gap-4">
          <button
            type="button"
            onClick={() => onToggle({ required: !f.required })}
            disabled={!f.enabled}
            className="rounded-buttons px-10 py-6 text-caption font-semibold text-brand transition hover:bg-purple-haze disabled:cursor-not-allowed disabled:opacity-40"
          >
            {f.required ? "اجعله اختيارياً" : "اجعله إجبارياً"}
          </button>
          {f.answer_count === 0 && (
            <IconButton
              label={f.enabled ? "إخفاء من النموذج" : "إظهار في النموذج"}
              onClick={() => onToggle({ enabled: !f.enabled })}
            >
              {f.enabled ? <EyeOff className="size-[16px]" /> : <Eye className="size-[16px]" />}
            </IconButton>
          )}
          <IconButton label="تعديل" onClick={onEdit}>
            <Pencil className="size-[16px]" />
          </IconButton>
          {f.answer_count === 0 ? (
            <IconButton label="حذف" tone="danger" onClick={onDelete}>
              <Trash2 className="size-[16px]" />
            </IconButton>
          ) : f.enabled ? (
            <button
              type="button"
              onClick={onDisable}
              className="rounded-buttons px-10 py-6 text-caption font-semibold text-danger-fg transition hover:bg-danger-soft"
            >
              تعطيل
            </button>
          ) : (
            <button
              type="button"
              onClick={onEnable}
              disabled={enableBusy}
              className="rounded-buttons px-10 py-6 text-caption font-semibold text-brand transition hover:bg-purple-haze disabled:opacity-40"
            >
              تفعيل
            </button>
          )}
        </div>
      )}
    </li>
  );
}

/* ─────────────────────────── preview ─────────────────────────── */

function FormPreview({ fields }: { fields: FormField[] }) {
  const [values, setValues] = useState<Record<string, AnswerValue>>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  return (
    <div className="flex flex-col gap-16">
      {fields.map((f) => (
        <DynamicField
          key={f.id}
          field={f}
          value={values[f.key]}
          onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))}
          onBlur={() => setTouched((t) => ({ ...t, [f.key]: true }))}
          error={touched[f.key] ? validateField(f, values[f.key]) : undefined}
        />
      ))}
    </div>
  );
}

/* ─────────────────────────── editor ─────────────────────────── */

type Draft = {
  label: string;
  type: FieldType;
  placeholder: string;
  help_text: string;
  options: string[];
  min_value: string;
  max_value: string;
  required: boolean;
  enabled: boolean;
};

function FieldEditor({
  field,
  onClose,
  onSaved,
}: {
  field: SignupFieldAdmin | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isNew = !field;
  const [d, setD] = useState<Draft>(() => ({
    label: field?.label ?? "",
    type: field?.type ?? "text",
    placeholder: field?.placeholder ?? "",
    help_text: field?.help_text ?? "",
    options: field && CHOICE_TYPES.includes(field.type) && field.options.length ? field.options : ["", ""],
    min_value: field?.min_value != null ? String(field.min_value) : "",
    max_value: field?.max_value != null ? String(field.max_value) : "",
    required: field?.required ?? true,
    enabled: field?.enabled ?? true,
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [previewValue, setPreviewValue] = useState<AnswerValue | undefined>(undefined);

  // Reset the preview answer when the input kind changes.
  useEffect(() => setPreviewValue(undefined), [d.type]);

  const isChoice = CHOICE_TYPES.includes(d.type);
  const isBounded = BOUNDED_TYPES.includes(d.type);
  const hasPlaceholder = !isChoice && d.type !== "checkbox" && d.type !== "date" && d.type !== "radio";
  const cleanOptions = d.options.map((o) => o.trim()).filter(Boolean);
  const num = (s: string) => (s.trim() === "" ? null : Number(s));

  function set<K extends keyof Draft>(k: K, v: Draft[K]) {
    setD((x) => ({ ...x, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: "" }));
  }

  const preview: FormField = useMemo(
    () => ({
      id: field?.id ?? "new",
      key: `preview-${field?.key ?? "new"}`,
      label: d.label.trim() || "اسم الحقل",
      type: d.type,
      placeholder: hasPlaceholder ? d.placeholder.trim() || null : null,
      help_text: d.help_text.trim() || null,
      options: isChoice ? (cleanOptions.length ? cleanOptions : ["اختيار 1", "اختيار 2"]) : [],
      min_value: isBounded ? num(d.min_value) : null,
      max_value: isBounded ? num(d.max_value) : null,
      required: d.required,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [d, field],
  );

  function localErrors(): Record<string, string> {
    const e: Record<string, string> = {};
    if (!d.label.trim()) e.label = "اكتب اسم الحقل كما سيظهر للطالب";
    if (isChoice) {
      if (cleanOptions.length < 2) e.options = "أضف اختيارين على الأقل";
      else if (new Set(cleanOptions).size !== cleanOptions.length) e.options = "يوجد اختيار مكرر";
    }
    if (isBounded) {
      const mn = num(d.min_value);
      const mx = num(d.max_value);
      if (mn != null && !Number.isInteger(mn)) e.min_value = "اكتب رقماً صحيحاً";
      if (mx != null && !Number.isInteger(mx)) e.max_value = "اكتب رقماً صحيحاً";
      if (mn != null && mx != null && mn > mx) e.max_value = "الحد الأقصى يجب أن يكون أكبر من أو يساوي الحد الأدنى";
      // Text lengths: without an explicit max the server caps at 190 / 1000.
      if (d.type === "text" || d.type === "textarea") {
        const cap = mx ?? (d.type === "text" ? 190 : 1000);
        if (mn != null && mn > cap) e.min_value = "الحد الأدنى أكبر من الحد الأقصى";
      }
    }
    return e;
  }

  const save = useMutation({
    mutationFn: () => {
      const body: SignupFieldBody = {
        label: d.label.trim(),
        type: d.type,
        placeholder: hasPlaceholder ? d.placeholder.trim() || null : null,
        help_text: d.help_text.trim() || null,
        options: isChoice ? cleanOptions : null,
        min_value: isBounded ? num(d.min_value) : null,
        max_value: isBounded ? num(d.max_value) : null,
        required: d.required,
        enabled: d.enabled,
      };
      return isNew ? createSignupField(body) : updateSignupField(field.id, body);
    },
    onSuccess: () => {
      toast.success(isNew ? "تمت إضافة الحقل" : "تم حفظ الحقل");
      onSaved();
      onClose();
    },
    onError: (e) => {
      // Field errors go under their fields; anything that maps to no rendered
      // field (or no field map at all) still reaches the user as a toast.
      const rendered = ["label", ...(isChoice ? ["options"] : []), ...(hasPlaceholder ? ["placeholder"] : []), "help_text", ...(isBounded ? ["min_value", "max_value"] : [])];
      const errs = e instanceof ApiError ? e.errors : {};
      const keys = Object.keys(errs);
      const shown = keys.filter((k) => rendered.includes(k));
      const unmapped = keys.filter((k) => !rendered.includes(k));
      if (shown.length) setErrors(errs);
      if (!shown.length) toast.error(errorMessage(e, "تعذّر حفظ الحقل"));
      else if (unmapped.length) toast.error(errs[unmapped[0]]);
    },
  });

  function submit() {
    const e = localErrors();
    setErrors(e);
    if (Object.keys(e).length === 0) save.mutate();
  }

  const boundLabels =
    d.type === "number"
      ? { min: "أقل قيمة مسموحة", max: "أكبر قيمة مسموحة" }
      : { min: "أقل عدد حروف", max: "أقصى عدد حروف" };

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={isNew ? "إضافة حقل للتسجيل" : `تعديل «${field.label}»`}
      footer={
        <>
          <Button loading={save.isPending} onClick={submit}>
            {isNew ? "إضافة الحقل" : "حفظ التعديلات"}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
            إلغاء
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-24 md:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="flex min-w-0 flex-col gap-20">
          <Field
            id="sf-label"
            label="اسم الحقل (يظهر للطالب)"
            placeholder="مثال: اسم المدرسة"
            value={d.label}
            maxLength={120}
            onChange={(e) => set("label", e.target.value)}
            error={errors.label}
            autoFocus
          />

          <fieldset className="flex flex-col gap-8">
            <legend className="mb-6 text-caption font-semibold text-charcoal">نوع الإدخال</legend>
            {field && field.answer_count > 0 ? (
              <p className="rounded-buttons bg-canvas px-12 py-10 text-caption text-mid-gray">
                {typeMeta(d.type).label}. النوع ثابت لأن{" "}
                <span className="font-numeric">{field.answer_count}</span> طالب أجابوا على هذا الحقل. إذا احتجت نوعاً
                آخر، أضف حقلاً جديداً.
              </p>
            ) : (
              <div role="radiogroup" className="grid grid-cols-2 gap-8 sm:grid-cols-3">
                {FIELD_TYPES.map((t) => {
                  const Icon = t.icon;
                  const on = d.type === t.value;
                  return (
                    <button
                      key={t.value}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => set("type", t.value)}
                      className={`flex items-center gap-8 rounded-buttons border px-10 py-8 text-start text-caption font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info/60 ${
                        on
                          ? "border-aubergine bg-purple-haze text-brand"
                          : "border-fog bg-pure-white text-charcoal hover:bg-purple-haze"
                      }`}
                    >
                      <Icon className="size-[16px] shrink-0" />
                      {t.label}
                    </button>
                  );
                })}
              </div>
            )}
            <p className="text-caption text-mid-gray">{typeMeta(d.type).hint}</p>
          </fieldset>

          {isChoice && (
            <fieldset className="flex flex-col gap-8">
              <legend className="mb-6 text-caption font-semibold text-charcoal">الاختيارات</legend>
              {d.options.map((o, i) => (
                <div key={i} className="flex items-center gap-8">
                  <span className="w-[20px] shrink-0 text-center font-numeric text-caption text-mid-gray">{i + 1}</span>
                  <input
                    value={o}
                    maxLength={100}
                    aria-label={`الاختيار ${i + 1}`}
                    placeholder={`اختيار ${i + 1}`}
                    onChange={(e) =>
                      set(
                        "options",
                        d.options.map((x, j) => (j === i ? e.target.value : x)),
                      )
                    }
                    className="field-box flex-1"
                  />
                  <IconButton
                    label="حذف الاختيار"
                    tone="danger"
                    disabled={d.options.length <= 2}
                    onClick={() =>
                      set(
                        "options",
                        d.options.filter((_, j) => j !== i),
                      )
                    }
                  >
                    <X className="size-[16px]" />
                  </IconButton>
                </div>
              ))}
              {d.options.length < 30 && (
                <Button
                  type="button"
                  variant="ghost"
                  className="w-fit !px-10"
                  onClick={() => set("options", [...d.options, ""])}
                >
                  <Plus className="size-[16px]" />
                  إضافة اختيار
                </Button>
              )}
              {errors.options && <FieldError message={errors.options} />}
            </fieldset>
          )}

          <div className="grid grid-cols-1 gap-16 sm:grid-cols-2">
            {hasPlaceholder && (
              <Field
                id="sf-placeholder"
                label="نص إرشادي داخل الخانة"
                placeholder="مثال: اكتب اسم مدرستك"
                value={d.placeholder}
                maxLength={190}
                onChange={(e) => set("placeholder", e.target.value)}
                error={errors.placeholder}
              />
            )}
            <div className={hasPlaceholder ? "" : "sm:col-span-2"}>
              <Field
                id="sf-help"
                label="توضيح تحت الخانة (اختياري)"
                placeholder="مثال: نستخدمه للتواصل مع ولي الأمر"
                value={d.help_text}
                maxLength={300}
                onChange={(e) => set("help_text", e.target.value)}
                error={errors.help_text}
              />
            </div>
          </div>

          {isBounded && (
            <div className="grid gap-16 sm:grid-cols-2">
              <Field
                id="sf-min"
                label={`${boundLabels.min} (اختياري)`}
                dir="ltr"
                inputMode="numeric"
                className="font-numeric"
                value={d.min_value}
                maxLength={9}
                onChange={(e) => set("min_value", asciiDigits(e.target.value).replace(/[^\d-]/g, ""))}
                error={errors.min_value}
              />
              <Field
                id="sf-max"
                label={`${boundLabels.max} (اختياري)`}
                dir="ltr"
                inputMode="numeric"
                className="font-numeric"
                value={d.max_value}
                maxLength={9}
                onChange={(e) => set("max_value", asciiDigits(e.target.value).replace(/[^\d-]/g, ""))}
                error={errors.max_value}
              />
            </div>
          )}

          <div className="flex flex-col gap-16 rounded-cards border border-fog p-16">
            <Switch
              checked={d.required}
              onChange={(v) => set("required", v)}
              label="إجباري"
              description={
                d.type === "checkbox"
                  ? "الطالب لا يستطيع إنشاء الحساب بدون الموافقة."
                  : "الطالب لا يستطيع إنشاء الحساب بدون ملء هذا الحقل."
              }
            />
            <Switch
              checked={d.enabled}
              onChange={(v) => set("enabled", v)}
              label="ظاهر في صفحة التسجيل"
              description="عند الإخفاء لا يُطلب من الطلاب الجدد، وتبقى إجابات الطلاب السابقين محفوظة."
            />
          </div>
        </div>

        <aside className="flex flex-col gap-10 self-start md:sticky md:top-0 md:border-s md:border-fog md:ps-24">
          <span className="text-caption font-semibold text-mid-gray">معاينة</span>
          <DynamicField
            field={preview}
            value={previewValue}
            onChange={setPreviewValue}
            error={previewValue !== undefined ? validateField(preview, previewValue) : undefined}
          />
        </aside>
      </div>
    </Modal>
  );
}
