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
import { ArrowDown, ArrowUp, ExternalLink, Eye, EyeOff, ImagePlus, MapPin, Pencil, Plus, Trash2 } from "@/components/icons";
import { AuthedImage } from "@/components/AuthedImage";
import { ApiError, errorMessage } from "@/lib/api";
import {
  createCenter,
  deleteCenter,
  deleteCenterPhoto,
  listCenters,
  reorderCenters,
  setCenterActive,
  updateCenter,
  uploadCenterPhoto,
  type CenterAdmin,
  type CenterFields,
} from "./centersApi";
import { CENTER_PHOTO, framedJpeg, framePicture, PhotoFramer, type Framed } from "./PhotoFramer";

const KEY = ["centers-admin"];
const fieldsOf = (c: CenterAdmin): CenterFields => ({ name: c.name, address: c.address, map_url: c.map_url, active: c.active });
/** Through the staff address: the public one has no photos of hidden centers. */
const photoPath = (c: CenterAdmin) => (c.photo_version == null ? null : `/centers/${c.id}/photo`);

/** The centers the teacher teaches in, as shown on the landing page. */
export function CentersPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: listCenters });
  const centers = q.data ?? [];
  const [editing, setEditing] = useState<CenterAdmin | "new" | null>(null);
  const [deleting, setDeleting] = useState<CenterAdmin | null>(null);

  // A center's name is on the schedule too.
  const refresh = () => {
    qc.invalidateQueries({ queryKey: KEY });
    qc.invalidateQueries({ queryKey: ["schedule-admin"] });
    qc.invalidateQueries({ queryKey: ["public-centers"] });
  };

  const toggle = useMutation({
    mutationFn: (c: CenterAdmin) => setCenterActive(c.id, !c.active),
    onSuccess: (_d, c) => toast.success(c.active ? "لن يظهر السنتر ومواعيده في الصفحة الرئيسية" : "سيظهر في الصفحة الرئيسية"),
    onError: (e) => toast.error(errorMessage(e, "تعذّر حفظ التعديل")),
    onSettled: refresh,
  });

  const reorder = useMutation({
    mutationFn: reorderCenters,
    onMutate: async ({ ids }) => {
      await qc.cancelQueries({ queryKey: KEY });
      const prev = qc.getQueryData<CenterAdmin[]>(KEY);
      if (prev) {
        const byId = new Map(prev.map((c) => [c.id, c]));
        qc.setQueryData(KEY, ids.map((id) => byId.get(id)!).filter(Boolean));
      }
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(KEY, ctx.prev);
      toast.error(errorMessage(e, "تعذّر حفظ الترتيب"));
    },
    onSettled: refresh,
  });

  function move(at: number, by: -1 | 1) {
    const was = centers.map((c) => c.id);
    const ids = [...was];
    [ids[at], ids[at + by]] = [ids[at + by], ids[at]];
    reorder.mutate({ ids, was });
  }

  const del = useMutation({
    mutationFn: deleteCenter,
    onSuccess: () => toast.success("تم حذف السنتر"),
    onError: (e) => toast.error(errorMessage(e, "تعذّر الحذف")),
    onSettled: refresh,
  });

  const addButton = (
    <Button onClick={() => setEditing("new")}>
      <Plus className="size-[16px]" />
      إضافة سنتر
    </Button>
  );

  return (
    <div className="flex flex-col gap-24">
      <PageHeader title="السناتر" actions={addButton} />

      {q.isLoading ? (
        <Loader />
      ) : q.isError ? (
        <ErrorState message="تعذّر تحميل السناتر" error={q.error} onRetry={() => q.refetch()} />
      ) : centers.length === 0 ? (
        <Card>
          <EmptyState
            icon={MapPin}
            title="لا توجد سناتر بعد"
            hint="أضف أول سنتر بعنوانه ومكانه على الخريطة، وسيظهر قسم السناتر في الصفحة الرئيسية."
            action={addButton}
          />
        </Card>
      ) : (
        <ol className="flex flex-col gap-8">
          {centers.map((c, i) => (
            <li
              key={c.id}
              className={`flex flex-wrap items-center gap-12 rounded-cards border px-16 py-12 shadow-card sm:flex-nowrap sm:gap-16 ${
                c.active ? "border-fog bg-pure-white" : "border-dashed border-fog bg-canvas"
              }`}
            >
              <div className="flex flex-col">
                <IconButton label="تحريك لأعلى" onClick={() => move(i, -1)} disabled={i === 0 || reorder.isPending}>
                  <ArrowUp className="size-[16px]" />
                </IconButton>
                <IconButton label="تحريك لأسفل" onClick={() => move(i, 1)} disabled={i === centers.length - 1 || reorder.isPending}>
                  <ArrowDown className="size-[16px]" />
                </IconButton>
              </div>
              <span
                className={`block aspect-[4/3] w-[96px] shrink-0 overflow-hidden rounded-[12px] bg-fog ${c.active ? "" : "opacity-50"}`}
              >
                {c.photo_version != null ? (
                  <AuthedImage path={photoPath(c)} version={c.photo_version} className="size-full object-cover" />
                ) : (
                  <span className="flex size-full items-center justify-center text-mid-gray">
                    <MapPin className="size-[22px]" />
                  </span>
                )}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-4 [overflow-wrap:anywhere]">
                <span className="flex flex-wrap items-center gap-8">
                  <span className={`text-body font-bold ${c.active ? "text-strong" : "text-mid-gray"}`}>{c.name}</span>
                  {!c.active && <Badge tone="warning">مخفي</Badge>}
                </span>
                <span className="text-body-sm text-charcoal">{c.address}</span>
                <a
                  href={c.map_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-fit items-center gap-4 text-caption font-semibold text-info underline-offset-4 hover:underline"
                >
                  المكان على الخريطة
                  <ExternalLink className="size-[12px]" aria-hidden />
                </a>
              </div>
              <div className="flex w-full shrink-0 items-center justify-end gap-4 sm:w-auto">
                <IconButton
                  label={c.active ? "إخفاء من الصفحة الرئيسية" : "إظهار في الصفحة الرئيسية"}
                  onClick={() => toggle.mutate(c)}
                  disabled={toggle.isPending && toggle.variables.id === c.id}
                >
                  {c.active ? <EyeOff className="size-[16px]" /> : <Eye className="size-[16px]" />}
                </IconButton>
                <IconButton label="تعديل" onClick={() => setEditing(c)}>
                  <Pencil className="size-[16px]" />
                </IconButton>
                <IconButton label="حذف" tone="danger" onClick={() => setDeleting(c)}>
                  <Trash2 className="size-[16px]" />
                </IconButton>
              </div>
            </li>
          ))}
        </ol>
      )}

      {editing && (
        <CenterEditor center={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={refresh} />
      )}

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await del.mutateAsync(deleting.id);
        }}
        title="حذف السنتر"
        message={
          !deleting
            ? ""
            : deleting.times > 0
              ? `«${deleting.name}» له مواعيد في الجدول (${deleting.times})، لذا لن يُحذف. احذف مواعيده أو انقلها إلى سنتر آخر أولًا، أو أخفِ السنتر بدلًا من حذفه.`
              : `حذف «${deleting.name}» وصورته؟ لا يمكن التراجع. لإبعاده مؤقتًا، استخدم الإخفاء.`
        }
        confirmLabel="حذف"
        danger
      />
    </div>
  );
}

const FIELDS = ["name", "address", "map_url"];

function CenterEditor({ center, onClose, onSaved }: { center: CenterAdmin | null; onClose: () => void; onSaved: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<CenterFields>(center ? fieldsOf(center) : { name: "", address: "", map_url: "", active: true });
  const [picked, setPicked] = useState<Framed | null>(null);
  const [dropPhoto, setDropPhoto] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const file = useRef<HTMLInputElement>(null);
  const current = center && !dropPhoto ? photoPath(center) : null;
  /** The center as this form knows it: what the server compares an edit with. */
  const seen = useRef(center && fieldsOf(center));

  const set = <K extends keyof CenterFields>(key: K, value: CenterFields[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((x) => ({ ...x, [key]: "" }));
  };

  const save = useMutation({
    mutationFn: async () => {
      const photo = picked && (await framedJpeg(picked));
      const saved = center ? await updateCenter(center.id, { ...form, seen: seen.current! }) : await createCenter(form);
      // The center is saved now: a photo that fails must not look like a failed
      // save, or pressing the button again would add it twice.
      try {
        if (photo) await uploadCenterPhoto(saved.id, photo);
        else if (dropPhoto && saved.photo_version != null) await deleteCenterPhoto(saved.id);
        return { photoError: null as unknown };
      } catch (photoError) {
        return { photoError };
      }
    },
    onSuccess: ({ photoError }) => {
      onSaved();
      if (photoError) {
        toast.error(`تم حفظ البيانات، لكن تعذّر حفظ الصورة: ${errorMessage(photoError, "حدث خطأ")}. حاول مرة أخرى من التعديل`);
      } else {
        toast.success(center ? "تم حفظ التعديل" : "تمت إضافة السنتر");
      }
      onClose();
    },
    onError: async (e) => {
      const errs = e instanceof ApiError ? e.errors : {};
      if (center && e instanceof ApiError && e.status === 409) {
        // A colleague was here first. What is typed stays, and saving again is a choice.
        onSaved();
        const now = await qc.fetchQuery({ queryKey: KEY, queryFn: listCenters }).catch(() => null);
        const fresh = now?.find((c) => c.id === center.id);
        if (fresh) seen.current = fieldsOf(fresh);
      }
      if (FIELDS.some((k) => errs[k])) setErrors(errs);
      else toast.error(errorMessage(e, "تعذّر الحفظ"));
    },
  });

  function submit() {
    if (save.isPending) return;
    const missing: Record<string, string> = {};
    if (!form.name.trim()) missing.name = "اكتب اسم السنتر";
    if (!form.address.trim()) missing.address = "اكتب العنوان";
    if (!form.map_url.trim()) missing.map_url = "ألصق رابط المكان من خرائط جوجل";
    setErrors(missing);
    if (!Object.keys(missing).length) save.mutate();
  }

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={center ? `تعديل «${center.name}»` : "إضافة سنتر"}
      footer={
        <>
          <Button loading={save.isPending} onClick={submit}>
            {center ? "حفظ" : "إضافة"}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={save.isPending}>
            إلغاء
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-24 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="mx-auto flex w-full max-w-[280px] shrink-0 flex-col gap-12 sm:mx-0">
          {picked ? (
            <PhotoFramer value={picked} onChange={setPicked} />
          ) : (
            <button
              type="button"
              onClick={() => file.current?.click()}
              aria-label={current ? "تغيير الصورة" : "اختيار صورة"}
              className={`block aspect-[4/3] w-full overflow-hidden rounded-[16px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/50 ${
                current ? "" : "border border-dashed border-accent-line bg-soft-white hover:border-brand"
              }`}
            >
              {current ? (
                <AuthedImage path={current} version={center?.photo_version} className="size-full object-cover" />
              ) : (
                <span className="flex size-full flex-col items-center justify-center gap-6 px-16 text-center">
                  <ImagePlus className="size-[28px] text-brand" />
                  <span className="text-body-sm font-semibold text-charcoal">صورة السنتر (اختياري)</span>
                  <span className="text-caption text-mid-gray">بدون صورة تظهر خريطة مرسومة</span>
                </span>
              )}
            </button>
          )}
          {picked && <p className="text-center text-caption text-mid-gray">اسحب الصورة لضبط الجزء الظاهر</p>}
          {(picked || current) && (
            <div className="flex flex-wrap gap-8">
              <Button type="button" variant="outline" className="flex-1" onClick={() => file.current?.click()}>
                <ImagePlus className="size-[16px]" />
                تغيير
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setPicked(null);
                  setDropPhoto(true);
                }}
              >
                <Trash2 className="size-[16px]" />
                إزالة
              </Button>
            </div>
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
                setPicked(await framePicture(f, CENTER_PHOTO));
              } catch {
                toast.error("تعذّر قراءة الصورة. استخدم صورة JPG أو PNG");
              }
            }}
          />
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-16">
          <Field
            id="center-name"
            label="اسم السنتر"
            value={form.name}
            maxLength={80}
            onChange={(e) => set("name", e.target.value)}
            error={errors.name || undefined}
          />
          <Field
            id="center-address"
            label="العنوان"
            placeholder="مثال: 12 شارع الجمهورية، الدور الثاني، المنصورة"
            value={form.address}
            maxLength={200}
            onChange={(e) => set("address", e.target.value)}
            error={errors.address || undefined}
          />
          <div className="flex flex-col gap-6">
            <Field
              id="center-map"
              label="رابط المكان على خرائط جوجل"
              dir="ltr"
              value={form.map_url}
              maxLength={4000}
              aria-invalid={errors.map_url ? true : undefined}
              onChange={(e) => set("map_url", e.target.value)}
            />
            {errors.map_url ? (
              <FieldError message={errors.map_url} />
            ) : (
              <p className="text-caption text-mid-gray">افتح المكان على خرائط جوجل، ثم اضغط «مشاركة»، وانسخ الرابط والصقه هنا.</p>
            )}
          </div>
          <div className="rounded-cards border border-fog p-16">
            <Switch checked={form.active} onChange={(v) => set("active", v)} label="ظاهر في الصفحة الرئيسية" />
          </div>
        </div>
      </form>
    </Modal>
  );
}
