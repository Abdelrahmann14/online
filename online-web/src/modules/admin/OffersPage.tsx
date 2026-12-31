import { useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  Button,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Loader,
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
import { AlertCircle, BookOpen, ImagePlus, Pencil, Plus, Search, Tag, Ticket, Trash2 } from "@/components/icons";
import { toJpeg } from "@/lib/image";
import { offerImageUrl } from "@/modules/student/catalog";
import { CourseCover } from "@/modules/student/CourseCard";
import { OfferCodesModal } from "./OfferCodesModal";
import { useAuth } from "@/auth/AuthContext";
import { errorMessage } from "@/lib/api";
import { useDebounced } from "@/lib/hooks";
import { formatMoney, formatNumber } from "@/lib/format";
import {
  createOffer,
  deleteOffer,
  deleteOfferImage,
  getOffer,
  listCourses,
  listGrades,
  listLectures,
  listOffers,
  updateOffer,
  uploadOfferImage,
  type OfferBody,
} from "./api";
import type { OfferSummary } from "./types";

export function OffersPage() {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const debouncedQ = useDebounced(q);
  const [gradeId, setGradeId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const gradesQ = useQuery({ queryKey: ["grades"], queryFn: () => listGrades(false) });
  const gradeFilterOptions: Option[] = useMemo(
    () => [{ value: "", label: "كل الصفوف" }, ...(gradesQ.data ?? []).map((g) => ({ value: g.id, label: g.label_ar }))],
    [gradesQ.data],
  );
  const [editing, setEditing] = useState<OfferSummary | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState<OfferSummary | null>(null);
  const [codesFor, setCodesFor] = useState<OfferSummary | null>(null);
  const canCodes = hasPermission("read:vouchers");

  const offersQ = useQuery({
    queryKey: ["offers", { q: debouncedQ, gradeId, status, page, size }],
    queryFn: () => listOffers({ q: debouncedQ, grade_id: gradeId ?? undefined, status: status ?? undefined, page, size }),
    placeholderData: keepPreviousData,
  });
  // After deleting the last row of the last page, step back to the last existing page.
  const totalPages = offersQ.data?.total_pages;
  useEffect(() => {
    if (totalPages != null && !offersQ.isPlaceholderData && page > Math.max(0, totalPages - 1)) setPage(Math.max(0, totalPages - 1));
  }, [totalPages, page, offersQ.isPlaceholderData]);
  const filtering = !!(q.trim() || gradeId || status);

  const del = useMutation({
    mutationFn: (id: string) => deleteOffer(id),
    onSuccess: () => {
      toast.success("تم حذف العرض");
      qc.invalidateQueries({ queryKey: ["offers"] });
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر حذف العرض")),
  });

  const canCreate = hasPermission("create:offers");
  const openCreate = () => { setEditing(null); setModalOpen(true); };

  const columns: Column<OfferSummary>[] = [
    {
      header: "الاسم",
      cell: (o) => (
        <span className="flex items-center gap-10">
          <CourseCover
            src={offerImageUrl(o.id, o.image_version)}
            name={o.name}
            className="aspect-[4/3] w-[56px] shrink-0 rounded-[8px] [&>svg]:size-[16px] [&>span]:!text-[1.6rem]"
          />
          <span className="font-semibold text-strong">{o.name}</span>
        </span>
      ),
    },
    { header: "الصف", cell: (o) => o.grade_label ?? "-" },
    {
      header: "السعر",
      cell: (o) =>
        o.discount && o.discount > 0 ? (
          <span className="flex flex-col leading-tight">
            <span className="font-numeric font-semibold text-money">{formatMoney(Math.max(0, o.price - o.discount))}</span>
            <span className="text-caption text-mid-gray">
              <s className="font-numeric">{formatMoney(o.price)}</s> · خصم <bdi className="font-numeric">{formatMoney(o.discount)}</bdi>
            </span>
          </span>
        ) : (
          <span className="font-numeric font-semibold text-money">{formatMoney(o.price)}</span>
        ),
    },
    { header: "المحاضرات", cell: (o) => <span className="font-numeric">{o.lecture_count}</span> },
    {
      header: "الأكواد",
      cell: (o) =>
        o.codes_total ? (
          <span className="text-body-sm text-charcoal">
            <bdi className="font-numeric font-semibold text-strong">{o.codes_unused ?? 0}</bdi> متاح من <bdi className="font-numeric">{o.codes_total}</bdi>
          </span>
        ) : (
          <span className="text-caption text-mid-gray">لا توجد</span>
        ),
    },
    { header: "الحالة", cell: (o) => <StatusBadge status={o.status} /> },
    {
      header: "",
      cell: (o) => (
        <div className="flex items-center gap-4">
          {canCodes && (
            <Button variant="ghost" className="px-10 py-6" onClick={() => setCodesFor(o)}>
              <Ticket className="size-[16px]" />
              الأكواد
            </Button>
          )}
          {hasPermission("update:offers") && (
            <IconButton label="تعديل" onClick={() => { setEditing(o); setModalOpen(true); }}>
              <Pencil className="size-[16px]" />
            </IconButton>
          )}
          {hasPermission("delete:offers") && (
            <IconButton label="حذف" tone="danger" onClick={() => setConfirmDel(o)}>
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
        title="العروض"
        actions={
          canCreate && (
            <Button onClick={openCreate}>
              <Plus className="size-[16px]" />
              عرض جديد
            </Button>
          )
        }
      />

      <div className="flex flex-wrap items-end gap-12">
        <SearchInput
          label="بحث"
          value={q}
          onChange={(v) => { setQ(v); setPage(0); }}
          placeholder="اسم العرض"
          className="w-full sm:w-[18rem]"
        />
        <div className="w-full sm:w-[13rem]">
          <Select label="الصف" value={gradeId} onChange={(v) => { setGradeId(v || null); setPage(0); }} options={gradeFilterOptions} placeholder="كل الصفوف" />
        </div>
        <div className="w-full sm:w-[11rem]">
          <Select label="الحالة" value={status} onChange={(v) => { setStatus(v || null); setPage(0); }}
            options={[{ value: "", label: "الكل" }, { value: "active", label: "مفعّل" }, { value: "inactive", label: "موقوف" }]} placeholder="الكل" />
        </div>
        {filtering && (
          <Button variant="ghost" onClick={() => { setQ(""); setGradeId(null); setStatus(null); setPage(0); }}>
            مسح الفلاتر
          </Button>
        )}
      </div>

      {offersQ.isError ? (
        <ErrorState message="تعذّر تحميل العروض" error={offersQ.error} onRetry={() => offersQ.refetch()} />
      ) : (
        <div>
          <TableBar label="عدد العروض" total={offersQ.data?.total_elements ?? 0} size={size} onSize={(s) => { setSize(s); setPage(0); }} />
          <Table
            columns={columns}
            rows={offersQ.data?.content ?? []}
            keyOf={(o) => o.id}
            loading={offersQ.isLoading}
            empty={
              filtering ? (
                <EmptyState icon={Search} title="لا توجد عروض مطابقة للفلاتر" hint="جرّب كلمة أخرى أو امسح الفلاتر." />
              ) : (
                <EmptyState
                  icon={Tag}
                  title="لا توجد عروض بعد"
                  action={
                    canCreate && (
                      <Button onClick={openCreate}>
                        <Plus className="size-[16px]" />
                        عرض جديد
                      </Button>
                    )
                  }
                />
              )
            }
          />
          <Pagination page={offersQ.data?.number ?? 0} totalPages={offersQ.data?.total_pages ?? 0} onPage={setPage} />
        </div>
      )}

      {modalOpen && <OfferModal offerId={editing?.id ?? null} codesLeft={editing?.codes_unused ?? 0} buyers={editing?.buyers ?? 0} onClose={() => setModalOpen(false)} />}
      {codesFor && <OfferCodesModal offer={codesFor} onClose={() => setCodesFor(null)} />}
      <ConfirmDialog
        open={confirmDel != null}
        onClose={() => setConfirmDel(null)}
        onConfirm={() => del.mutateAsync(confirmDel!.id)}
        title="حذف العرض"
        message={`حذف «${confirmDel?.name}»؟ لا يمكن التراجع.`}
        confirmLabel="حذف"
        danger
      />
    </div>
  );
}

const EMPTY: OfferBody = { name: "", brief: "", grade_id: "", price: 0, discount: null, slug: "", status: "active", lecture_ids: [] };

function OfferModal({
  offerId,
  codesLeft,
  buyers,
  onClose,
}: {
  offerId: string | null;
  codesLeft: number;
  /** Students who used one of its codes: they see whatever is in it. */
  buyers: number;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const isEdit = offerId != null;
  const [form, setForm] = useState<OfferBody>(EMPTY);
  // Cover picked in this modal (uploaded after save) / existing cover to remove.
  const [cover, setCover] = useState<Blob | null>(null);
  const [dropCover, setDropCover] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const detailQ = useQuery({ queryKey: ["offer", offerId], queryFn: () => getOffer(offerId!), enabled: isEdit });
  const gradesQ = useQuery({ queryKey: ["grades"], queryFn: () => listGrades(false) });
  const gradeOptions: Option[] = useMemo(() => (gradesQ.data ?? []).map((g) => ({ value: g.id, label: g.label_ar })), [gradesQ.data]);

  useEffect(() => {
    if (detailQ.data) {
      const d = detailQ.data;
      setForm({ name: d.name, brief: d.brief ?? "", grade_id: d.grade_id, price: d.price, discount: d.discount, slug: d.slug, status: d.status, lecture_ids: d.lecture_ids });
    }
  }, [detailQ.data]);

  useEffect(() => {
    if (!cover) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(cover);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [cover]);

  const currentCover = isEdit && !dropCover ? offerImageUrl(offerId!, detailQ.data?.image_version) : null;
  const shownCover = preview ?? currentCover;

  const save = useMutation({
    mutationFn: async () => {
      const saved = isEdit ? await updateOffer(offerId!, form) : await createOffer(form);
      // The offer exists now: a picture failure must not look like a failed save
      // (pressing "إنشاء" again would create a duplicate offer).
      try {
        if (cover) await uploadOfferImage(saved.id, cover);
        else if (dropCover && detailQ.data?.image_version != null) await deleteOfferImage(saved.id);
        return { id: saved.id, imageError: null as unknown };
      } catch (imageError) {
        return { id: saved.id, imageError };
      }
    },
    onSuccess: ({ id, imageError }) => {
      qc.invalidateQueries({ queryKey: ["offers"] });
      qc.invalidateQueries({ queryKey: ["offer", id] });
      qc.invalidateQueries({ queryKey: ["member-lectures"] }); // its buyers' lectures changed with it
      if (imageError) {
        const why = errorMessage(imageError, "حدث خطأ أثناء الرفع");
        toast.error(`${isEdit ? "تم حفظ العرض" : "تم إنشاء العرض"}، لكن تعذّر حفظ الصورة: ${why}. حاول مرة أخرى من تعديل العرض`);
      } else {
        toast.success(isEdit ? "تم الحفظ" : "تم إنشاء العرض");
      }
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر حفظ العرض")),
  });

  const discountError =
    form.discount == null ? undefined : form.discount < 0 ? "لا يمكن أن يكون الخصم سالبًا" : form.discount > form.price ? "الخصم أكبر من سعر العرض" : undefined;

  function toggleLecture(id: string) {
    setForm((f) => ({ ...f, lecture_ids: f.lecture_ids.includes(id) ? f.lecture_ids.filter((x) => x !== id) : [...f.lecture_ids, id] }));
  }

  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={isEdit ? "تعديل عرض" : "عرض جديد"}
      footer={
        <>
          <Button loading={save.isPending} disabled={!form.name.trim() || !form.grade_id || !!discountError} onClick={() => save.mutate()}>
            {isEdit ? "حفظ" : "إنشاء"}
          </Button>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
        </>
      }
    >
      {isEdit && detailQ.isLoading ? (
        <Loader />
      ) : isEdit && detailQ.isError ? (
        <ErrorState message="تعذّر تحميل العرض" error={detailQ.error} onRetry={() => detailQ.refetch()} />
      ) : (
        <div className="flex flex-col gap-16">
          <div className="flex flex-col gap-8">
            <span className="text-caption font-semibold text-charcoal">صورة العرض</span>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="group relative w-full max-w-[320px] overflow-hidden rounded-buttons border border-dashed border-accent-line text-start transition hover:border-brand"
            >
              {shownCover ? (
                <img src={shownCover} alt="" className="aspect-[4/3] w-full object-cover" />
              ) : (
                <span className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-6 bg-soft-white px-12 text-center text-mid-gray">
                  <ImagePlus className="size-[28px] text-brand" />
                  <span className="text-body-sm font-semibold text-charcoal">اختر صورة للعرض</span>
                  <span className="text-caption">صورة عرضها أكبر من طولها، ويُفضّل 1200×900</span>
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
                try {
                  setCover(await toJpeg(f, 1200, 900));
                  setDropCover(false);
                } catch {
                  toast.error("تعذّر قراءة الصورة. استخدم صورة JPG أو PNG");
                }
              }}
            />
          </div>
          <div className="grid grid-cols-1 gap-16 sm:grid-cols-2">
            <Field label="اسم العرض" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
            <Select label="الصف" value={form.grade_id || null} onChange={(v) => setForm((f) => ({ ...f, grade_id: v ?? "", lecture_ids: [] }))} options={gradeOptions} />
            <Field label="السعر" type="number" dir="ltr" value={String(form.price)} onChange={(e) => setForm((f) => ({ ...f, price: Number(e.target.value) || 0 }))} />
            <div className="flex flex-col gap-6">
              <Field
                label="الخصم بالجنيه (اختياري)"
                type="number"
                dir="ltr"
                value={form.discount != null ? String(form.discount) : ""}
                error={discountError}
                onChange={(e) => setForm((f) => ({ ...f, discount: e.target.value === "" ? null : Number(e.target.value) }))}
              />
              {!discountError && !!form.discount && (
                <p className="text-caption text-mid-gray">
                  سيدفع الطالب <bdi className="font-numeric font-semibold text-money">{formatMoney(Math.max(0, form.price - form.discount))}</bdi>
                </p>
              )}
            </div>
            <Select label="الحالة" value={form.status ?? "active"} onChange={(v) => setForm((f) => ({ ...f, status: v ?? "active" }))} options={[{ value: "active", label: "مفعّل" }, { value: "inactive", label: "موقوف" }]} />
          </div>
          <Field label="نبذة" value={form.brief ?? ""} onChange={(e) => setForm((f) => ({ ...f, brief: e.target.value }))} />

          <div className="flex flex-col gap-8">
            <span className="text-caption font-semibold text-charcoal">المحاضرات المضمّنة في الباقة</span>
            {buyers + codesLeft > 0 && (
              <p className="flex items-start gap-8 rounded-buttons bg-gold-soft px-12 py-10 text-body-sm text-gold-fg">
                <AlertCircle className="mt-[2px] size-[16px] shrink-0" aria-hidden />
                <span>
                  يسري التعديل فور الحفظ على كل من لديه العرض: المحاضرة التي تضيفها تُفتح له، والتي تزيلها تُغلق عنده، إلا إذا حصل عليها بطريقة
                  أخرى. عدد المشترين: <bdi className="font-numeric font-semibold">{formatNumber(buyers)}</bdi>، والأكواد التي لم تُستخدم بعد:{" "}
                  <bdi className="font-numeric font-semibold">{formatNumber(codesLeft)}</bdi>.
                </span>
              </p>
            )}
            {!form.grade_id ? (
              <p className="text-caption text-mid-gray">اختر الصف أولًا لعرض محاضراته.</p>
            ) : (
              <BundleEditor gradeId={form.grade_id} saved={detailQ.data?.lecture_ids ?? []} selected={form.lecture_ids} onToggle={toggleLecture} />
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

/** The grade's online lectures. Center ones are free for everyone, so they are not for sale in an offer:
 *  only those `saved` in it already (older offers) are listed, to be taken out. */
function BundleEditor({ gradeId, saved, selected, onToggle }: { gradeId: string; saved: string[]; selected: string[]; onToggle: (id: string) => void }) {
  const coursesQ = useQuery({ queryKey: ["courses", { grade_id: gradeId, all: true }], queryFn: () => listCourses({ grade_id: gradeId, size: 200 }) });
  if (coursesQ.isLoading) return <Loader />;
  if (coursesQ.isError) return <ErrorState message="تعذّر تحميل الكورسات" error={coursesQ.error} onRetry={() => coursesQ.refetch()} />;
  const courses = (coursesQ.data?.content ?? []).filter((c) => c.type !== "center" || saved.length > 0);
  if (courses.length === 0) {
    return <EmptyState compact icon={BookOpen} title="لا توجد كورسات أونلاين لهذا الصف" hint="أضف كورسات ومحاضرات لهذا الصف من صفحة الكورسات." />;
  }
  return (
    <div className="flex flex-col gap-12">
      {courses.map((c) => (
        <CourseLectures key={c.id} courseId={c.id} courseName={c.name} only={c.type === "center" ? saved : null} selected={selected} onToggle={onToggle} />
      ))}
    </div>
  );
}

function CourseLectures({
  courseId,
  courseName,
  only,
  selected,
  onToggle,
}: {
  courseId: string;
  courseName: string;
  /** List just these lectures (null = all). */
  only: string[] | null;
  selected: string[];
  onToggle: (id: string) => void;
}) {
  const lecturesQ = useQuery({ queryKey: ["lectures", courseId], queryFn: () => listLectures(courseId) });
  if (lecturesQ.isLoading) return <Loader />;
  if (lecturesQ.isError) {
    return <ErrorState message={`تعذّر تحميل محاضرات «${courseName}»`} error={lecturesQ.error} onRetry={() => lecturesQ.refetch()} />;
  }
  const lectures = (lecturesQ.data ?? []).filter((l) => !only || only.includes(l.id));
  if (lectures.length === 0) return null;
  return (
    <div className="rounded-buttons border border-fog p-12">
      <p className="mb-8 flex items-center gap-6 text-caption font-semibold text-mid-gray">
        <BookOpen className="size-[14px] shrink-0" />
        {courseName}
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {lectures.map((l) => (
          <Checkbox key={l.id} checked={selected.includes(l.id)} onChange={() => onToggle(l.id)}>
            {l.name}
          </Checkbox>
        ))}
      </div>
    </div>
  );
}
