import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  ActiveToggle,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  FloatField,
  IconButton,
  Modal,
  PageHeader,
  Pagination,
  SearchInput,
  Select,
  StatusBadge,
  Table,
  TableBar,
  type Column,
} from "@/components/ui";
import { ChevronLeft, Layers, Pencil, Plus, Search, Trash2 } from "@/components/icons";
import { useAuth } from "@/auth/AuthContext";
import { errorMessage } from "@/lib/api";
import { asciiDigits } from "@/modules/auth/dynamicFields";
import { formatMoney } from "@/lib/format";
import { useClientPaging } from "@/lib/hooks";
import {
  createLecture,
  deleteLecture,
  getCourse,
  listLectures,
  setLectureStatus,
  updateLecture,
  type LectureBody,
} from "./api";
import type { Lecture } from "./types";

export function CourseLecturesPage() {
  const { courseId = "" } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const [editing, setEditing] = useState<Lecture | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState<Lecture | null>(null);
  // A course holds a handful of lectures: filtering happens here, no round-trip.
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [price, setPrice] = useState<string | null>(null);
  const [content, setContent] = useState<string | null>(null);

  const courseQ = useQuery({ queryKey: ["course", courseId], queryFn: () => getCourse(courseId) });
  const lecturesQ = useQuery({ queryKey: ["lectures", courseId], queryFn: () => listLectures(courseId) });

  const del = useMutation({
    mutationFn: (id: string) => deleteLecture(id),
    onSuccess: () => {
      toast.success("تم حذف المحاضرة");
      qc.invalidateQueries({ queryKey: ["lectures", courseId] });
      // Course rows show a lecture count.
      qc.invalidateQueries({ queryKey: ["courses"] });
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر حذف المحاضرة")),
  });

  const toggle = useMutation({
    mutationFn: (l: Lecture) => setLectureStatus(l.id, l.status === "active" ? "inactive" : "active"),
    onSuccess: (saved) => {
      toast.success(saved.status === "active" ? "تم تفعيل المحاضرة" : "تم إيقاف المحاضرة");
      qc.invalidateQueries({ queryKey: ["lectures", courseId] });
      qc.invalidateQueries({ queryKey: ["lecture", saved.id] });
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر تغيير حالة المحاضرة")),
  });

  // Center lectures are free for everyone, whatever price is stored with them.
  const center = courseQ.data?.type === "center";
  const filtering = !!(q.trim() || status || price || content);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (lecturesQ.data ?? []).filter(
      (l) =>
        (!needle || l.name.toLowerCase().includes(needle)) &&
        (!status || l.status === status) &&
        (!price || (price === "free" ? l.price === 0 : l.price > 0)) &&
        (!content || (content === "empty" ? l.item_count === 0 : l.item_count > 0)),
    );
  }, [lecturesQ.data, q, status, price, content]);
  const paging = useClientPaging(rows);
  const clearFilters = () => { setQ(""); setStatus(null); setPrice(null); setContent(null); };

  const canCreate = hasPermission("create:course:lectures");
  const canUpdate = hasPermission("update:course:lectures");
  const openCreate = () => { setEditing(null); setModalOpen(true); };

  const columns: Column<Lecture>[] = [
    { header: "الاسم", cell: (l) => <span className="font-semibold text-strong">{l.name}</span> },
    {
      header: "السعر",
      cell: (l) =>
        center || l.price === 0 ? (
          <span className="font-semibold text-money">مجانية</span>
        ) : (
          <span className="whitespace-nowrap font-numeric font-semibold text-money">{formatMoney(l.price)}</span>
        ),
    },
    { header: "العناصر", cell: (l) => <span className="font-numeric">{l.item_count}</span> },
    {
      header: "الحالة",
      cell: (l) =>
        canUpdate ? (
          <ActiveToggle
            active={l.status === "active"}
            label={l.status === "active" ? "إيقاف المحاضرة" : "تفعيل المحاضرة"}
            busy={toggle.isPending && toggle.variables?.id === l.id}
            onToggle={() => toggle.mutate(l)}
            showState
          />
        ) : (
          <StatusBadge status={l.status} />
        ),
    },
    {
      header: "",
      cell: (l) => (
        <div className="flex items-center gap-4">
          {canUpdate && (
            <IconButton label="تعديل" onClick={() => { setEditing(l); setModalOpen(true); }}>
              <Pencil className="size-[16px]" />
            </IconButton>
          )}
          {hasPermission("delete:course:lectures") && (
            <IconButton label="حذف" tone="danger" onClick={() => setConfirmDel(l)}>
              <Trash2 className="size-[16px]" />
            </IconButton>
          )}
          <ChevronLeft className="size-[16px] shrink-0 text-mid-gray" aria-hidden />
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-24">
      <PageHeader
        back={{ to: "/admin/courses", label: "الكورسات" }}
        title={courseQ.data?.name ?? "المحاضرات"}
        actions={
          canCreate && courseQ.data && (
            <Button onClick={openCreate}>
              <Plus className="size-[16px]" />
              محاضرة جديدة
            </Button>
          )
        }
      />

      <div className="flex flex-wrap items-end gap-12">
        <SearchInput label="بحث" value={q} onChange={setQ} placeholder="اسم المحاضرة" className="w-full sm:w-[18rem]" />
        <div className="w-full sm:w-[10rem]">
          <Select label="الحالة" value={status} onChange={(v) => setStatus(v || null)}
            options={[{ value: "", label: "الكل" }, { value: "active", label: "مفعّل" }, { value: "inactive", label: "موقوف" }]} placeholder="الكل" />
        </div>
        {!center && (
          <div className="w-full sm:w-[10rem]">
            <Select label="السعر" value={price} onChange={(v) => setPrice(v || null)}
              options={[{ value: "", label: "الكل" }, { value: "free", label: "مجانية" }, { value: "paid", label: "مدفوعة" }]} placeholder="الكل" />
          </div>
        )}
        <div className="w-full sm:w-[10rem]">
          <Select label="المحتوى" value={content} onChange={(v) => setContent(v || null)}
            options={[{ value: "", label: "الكل" }, { value: "filled", label: "تحتوي على عناصر" }, { value: "empty", label: "فارغة" }]} placeholder="الكل" />
        </div>
        {filtering && (
          <Button variant="ghost" onClick={clearFilters}>
            مسح الفلاتر
          </Button>
        )}
      </div>

      {lecturesQ.isError || courseQ.isError ? (
        <ErrorState
          message="تعذّر تحميل المحاضرات"
          error={lecturesQ.error ?? courseQ.error}
          onRetry={() => { lecturesQ.refetch(); courseQ.refetch(); }}
        />
      ) : (
        <div>
        <TableBar label="عدد المحاضرات" total={paging.total} size={paging.size} onSize={paging.setSize} />
        <Table
          columns={columns}
          rows={paging.pageRows}
          keyOf={(l) => l.id}
          loading={lecturesQ.isLoading}
          onRowClick={(l) => nav(`/admin/courses/${courseId}/lectures/${l.id}`)}
          empty={
            filtering ? (
              <EmptyState
                icon={Search}
                title="لا توجد محاضرات مطابقة"
                hint="جرّب كلمة أخرى أو امسح الفلاتر."
                action={<Button variant="outline" onClick={clearFilters}>مسح الفلاتر</Button>}
              />
            ) : (
            <EmptyState
              icon={Layers}
              title="لا توجد محاضرات بعد"
              action={
                canCreate && (
                  <Button onClick={openCreate}>
                    <Plus className="size-[16px]" />
                    محاضرة جديدة
                  </Button>
                )
              }
            />
            )
          }
        />
        <Pagination page={paging.page} totalPages={paging.totalPages} onPage={paging.setPage} />
        </div>
      )}

      <LectureModal open={modalOpen} courseId={courseId} center={center} lecture={editing} onClose={() => setModalOpen(false)} />
      <ConfirmDialog
        open={confirmDel != null}
        onClose={() => setConfirmDel(null)}
        onConfirm={() => del.mutateAsync(confirmDel!.id)}
        title="حذف المحاضرة"
        message={`حذف «${confirmDel?.name}» وكل محتواها وملفاتها؟ لا يمكن التراجع.`}
        confirmLabel="حذف"
        danger
      />
    </div>
  );
}

/** A price as typed ("50", "٧٥", "12.5"), or null when it is not one. Empty = free. */
function priceOf(typed: string): number | null {
  const s = asciiDigits(typed).replace(/[٫,]/g, ".").trim();
  if (s === "") return 0;
  return /^\d{1,8}(\.\d{1,2})?$/.test(s) ? Number(s) : null;
}

function LectureModal({ open, courseId, center, lecture, onClose }: { open: boolean; courseId: string; center: boolean; lecture: Lecture | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: "", description: "", price: "", status: "active" });
  const price = center ? (lecture?.price ?? 0) : priceOf(form.price);

  useEffect(() => {
    if (open) {
      setForm(
        lecture
          ? { name: lecture.name, description: lecture.description ?? "", price: String(lecture.price), status: lecture.status }
          : { name: "", description: "", price: "", status: "active" },
      );
    }
  }, [open, lecture]);

  const save = useMutation({
    // Status is toggled from the table row on edit; omit it so the full PUT leaves it unchanged.
    mutationFn: () => {
      const body: LectureBody = { ...form, name: form.name.trim(), price: price ?? 0 };
      return lecture ? updateLecture(lecture.id, { ...body, status: undefined }) : createLecture(courseId, body);
    },
    onSuccess: () => {
      toast.success(lecture ? "تم الحفظ" : "تم إنشاء المحاضرة");
      qc.invalidateQueries({ queryKey: ["lectures", courseId] });
      if (lecture) qc.invalidateQueries({ queryKey: ["lecture", lecture.id] });
      else qc.invalidateQueries({ queryKey: ["courses"] });
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر حفظ المحاضرة")),
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={lecture ? "تعديل محاضرة" : "محاضرة جديدة"}
      footer={
        <>
          <Button loading={save.isPending} disabled={!form.name.trim() || price == null} onClick={() => save.mutate()}>
            {lecture ? "حفظ" : "إنشاء"}
          </Button>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
        </>
      }
    >
      <div className="flex flex-col gap-16">
        <Field label="اسم المحاضرة" name="lecture-name" maxLength={190} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
        <FloatField label="وصف المحاضرة (اختياري)" htmlFor="lecture-description">
          <textarea
            id="lecture-description"
            placeholder=" "
            rows={3}
            maxLength={1000}
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            className="field-box min-h-[90px] resize-y"
          />
        </FloatField>
        <div className={`grid grid-cols-1 gap-16 ${lecture || center ? "" : "sm:grid-cols-2"}`}>
          {!center && (
            <Field
              label="السعر (ج.م.)"
              name="lecture-price"
              inputMode="decimal"
              dir="ltr"
              maxLength={11}
              placeholder="0 = مجانية"
              value={form.price}
              error={price == null ? "اكتب السعر رقمًا، مثل 50 أو 12.50" : undefined}
              onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
            />
          )}
          {!lecture && (
            <Select label="الحالة" value={form.status ?? "active"} onChange={(v) => setForm((f) => ({ ...f, status: v ?? "active" }))}
              options={[{ value: "active", label: "مفعّل" }, { value: "inactive", label: "موقوف" }]} />
          )}
        </div>
        {center && <p className="text-caption text-mid-gray">محاضرات كورسات السنتر مجانية لكل طلاب الصف، لذا ليس لها سعر.</p>}
      </div>
    </Modal>
  );
}
