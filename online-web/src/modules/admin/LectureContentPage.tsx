import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  ActiveToggle,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  FieldError,
  FloatField,
  IconButton,
  Loader,
  Modal,
  PageHeader,
  Select,
} from "@/components/ui";
import {
  ChevronLeft,
  GripVertical,
  Play,
  Download,
  Eye,
  FileQuestion,
  FileText,
  Pencil,
  Plus,
  Trash2,
  Video as VideoIcon,
} from "@/components/icons";
import { useAuth } from "@/auth/AuthContext";
import { ApiError, errorMessage } from "@/lib/api";
import { downloadFile } from "@/lib/download";
import { youtubeId, youtubeThumb, youtubeWatchUrl } from "@/lib/youtube";
import { loadYouTubeApi } from "@/modules/student/VideoPlayer";
import { asciiDigits } from "@/modules/auth/dynamicFields";
import { FilePreview, MaterialTypeIcon } from "@/components/FilePreview";
import { KIND_LABEL, extensionOf, fileKind, formatBytes } from "@/lib/fileKind";
import { formatDateTime } from "@/lib/format";
import { DateTimeField } from "./DateTimeField";
import {
  createItem,
  deleteItem,
  deleteMaterial,
  getLecture,
  listItems,
  listMaterials,
  reorderItems,
  setItemPublished,
  updateItem,
  uploadMaterial,
} from "./api";
import type { AnswersMode, Item, ResultMode } from "./types";

/** Round pill used for the page's three actions. */
const pillBtn = "!rounded-pills";

export function LectureContentPage() {
  const { courseId = "", lectureId = "" } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const [itemModal, setItemModal] = useState(false);
  const [editItem, setEditItem] = useState<Item | null>(null);
  const [materialModal, setMaterialModal] = useState(false);
  const [confirmDel, setConfirmDel] = useState<Item | null>(null);
  const [confirmMatDel, setConfirmMatDel] = useState<{ id: string; title: string } | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ id: string; title: string } | null>(null);
  const [fileIndex, setFileIndex] = useState<number | null>(null);

  const lectureQ = useQuery({ queryKey: ["lecture", lectureId], queryFn: () => getLecture(lectureId) });
  const itemsQ = useQuery({ queryKey: ["items", lectureId], queryFn: () => listItems(lectureId) });
  const materialsQ = useQuery({ queryKey: ["materials", lectureId], queryFn: () => listMaterials(lectureId) });

  // Optimistic: the dropped order shows at once; a failure snaps back.
  const reorder = useMutation({
    // One after the other: sent together, the older order could be saved last.
    scope: { id: `reorder-items-${lectureId}` },
    mutationFn: (ids: string[]) => reorderItems(lectureId, ids),
    onMutate: async (ids) => {
      const key = ["items", lectureId];
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<Item[]>(key);
      if (prev) {
        const byId = new Map(prev.map((i) => [i.id, i]));
        qc.setQueryData(key, ids.map((id) => byId.get(id)).filter(Boolean));
      }
      return { prev };
    },
    onError: (e, _ids, ctx) => {
      if (ctx?.prev) qc.setQueryData(["items", lectureId], ctx.prev);
      toast.error(errorMessage(e, "تعذّر إعادة الترتيب"));
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["items", lectureId] }),
  });

  const del = useMutation({
    mutationFn: (id: string) => deleteItem(id),
    onSuccess: () => {
      toast.success("تم حذف العنصر");
      qc.invalidateQueries({ queryKey: ["items", lectureId] });
      // The lectures table counts each lecture's videos and exams.
      qc.invalidateQueries({ queryKey: ["lectures", courseId] });
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر حذف العنصر")),
  });

  const publish = useMutation({
    mutationFn: ({ item, published }: { item: Item; published: boolean }) => setItemPublished(item.id, published),
    onSuccess: (_d, { item, published }) => {
      toast.success(published ? `تم نشر «${itemTitle(item)}»` : `تم إلغاء نشر «${itemTitle(item)}»`);
      qc.invalidateQueries({ queryKey: ["items", lectureId] });
      qc.invalidateQueries({ queryKey: ["lectures", courseId] });
    },
    onError: (e, { published }) => toast.error(errorMessage(e, published ? "تعذّر نشر العنصر" : "تعذّر إلغاء نشر العنصر")),
  });
  /** Publish switch for one card; an exam without questions is refused
   *  here already (the server would answer 422 anyway). */
  const publishState = (item: Item) => (
    <PublishState
      item={item}
      busy={publish.isPending && publish.variables?.item.id === item.id}
      onToggle={
        canEdit
          ? () => {
              if (!item.published && item.type === "exam" && item.question_count === 0) {
                toast.error(NEEDS_QUESTION);
                return;
              }
              publish.mutate({ item, published: !item.published });
            }
          : undefined
      }
    />
  );

  const delMaterial = useMutation({
    mutationFn: (id: string) => deleteMaterial(id),
    onSuccess: () => {
      toast.success("تم حذف الملف");
      qc.invalidateQueries({ queryKey: ["materials", lectureId] });
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر حذف الملف")),
  });

  async function download(id: string, title: string) {
    setDownloadingId(id);
    try {
      await downloadFile(`/materials/${id}/download`, title);
    } catch (e) {
      toast.error(errorMessage(e, "تعذّر تنزيل الملف"));
    } finally {
      setDownloadingId(null);
    }
  }

  const canCreateItem = hasPermission("create:lecture:items");
  const canEdit = hasPermission("update:lecture:items");
  const canDelete = hasPermission("delete:lecture:items");
  const canReorder = hasPermission("reorder:lecture:items");
  const canQuestions = hasPermission("read:exams");
  const canUpload = hasPermission("create:lecture:materials");
  const canDeleteMat = hasPermission("delete:lecture:materials");
  const openCreateItem = () => { setEditItem(null); setItemModal(true); };
  const openEdit = (item: Item) => { setEditItem(item); setItemModal(true); };
  const items = itemsQ.data ?? [];
  // Videos and exams share one order: the path students walk, one step
  // unlocking the next (enforced by the server).
  const sort = useSortable(
    items.map((i) => i.id),
    (ids) => reorder.mutate(ids),
  );
  const byId = new Map(items.map((i) => [i.id, i]));
  const ordered = sort.order.map((id) => byId.get(id)!).filter(Boolean);
  const videoCount = items.filter((i) => i.type === "video").length;
  const draggable = canReorder && ordered.length > 1;
  const materials = materialsQ.data ?? [];
  const questionsPath = (item: Item) => `/admin/courses/${courseId}/lectures/${lectureId}/items/${item.id}/questions`;

  return (
    <div className="flex flex-col gap-24">
      <PageHeader
        back={{ to: `/admin/courses/${courseId}/lectures`, label: "المحاضرات" }}
        title={lectureQ.data?.name ?? "المحتوى"}
        actions={
          <>
            {canCreateItem && (
              <Button className={pillBtn} onClick={openCreateItem}>
                <Plus className="size-[16px]" />
                فيديو أو اختبار
              </Button>
            )}
            {canUpload && (
              <Button className={pillBtn} onClick={() => setMaterialModal(true)}>
                <Plus className="size-[16px]" />
                ملفات
              </Button>
            )}
          </>
        }
      />

      {itemsQ.isError || lectureQ.isError ? (
        <ErrorState
          message="تعذّر تحميل محتوى المحاضرة"
          error={itemsQ.error ?? lectureQ.error}
          onRetry={() => { itemsQ.refetch(); lectureQ.refetch(); }}
        />
      ) : (
        <>
          <Section
            title="الفيديوهات والاختبارات"
            count={ordered.length}
            hint={
              ordered.length > 1
                ? `يفتح الطالب الفيديوهات بأي ترتيب، لكن أي عنصر بعد اختبار لا يفتح إلا بعد حل الاختبار.${draggable ? " اسحب البطاقة من علامة ⋮⋮ لتغيير الترتيب." : ""}`
                : undefined
            }
          >
            {itemsQ.isLoading ? (
              <Loader />
            ) : ordered.length === 0 ? (
              <EmptyState compact icon={VideoIcon} title="لا توجد فيديوهات أو اختبارات بعد" hint={canCreateItem ? "أضف من زر «فيديو أو اختبار»." : undefined} />
            ) : (
              <>
                <p className="-mt-8 flex flex-wrap gap-8 text-caption text-mid-gray">
                  <span className="inline-flex items-center gap-4 rounded-pills bg-purple-haze px-10 py-4 font-semibold text-brand">
                    <VideoIcon className="size-[14px]" aria-hidden />
                    {videoCount} فيديو
                  </span>
                  <span className="inline-flex items-center gap-4 rounded-pills bg-purple-haze px-10 py-4 font-semibold text-brand">
                    <FileQuestion className="size-[14px]" aria-hidden />
                    {ordered.length - videoCount} اختبار
                  </span>
                </p>
                <CardGrid>
                  {ordered.map((item, i) =>
                    item.type === "video" ? (
                      <VideoCard
                        key={item.id}
                        item={item}
                        step={i + 1}
                        sort={draggable ? sort.bind(item.id) : undefined}
                        onPreview={() => item.video && setPreview({ id: item.video.external_ref, title: item.video.title })}
                        onEdit={canEdit ? () => openEdit(item) : undefined}
                        onDelete={canDelete ? () => setConfirmDel(item) : undefined}
                        state={publishState(item)}
                      />
                    ) : (
                      <ExamCard
                        key={item.id}
                        item={item}
                        step={i + 1}
                        sort={draggable ? sort.bind(item.id) : undefined}
                        onOpen={canQuestions ? () => nav(questionsPath(item)) : undefined}
                        onEdit={canEdit ? () => openEdit(item) : undefined}
                        onDelete={canDelete ? () => setConfirmDel(item) : undefined}
                        state={publishState(item)}
                      />
                    ),
                  )}
                </CardGrid>
              </>
            )}
          </Section>
        </>
      )}

      <Section title="الملفات" count={materials.length}>
        {materialsQ.isError ? (
          <ErrorState message="تعذّر تحميل الملفات" error={materialsQ.error} onRetry={() => materialsQ.refetch()} />
        ) : materialsQ.isLoading ? (
          <Loader />
        ) : materials.length === 0 ? (
          <EmptyState compact icon={FileText} title="لا توجد ملفات بعد" hint={canUpload ? "ارفع ملفًا للطلاب من زر «ملفات»." : undefined} />
        ) : (
          <CardGrid>
            {materials.map((m, i) => (
              <ContentCard
                key={m.id}
                icon={<MaterialTypeIcon mime={m.file_type} name={m.title} />}
                title={m.title}
                kind={[KIND_LABEL[fileKind(m.file_type, m.title)], formatBytes(m.size_bytes)].filter(Boolean).join(" · ")}
                onOpen={() => setFileIndex(i)}
                onDelete={canDeleteMat ? () => setConfirmMatDel({ id: m.id, title: m.title }) : undefined}
                footer={
                  <div className="flex gap-8">
                    <Button
                      variant="outline"
                      className={`${pillBtn} flex-1`}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        setFileIndex(i);
                      }}
                    >
                      <Eye className="size-[16px]" />
                      معاينة
                    </Button>
                    <Button
                      variant="outline"
                      className={`${pillBtn} !px-12`}
                      loading={downloadingId === m.id}
                      aria-label={`تنزيل ${m.title}`}
                      title="تنزيل"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        download(m.id, m.title);
                      }}
                    >
                      {downloadingId !== m.id && <Download className="size-[16px]" />}
                    </Button>
                  </div>
                }
              >
                <p className="line-clamp-3 whitespace-pre-line text-body-sm text-mid-gray [overflow-wrap:anywhere]">{m.description || "بدون وصف."}</p>
              </ContentCard>
            ))}
          </CardGrid>
        )}
      </Section>

      <ItemModal open={itemModal} courseId={courseId} lectureId={lectureId} item={editItem} onClose={() => setItemModal(false)} />
      <MaterialModal open={materialModal} lectureId={lectureId} onClose={() => setMaterialModal(false)} />
      <FilePreview files={materials} index={fileIndex} onIndexChange={setFileIndex} onClose={() => setFileIndex(null)} />
      <Modal open={preview != null} onClose={() => setPreview(null)} title={preview?.title ?? "معاينة"} wide>
        {preview && (
          <div className="overflow-hidden rounded-buttons bg-black">
            <iframe
              className="aspect-video w-full"
              src={`https://www.youtube-nocookie.com/embed/${preview.id}?rel=0&modestbranding=1&autoplay=1`}
              title={preview.title}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
            />
          </div>
        )}
      </Modal>
      <ConfirmDialog
        open={confirmDel != null}
        onClose={() => setConfirmDel(null)}
        onConfirm={() => del.mutateAsync(confirmDel!.id)}
        title={confirmDel?.type === "exam" ? "حذف الاختبار" : "حذف الفيديو"}
        message={`حذف «${confirmDel ? itemTitle(confirmDel) : ""}»؟ لا يمكن التراجع. إذا كان الطلاب قد استخدموه بالفعل فلن يُحذف، ألغِ نشره بدلًا من ذلك ليختفي عن الطلاب الجدد.`}
        confirmLabel="حذف"
        danger
      />
      <ConfirmDialog
        open={confirmMatDel != null}
        onClose={() => setConfirmMatDel(null)}
        onConfirm={() => delMaterial.mutateAsync(confirmMatDel!.id)}
        title="حذف الملف"
        message={`حذف «${confirmMatDel?.title ?? ""}»؟ لا يمكن التراجع.`}
        confirmLabel="حذف"
        danger
      />
    </div>
  );
}

type SortBinding = {
  id: string;
  dragging: boolean;
  handle: {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
    onClick: (e: { stopPropagation: () => void }) => void;
  };
};

/**
 * Drag-to-reorder for one card grid, by mouse or touch, from the card's grip.
 * Cards move live under the pointer (hit-testing `[data-sort-id]`), and
 * `onCommit` fires once on drop. Keyboard: arrows on the grip move one step.
 */
function useSortable(ids: string[], onCommit: (ids: string[]) => void) {
  const [live, setLive] = useState<string[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const order = live ?? ids;

  function moveTo(list: string[], id: string, target: number) {
    const next = list.filter((x) => x !== id);
    next.splice(target, 0, id);
    return next;
  }

  function bind(id: string): SortBinding {
    return {
      id,
      dragging: dragId === id,
      handle: {
        onClick: (e) => e.stopPropagation(),
        onKeyDown: (e) => {
          // RTL: right is "earlier", left is "later".
          const step = e.key === "ArrowUp" || e.key === "ArrowRight" ? -1 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? 1 : 0;
          if (!step) return;
          e.preventDefault();
          e.stopPropagation();
          const i = ids.indexOf(id);
          const target = i + step;
          if (target < 0 || target >= ids.length) return;
          onCommit(moveTo(ids, id, target));
        },
        onPointerDown: (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          // Listen on window, not the grip: every reorder moves card nodes in
          // the DOM, and a moved node loses pointer capture, which used to
          // drop the rest of the drag (a card couldn't reach the last slot).
          const pointerId = e.pointerId;
          let cur = [...ids];
          setLive(cur);
          setDragId(id);

          const onMove = (ev: PointerEvent) => {
            if (ev.pointerId !== pointerId) return;
            ev.preventDefault();
            // Nudge the page when dragging near the top/bottom edge.
            // (The admin panel scrolls itself on desktop, the window on phones.)
            const scroller = document.querySelector<HTMLElement>("[data-scroll-root]");
            const scrollBy = (dy: number) =>
              scroller && scroller.scrollHeight > scroller.clientHeight ? scroller.scrollBy(0, dy) : window.scrollBy(0, dy);
            if (ev.clientY < 70) scrollBy(-14);
            else if (ev.clientY > window.innerHeight - 70) scrollBy(14);
            const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-sort-id]");
            const overId = over?.dataset.sortId;
            if (!overId || overId === id || !cur.includes(overId)) return;
            cur = moveTo(cur, id, cur.indexOf(overId));
            setLive(cur);
          };
          const onEnd = (ev: PointerEvent) => {
            if (ev.pointerId !== pointerId) return;
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onEnd);
            window.removeEventListener("pointercancel", onEnd);
            setDragId(null);
            // Cancelled (a call, a system gesture) is not dropped: the card goes back.
            if (ev.type === "pointerup" && cur.join() !== ids.join()) onCommit(cur);
            setLive(null);
          };
          window.addEventListener("pointermove", onMove, { passive: false });
          window.addEventListener("pointerup", onEnd);
          window.addEventListener("pointercancel", onEnd);
        },
      },
    };
  }

  return { order, bind };
}

const itemTitle = (item: Item) => (item.type === "video" ? item.video?.title : item.exam?.name) ?? "";

const NEEDS_QUESTION = "أضف سؤالًا واحدًا على الأقل قبل النشر";

/** Published / draft badge plus the publish switch (when allowed). */
function PublishState({ item, busy, onToggle }: { item: Item; busy: boolean; onToggle?: () => void }) {
  const blocked = !item.published && item.type === "exam" && item.question_count === 0;
  const noun = item.type === "exam" ? "الاختبار" : "الفيديو";
  return (
    <div className="flex items-center justify-between gap-8">
      <Badge tone={item.published ? "brand" : "neutral"}>{item.published ? "منشور" : "مسودة"}</Badge>
      {onToggle ? (
        <ActiveToggle
          active={item.published}
          busy={busy}
          onToggle={onToggle}
          label={blocked ? NEEDS_QUESTION : item.published ? `إلغاء نشر ${noun}` : `نشر ${noun}`}
        />
      ) : (
        blocked && <span className="text-caption text-mid-gray">{NEEDS_QUESTION}</span>
      )}
    </div>
  );
}

function Section({ title, count, hint, children }: { title: string; count?: number; hint?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-16 border-t border-fog pt-24 first:border-t-0 first:pt-0">
      <div className="flex flex-col gap-4">
        <h2 className="flex items-center gap-8 text-title font-bold text-strong">
          {title}
          {count != null && count > 0 && (
            <span className="rounded-pills bg-purple-haze px-10 py-[2px] font-numeric text-caption font-semibold text-brand">{count}</span>
          )}
        </h2>
        {hint && <p className="text-body-sm text-mid-gray">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function CardGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-16 sm:grid-cols-2 xl:grid-cols-3">{children}</div>;
}

/** Shared card frame: icon + title + kind, pencil/trash on the header,
 *  body, and an optional footer. `onOpen` makes the whole card a button. */
function ContentCard({
  icon,
  title,
  kind,
  media,
  onOpen,
  onEdit,
  onDelete,
  children,
  footer,
  sort,
  state,
  muted = false,
}: {
  icon: ReactNode;
  title: string;
  kind: string;
  sort?: SortBinding;
  media?: ReactNode;
  onOpen?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  children?: ReactNode;
  footer?: ReactNode;
  /** Row under the header (publish state). */
  state?: ReactNode;
  /** Drafts render a little faded. */
  muted?: boolean;
}) {
  const clickable = !!onOpen;
  const fade = muted ? "opacity-60" : "";
  return (
    <article
      data-sort-id={sort?.id}
      role={clickable ? "link" : undefined}
      tabIndex={clickable ? 0 : undefined}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (clickable && e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onOpen!();
        }
      }}
      className={`group flex flex-col overflow-hidden rounded-cards border bg-pure-white shadow-card transition ${
        sort?.dragging ? "z-10 scale-[0.98] border-aubergine opacity-70 shadow-pop" : "border-fog"
      } ${
        clickable
          ? "cursor-pointer hover:-translate-y-px hover:border-accent-line hover:shadow-pop focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/40"
          : ""
      }`}
    >
      {media && <div className={fade}>{media}</div>}
      <header className="flex items-start gap-10 border-b border-fog px-16 py-12">
        {sort && (
          <button
            type="button"
            aria-label={`اسحب لتغيير ترتيب ${title}`}
            title="اسحب لتغيير الترتيب"
            {...sort.handle}
            className={`-ms-6 flex h-[36px] w-[24px] shrink-0 touch-none select-none items-center justify-center rounded-buttons text-mid-gray transition hover:bg-purple-haze hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/40 ${
              sort.dragging ? "cursor-grabbing text-brand" : "cursor-grab"
            }`}
          >
            <GripVertical className="size-[18px]" />
          </button>
        )}
        <span className="flex size-[36px] shrink-0 items-center justify-center rounded-buttons bg-purple-haze text-brand">{icon}</span>
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 text-body-sm font-semibold text-strong [overflow-wrap:anywhere]">{title}</h3>
          <p className="text-caption text-mid-gray">{kind}</p>
        </div>
        <div className="flex shrink-0 items-center gap-[2px]">
          {onEdit && (
            <IconButton label="تعديل" onClick={onEdit}>
              <Pencil className="size-[16px]" />
            </IconButton>
          )}
          {onDelete && (
            <IconButton label="حذف" tone="danger" onClick={onDelete}>
              <Trash2 className="size-[16px]" />
            </IconButton>
          )}
        </div>
      </header>
      {state && <div className="border-b border-fog px-16 py-6">{state}</div>}
      <div className={`flex flex-1 flex-col gap-8 px-16 py-12 ${fade}`}>{children}</div>
      {footer && <div className={`px-16 pb-16 ${fade}`}>{footer}</div>}
    </article>
  );
}

function VideoCard({
  item,
  step,
  sort,
  onPreview,
  onEdit,
  onDelete,
  state,
}: {
  item: Item;
  step: number;
  sort?: SortBinding;
  onPreview: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  state?: ReactNode;
}) {
  const v = item.video;
  if (!v) return null;
  return (
    <ContentCard
      icon={<VideoIcon className="size-[18px]" />}
      title={v.title}
      kind={`الخطوة ${step} · فيديو`}
      sort={sort}
      onEdit={onEdit}
      onDelete={onDelete}
      state={state}
      muted={!item.published}
      media={
        <button
          type="button"
          onClick={onPreview}
          aria-label={`معاينة ${v.title}`}
          className="group/thumb relative block aspect-video w-full overflow-hidden bg-canvas focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-aubergine/50"
        >
          <img src={youtubeThumb(v.external_ref)} alt="" loading="lazy" className="size-full object-cover transition duration-300 group-hover/thumb:scale-[1.03]" />
          <span className="absolute inset-0 flex items-center justify-center bg-black/20 transition group-hover/thumb:bg-black/35">
            <span className="flex size-[52px] items-center justify-center rounded-pills bg-white/90 text-aubergine shadow-pop">
              <Play className="ms-[3px] size-[22px] fill-current" />
            </span>
          </span>
          {v.duration_seconds != null && v.duration_seconds > 0 && (
            <bdi dir="ltr" className="absolute bottom-8 end-8 rounded-[6px] bg-black/75 px-6 py-[2px] font-numeric text-eyebrow font-semibold text-white">
              {formatClock(v.duration_seconds)}
            </bdi>
          )}
        </button>
      }
      footer={
        <div className="flex gap-8">
          <Button variant="outline" className={`${pillBtn} flex-1`} onClick={onPreview}>
            <Play className="size-[16px]" />
            معاينة الفيديو
          </Button>
        </div>
      }
    >
      <p className="line-clamp-2 whitespace-pre-line text-body-sm text-mid-gray [overflow-wrap:anywhere]">{v.description || "بدون وصف."}</p>
      <Meta label="المشاهدات" value={v.max_views != null ? `${v.max_views} مرات` : "غير محدودة"} />
    </ContentCard>
  );
}

function ExamCard({ item, step, sort, onOpen, onEdit, onDelete, state }: { item: Item; step: number; sort?: SortBinding; onOpen?: () => void; onEdit?: () => void; onDelete?: () => void; state?: ReactNode }) {
  const e = item.exam;
  if (!e) return null;
  return (
    <ContentCard
      icon={<FileQuestion className="size-[18px]" />}
      title={e.name}
      kind={`الخطوة ${step} · اختبار`}
      sort={sort}
      onOpen={onOpen}
      onEdit={onEdit}
      onDelete={onDelete}
      state={state}
      muted={!item.published}
    >
      <Meta label="عدد الأسئلة" value={String(item.question_count)} />
      <Meta label="مدة الاختبار" value={examDuration(e.duration_minutes)} />
      <Meta label="نسبة النجاح" value={`${e.pass_percentage}%`} />
      <Meta label="مرات دخول الاختبار" value={e.max_attempts != null ? String(e.max_attempts) : "غير محدودة"} />
      <Meta
        label="النتيجة للطالب"
        value={
          e.result_mode === "hidden"
            ? "مخفية"
            : e.result_mode === "at_time" && e.result_at
              ? formatDateTime(e.result_at)
              : "بعد التسليم"
        }
      />
      {e.result_mode !== "hidden" && (
        <Meta label="الإجابات الصحيحة" value={e.answers_mode === "last_attempt" ? "بعد آخر محاولة" : "بعد كل محاولة"} />
      )}
      {onOpen && (
        <p className="mt-auto flex items-center gap-4 pt-4 text-caption font-semibold text-brand">
          اضغط لإدارة الأسئلة
          <ChevronLeft className="size-[14px] transition group-hover:-translate-x-[2px]" />
        </p>
      )}
    </ContentCard>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <p className="flex items-center justify-between gap-8 text-body-sm">
      <span className="text-mid-gray">{label}</span>
      <span className="font-numeric font-semibold text-strong">{value}</span>
    </p>
  );
}

/** What the server accepts (FileTypes.java) and how large (app.storage.max-file-bytes). */
const FILE_TYPES = "pdf doc docx xls xlsx ppt pptx txt csv rtf odt ods odp jpg jpeg png gif webp mp3 m4a wav ogg mp4 webm zip rar 7z".split(" ");
const MAX_FILE_MB = 20;

/** Why this file would be refused, before minutes are spent sending it. */
function fileProblem(f: File): string | undefined {
  if (!FILE_TYPES.includes(extensionOf(f.name))) return "نوع الملف غير مسموح. المسموح: PDF و Word و Excel و PowerPoint والصور والصوت والفيديو والملفات المضغوطة";
  if (f.size === 0) return "الملف فارغ";
  if (f.size > MAX_FILE_MB * 1024 * 1024) return `حجم الملف ${(f.size / 1024 / 1024).toFixed(1)} ميجابايت، والحد الأقصى ${MAX_FILE_MB}`;
}

/** A file name cut to `max` with its extension kept. The upload itself goes under
 *  a short one: the server refuses a long Arabic name as "too large". */
function cutName(name: string, max: number): string {
  const ext = name.slice(name.lastIndexOf("."));
  return name.length <= max ? name : name.slice(0, max - ext.length) + ext;
}

function MaterialModal({ open, lectureId, onClose }: { open: boolean; lectureId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  /** Which opening of the window an upload belongs to: it may end after the window was closed and opened again. */
  const opening = useRef(0);
  const problem = file ? fileProblem(file) : undefined;

  const up = useMutation({
    mutationFn: (_opening: number) =>
      uploadMaterial(lectureId, new File([file!], cutName(file!.name, 60), { type: file!.type }), title.trim() || cutName(file!.name, MAX_NAME), description.trim()),
    onSuccess: (saved, mine) => {
      toast.success(`تم رفع «${saved.title}»`);
      qc.invalidateQueries({ queryKey: ["materials", lectureId] });
      if (mine === opening.current) onClose();
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر رفع الملف")),
  });
  const { reset } = up;

  useEffect(() => {
    opening.current++;
    if (!open) return;
    reset(); // an upload still on its way goes on by itself
    setTitle("");
    setDescription("");
    setFile(null);
  }, [open, reset]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="إضافة ملف"
      footer={
        <>
          {/* Not the button's own `loading`: that would keep the window shut in for as long as a slow line needs. */}
          <Button disabled={!file || !!problem || up.isPending} onClick={() => up.mutate(opening.current)}>
            {up.isPending ? "جارٍ الرفع..." : "رفع"}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {up.isPending ? "إغلاق" : "إلغاء"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-16">
        <div className="flex flex-col gap-6">
          <button
            type="button"
            disabled={up.isPending}
            onClick={() => fileRef.current?.click()}
            className="flex flex-col items-center justify-center gap-6 rounded-buttons border border-dashed border-field-line bg-soft-white px-16 py-24 text-center transition hover:border-accent-line disabled:opacity-60"
          >
            <FileText className="size-[28px] text-brand" />
            <span className="text-body-sm font-semibold text-charcoal [overflow-wrap:anywhere]">{file ? file.name : "اختر ملفًا"}</span>
            <span className="text-caption text-mid-gray">
              {file ? "اضغط لتغيير الملف" : `مستند أو صورة أو صوت أو فيديو أو ملف مضغوط، حتى ${MAX_FILE_MB} ميجابايت`}
            </span>
          </button>
          {problem && <FieldError message={problem} />}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept={FILE_TYPES.map((t) => `.${t}`).join(",")}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = ""; // so the same file can be picked again
            if (f) setFile(f);
          }}
        />
        <Field label="عنوان الملف" name="material-title" maxLength={MAX_NAME} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="اختياري" />
        <FloatField label="الوصف" htmlFor="material-description">
          <textarea
            id="material-description"
            placeholder=" "
            rows={3}
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="field-box min-h-[96px] resize-y"
          />
        </FloatField>
        {up.isPending && <p className="text-caption text-mid-gray">يمكنك إغلاق النافذة، وسيكتمل الرفع ما دامت الصفحة مفتوحة.</p>}
      </div>
    </Modal>
  );
}

type Limit = "unlimited" | "limited";

const EMPTY_ITEM = {
  type: "video" as "video" | "exam",
  video: { title: "", description: "", url: "", duration_seconds: "", views: "unlimited" as Limit, max_views: "" },
  exam: {
    name: "",
    duration_minutes: "",
    pass_percentage: "50",
    attempts: "unlimited" as Limit,
    max_attempts: "",
    result_mode: "on_submit" as ResultMode,
    /** ISO instant or "". */
    result_at: "",
    answers_mode: "each_attempt" as AnswersMode,
  },
};

type HintOption<T extends string> = { value: T; label: string; hint: string; disabled?: boolean };

const RESULT_OPTIONS: HintOption<ResultMode>[] = [
  { value: "on_submit", label: "فورًا بعد التسليم", hint: "يرى الطالب درجته بمجرد التسليم." },
  { value: "at_time", label: "في موعد محدد", hint: "تظهر النتيجة للطلاب في الموعد الذي تحدده." },
  { value: "hidden", label: "مخفية", hint: "لا يرى الطالب درجته ولا التصحيح، وتظهر لك فقط." },
];

/** When, once the result shows, the right answers do too. "The last attempt" needs a limit. */
const answersOptions = (limited: boolean): HintOption<AnswersMode>[] => [
  {
    value: "each_attempt",
    label: "بعد كل محاولة",
    hint: limited
      ? "يرى الطالب الإجابات الصحيحة مع نتيجته، حتى لو بقيت له محاولات."
      : "يرى الطالب الإجابات الصحيحة مع نتيجته. لإظهارها بعد آخر محاولة، حدد عدد المحاولات.",
  },
  {
    value: "last_attempt",
    label: "بعد آخر محاولة",
    hint: "يرى الطالب درجته بعد كل محاولة، ولا تظهر الإجابات الصحيحة إلا بعد استخدام كل محاولاته.",
    disabled: !limited,
  },
];

/** Segmented choice with a line under it saying what the chosen option means. */
function HintChoice<T extends string>({ id, label, options, value, onChange }: { id: string; label: string; options: HintOption<T>[]; value: T; onChange: (v: T) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  function onKey(ev: KeyboardEvent<HTMLButtonElement>, i: number) {
    // RTL: left/down = next option, right/up = previous.
    const step = ev.key === "ArrowLeft" || ev.key === "ArrowDown" ? 1 : ev.key === "ArrowRight" || ev.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    ev.preventDefault();
    const next = (i + step + options.length) % options.length;
    if (options[next].disabled) return;
    onChange(options[next].value);
    refs.current[next]?.focus();
  }
  const current = options.find((o) => o.value === value) ?? options[0];
  return (
    <div className="flex flex-col gap-6">
      <span id={id} className="text-caption font-semibold text-strong">{label}</span>
      <div
        role="radiogroup"
        aria-labelledby={id}
        className={`grid w-full grid-cols-1 gap-4 rounded-buttons border border-fog bg-pure-white p-4 ${options.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}
      >
        {options.map((o, i) => {
          const on = value === o.value;
          return (
            <button
              key={o.value}
              ref={(el) => { refs.current[i] = el; }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              disabled={o.disabled}
              onClick={() => onChange(o.value)}
              onKeyDown={(ev) => onKey(ev, i)}
              className={`rounded-buttons px-12 py-8 text-body-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/40 disabled:pointer-events-none disabled:opacity-50 ${
                on ? "bg-purple-haze font-semibold text-brand" : "text-mid-gray hover:bg-purple-haze hover:text-strong"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      <p className="text-caption text-mid-gray">{current.hint}</p>
    </div>
  );
}

/** 0 (or none) means the exam has no time limit. */
const examDuration = (m: number | null | undefined) => (m ? `${m} دقيقة` : "بدون وقت محدد");

/** Longest title / name the server accepts. */
const MAX_NAME = 190;
/** Longest timed exam: a day. */
const MAX_MINUTES = 24 * 60;

/** Server 422 keys ("exam.pass_percentage") → this form's field names. */
const SERVER_FIELD: Record<string, string> = {
  "video.title": "title",
  "video.external_ref": "url",
  "video.max_views": "max_views",
  "exam.name": "name",
  "exam.duration_minutes": "duration_minutes",
  "exam.pass_percentage": "pass_percentage",
  "exam.max_attempts": "max_attempts",
  "exam.result_at": "result_at",
};

/** Numeric inputs: Arabic digits become Latin, anything else is dropped. */
const digitsOnly = (s: string) => asciiDigits(s).replace(/\D/g, "");

/** Positive whole number, else an error message. */
function countError(s: string): string | undefined {
  if (s === "") return "أدخل العدد";
  return Number(s) >= 1 ? undefined : "أدخل عددًا أكبر من صفر";
}

/** Two-option segmented choice (radio-group semantics, arrow keys switch). */
function LimitChoice({ id, label, value, onChange }: { id: string; label: string; value: Limit; onChange: (v: Limit) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const options: { value: Limit; label: string }[] = [
    { value: "unlimited", label: "لا نهائية" },
    { value: "limited", label: "محدودة" },
  ];
  function onKey(ev: KeyboardEvent<HTMLButtonElement>, i: number) {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(ev.key)) return;
    ev.preventDefault();
    const next = 1 - i;
    onChange(options[next].value);
    refs.current[next]?.focus();
  }
  return (
    <div className="flex flex-col gap-6">
      <span id={id} className="text-caption font-semibold text-strong">{label}</span>
      <div role="radiogroup" aria-labelledby={id} className="grid w-full grid-cols-2 gap-4 rounded-buttons border border-fog bg-pure-white p-4 sm:w-[280px]">
        {options.map((o, i) => {
          const on = value === o.value;
          return (
            <button
              key={o.value}
              ref={(el) => { refs.current[i] = el; }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              onClick={() => onChange(o.value)}
              onKeyDown={(ev) => onKey(ev, i)}
              className={`rounded-buttons px-12 py-8 text-body-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/40 ${
                on ? "bg-purple-haze font-semibold text-brand" : "text-mid-gray hover:text-strong"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** What the length line under a pasted link says when there is no length. */
type VideoProblem = "shut" | "unread";
const VIDEO_PROBLEM: Record<VideoProblem, string> = {
  shut: "لن يفتح هذا الفيديو عند الطلاب. تأكد من الرابط، ومن أن الفيديو في يوتيوب ليس خاصًا ولا محذوفًا، وأن «السماح بالتضمين» مفعّل في إعداداته.",
  unread: "تعذّرت قراءة مدة الفيديو الآن. يمكنك الحفظ، ثم فتح التعديل لاحقًا لقراءتها.",
};

/** Reads a YouTube video's length through a hidden, muted IFrame player, or
 *  says why there is none: a wrong or private video looks like any other link
 *  until a student presses play. */
function useYoutubeDuration(videoId: string | null, onDuration: (seconds: number) => void): VideoProblem | null {
  const cb = useRef(onDuration);
  cb.current = onDuration;
  const [problem, setProblem] = useState<VideoProblem | null>(null);
  useEffect(() => {
    setProblem(null);
    if (!videoId) return;
    let cancelled = false;
    let player: { destroy: () => void } | null = null;
    const report = (p: VideoProblem) => {
      clearTimeout(timer);
      if (!cancelled) setProblem(p);
    };
    const timer = setTimeout(() => report("unread"), 15_000);
    const mount = document.createElement("div");
    const host = document.createElement("div");
    host.setAttribute("aria-hidden", "true");
    host.style.cssText = "position:fixed;width:1px;height:1px;left:-9999px;top:0;opacity:0;pointer-events:none";
    host.appendChild(mount);
    document.body.appendChild(host);
    loadYouTubeApi()
      .then(() => {
        if (cancelled || !window.YT) return;
        const events = {
          onReady: (e: { target: { getDuration?: () => number } }) => {
            const d = Math.round(e.target.getDuration?.() ?? 0);
            if (cancelled || d <= 0) return;
            clearTimeout(timer);
            cb.current(d);
          },
          // 100, 101 and 150: gone, private or not allowed outside YouTube, which does not tell them apart reliably.
          onError: (e: { data: number }) => report([100, 101, 150].includes(e.data) ? "shut" : "unread"),
        };
        player = new window.YT.Player(mount, { videoId, width: 1, height: 1, playerVars: { autoplay: 0, controls: 0 }, events });
      })
      .catch(() => report("unread"));
    return () => {
      cancelled = true;
      clearTimeout(timer);
      player?.destroy();
      host.remove();
    };
  }, [videoId]);
  return problem;
}

/** 754 → "12:34", 3754 → "1:02:34". */
function formatClock(total: number): string {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function ItemModal({ open, courseId, lectureId, item, onClose }: { open: boolean; courseId: string; lectureId: string; item: Item | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [state, setState] = useState(EMPTY_ITEM);
  // Required-field errors show only after the first save attempt.
  const [submitted, setSubmitted] = useState(false);
  /** Field errors the server sent back on the last save (cleared on any edit). */
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const viewsRef = useRef<HTMLInputElement>(null);
  const attemptsRef = useRef<HTMLInputElement>(null);
  const isEdit = item != null;

  useEffect(() => {
    if (!open) return;
    setSubmitted(false);
    setServerErrors({});
    if (item) {
      const ref = item.video?.external_ref ?? "";
      setState({
        type: item.type,
        video: {
          title: item.video?.title ?? "",
          description: item.video?.description ?? "",
          url: ref ? youtubeWatchUrl(ref) : "",
          duration_seconds: item.video?.duration_seconds != null ? String(item.video.duration_seconds) : "",
          views: item.video?.max_views != null ? "limited" : "unlimited",
          max_views: item.video?.max_views != null ? String(item.video.max_views) : "",
        },
        exam: {
          name: item.exam?.name ?? "",
          duration_minutes: item.exam?.duration_minutes != null ? String(item.exam.duration_minutes) : "",
          pass_percentage: item.exam?.pass_percentage != null ? String(item.exam.pass_percentage) : "50",
          attempts: item.exam?.max_attempts != null ? "limited" : "unlimited",
          max_attempts: item.exam?.max_attempts != null ? String(item.exam.max_attempts) : "",
          result_mode: item.exam?.result_mode ?? "on_submit",
          result_at: item.exam?.result_at ?? "",
          answers_mode: item.exam?.answers_mode ?? "each_attempt",
        },
      });
    } else {
      setState(EMPTY_ITEM);
    }
  }, [open, item]);

  function numOrNull(s: string): number | null {
    return s.trim() === "" ? null : Number(s);
  }

  const v = state.video;
  const e = state.exam;
  const videoId = youtubeId(v.url);
  // Without a limit there is no last attempt to wait for.
  const answersMode: AnswersMode = e.attempts === "limited" ? e.answers_mode : "each_attempt";
  // Duration is read from YouTube itself (hidden player), never typed.
  const videoProblem = useYoutubeDuration(open && state.type === "video" ? videoId : null, (sec) =>
    setState((s) => ({ ...s, video: { ...s.video, duration_seconds: String(sec) } })),
  );

  // Not being able to ask is no news about a video whose length is already known.
  const shownProblem = videoProblem === "unread" && v.duration_seconds ? null : videoProblem;

  // A result time must be ahead of now, unless it is the saved one left as is.
  const resultInPast =
    e.result_mode === "at_time" && !!e.result_at && e.result_at !== (item?.exam?.result_at ?? "") && new Date(e.result_at).getTime() <= Date.now();

  // A pasted link that is not YouTube is flagged right away; empty only on save.
  const passNum = e.pass_percentage === "" ? null : Number(e.pass_percentage);
  const local = {
    title: !v.title.trim() ? (submitted ? "أدخل اسم الحصة" : undefined) : v.title.trim().length > MAX_NAME ? `الاسم أطول من ${MAX_NAME} حرفًا` : undefined,
    url: v.url.trim() ? (videoId ? undefined : "الصق رابط فيديو يوتيوب صحيح") : submitted ? "الصق رابط فيديو يوتيوب صحيح" : undefined,
    max_views: submitted && v.views === "limited" ? countError(v.max_views) : undefined,
    name: !e.name.trim() ? (submitted ? "أدخل اسم الامتحان" : undefined) : e.name.trim().length > MAX_NAME ? `الاسم أطول من ${MAX_NAME} حرفًا` : undefined,
    duration_minutes: Number(e.duration_minutes) > MAX_MINUTES ? `أقصى مدة ${MAX_MINUTES} دقيقة (يوم كامل). اترك الخانة فارغة لامتحان بدون وقت محدد` : undefined,
    pass_percentage:
      passNum == null ? (submitted ? "أدخل نسبة النجاح" : undefined) : passNum < 0 || passNum > 100 ? "نسبة النجاح من 0 إلى 100" : undefined,
    max_attempts: submitted && e.attempts === "limited" ? countError(e.max_attempts) : undefined,
    result_at:
      e.result_mode !== "at_time"
        ? undefined
        : !e.result_at
          ? submitted
            ? "حدد موعد ظهور النتيجة"
            : undefined
          : resultInPast
            ? "هذا الموعد مضى، اختر وقتًا لاحقًا"
            : undefined,
  };
  const errors: Record<keyof typeof local, string | undefined> = { ...local };
  for (const k of Object.keys(local) as (keyof typeof local)[]) errors[k] = local[k] ?? (serverErrors[k] || undefined);

  const save = useMutation({
    mutationFn: () => {
      if (state.type === "video") {
        const body = {
          title: v.title.trim(),
          description: v.description.trim() || null,
          external_ref: videoId!,
          duration_seconds: numOrNull(v.duration_seconds),
          max_views: v.views === "limited" ? Number(v.max_views) : null,
        };
        return isEdit ? updateItem(item!.id, { video: body }) : createItem(lectureId, { type: "video", video: body });
      }
      const body = {
        name: e.name.trim(),
        duration_minutes: numOrNull(e.duration_minutes),
        pass_percentage: numOrNull(e.pass_percentage),
        max_attempts: e.attempts === "limited" ? Number(e.max_attempts) : null,
        result_mode: e.result_mode,
        result_at: e.result_mode === "at_time" ? e.result_at : null,
        answers_mode: answersMode,
      };
      return isEdit ? updateItem(item!.id, { exam: body }) : createItem(lectureId, { type: "exam", exam: body });
    },
    onSuccess: () => {
      toast.success(isEdit ? "تم الحفظ" : state.type === "exam" ? "تم حفظ الامتحان كمسودة. أضف الأسئلة ثم انشره" : "تمت الإضافة");
      qc.invalidateQueries({ queryKey: ["items", lectureId] });
      if (!isEdit) qc.invalidateQueries({ queryKey: ["lectures", courseId] });
      onClose();
    },
    onError: (err) => {
      // Field errors land under their fields; anything else is a toast.
      const errs = err instanceof ApiError ? err.errors : {};
      const mapped: Record<string, string> = {};
      const unmapped: string[] = [];
      for (const [k, msg] of Object.entries(errs)) {
        const f = SERVER_FIELD[k] ?? (k in local ? k : undefined);
        if (f) mapped[f] = msg;
        else unmapped.push(msg);
      }
      setServerErrors(mapped);
      if (!Object.keys(mapped).length) toast.error(errorMessage(err, "تعذّر حفظ العنصر"));
      else if (unmapped.length) toast.error(unmapped[0]);
    },
  });

  function submit() {
    setSubmitted(true);
    const invalid =
      state.type === "video"
        ? !v.title.trim() || v.title.trim().length > MAX_NAME || !videoId || (v.views === "limited" && countError(v.max_views))
        : !e.name.trim() ||
          e.name.trim().length > MAX_NAME ||
          Number(e.duration_minutes) > MAX_MINUTES ||
          passNum == null ||
          passNum < 0 ||
          passNum > 100 ||
          (e.attempts === "limited" && countError(e.max_attempts)) ||
          (e.result_mode === "at_time" && !e.result_at) ||
          resultInPast;
    if (!invalid) save.mutate();
  }

  const setVideo = (patch: Partial<typeof v>) => {
    setServerErrors({});
    setState((s) => ({ ...s, video: { ...s.video, ...patch } }));
  };
  const setExam = (patch: Partial<typeof e>) => {
    setServerErrors({});
    setState((s) => ({ ...s, exam: { ...s.exam, ...patch } }));
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? "تعديل عنصر" : "إضافة عنصر"}
      footer={
        <>
          <Button loading={save.isPending} onClick={submit}>{isEdit ? "حفظ" : "إضافة"}</Button>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
        </>
      }
    >
      <div className="flex flex-col gap-16">
        {!isEdit && (
          <Select
            label="النوع"
            value={state.type}
            onChange={(val) => setState((s) => ({ ...s, type: (val as "video" | "exam") ?? "video" }))}
            options={[{ value: "video", label: "فيديو" }, { value: "exam", label: "امتحان" }]}
          />
        )}
        {isEdit && <div><Badge tone="brand">{state.type === "video" ? "فيديو" : "امتحان"}</Badge></div>}

        {state.type === "video" ? (
          <>
            <Field label="اسم الحصة" name="video-title" required maxLength={MAX_NAME} value={v.title} error={errors.title} onChange={(ev) => setVideo({ title: ev.target.value })} />
            <FloatField label="الوصف" htmlFor="video-description">
              <textarea
                id="video-description"
                placeholder=" "
                rows={3}
                maxLength={5000}
                value={v.description}
                onChange={(ev) => setVideo({ description: ev.target.value })}
                className="field-box min-h-[96px] resize-y"
              />
            </FloatField>
            <div className="flex flex-col gap-8">
              <Field
                label="رابط يوتيوب"
                name="video-url"
                type="url"
                inputMode="url"
                dir="ltr"
                autoComplete="off"
                placeholder="https://www.youtube.com/watch?v=..."
                value={v.url}
                error={errors.url}
                onChange={(ev) =>
                  setVideo({ url: ev.target.value, ...(youtubeId(ev.target.value) !== videoId ? { duration_seconds: "" } : {}) })
                }
              />
              {videoId && (
                <div className="flex flex-col gap-6">
                  <img
                    src={youtubeThumb(videoId)}
                    alt="صورة مصغّرة للفيديو"
                    loading="lazy"
                    className="aspect-video w-full max-w-[280px] rounded-buttons border border-fog bg-canvas object-cover"
                  />
                  <p className={`text-caption ${shownProblem ? "font-semibold text-danger-fg" : "text-mid-gray"}`}>
                    {shownProblem ? (
                      VIDEO_PROBLEM[shownProblem]
                    ) : v.duration_seconds ? (
                      <>
                        مدة الفيديو: <bdi dir="ltr" className="font-numeric font-semibold text-charcoal">{formatClock(Number(v.duration_seconds))}</bdi>
                      </>
                    ) : (
                      "جارٍ قراءة مدة الفيديو من يوتيوب..."
                    )}
                  </p>
                </div>
              )}
            </div>
            <div className="flex flex-col gap-8">
              <LimitChoice
                id="video-views-label"
                label="المشاهدات"
                value={v.views}
                onChange={(views) => {
                  setVideo({ views });
                  if (views === "limited") requestAnimationFrame(() => viewsRef.current?.focus());
                }}
              />
              {v.views === "limited" && (
                <Field
                  ref={viewsRef}
                  label="عدد المشاهدات"
                  name="video-max-views"
                  inputMode="numeric"
                  dir="ltr"
                  required
                  maxLength={6}
                  value={v.max_views}
                  error={errors.max_views}
                  onChange={(ev) => setVideo({ max_views: digitsOnly(ev.target.value) })}
                />
              )}
            </div>
          </>
        ) : (
          <>
            <Field label="اسم الامتحان" name="exam-name" required maxLength={MAX_NAME} value={e.name} error={errors.name} onChange={(ev) => setExam({ name: ev.target.value })} />
            <div className="grid grid-cols-1 gap-12 sm:grid-cols-2">
              <Field
                label="المدة (دقيقة)"
                name="exam-duration"
                inputMode="numeric"
                dir="ltr"
                maxLength={4}
                value={e.duration_minutes}
                error={errors.duration_minutes}
                onChange={(ev) => setExam({ duration_minutes: digitsOnly(ev.target.value) })}
              />
              <Field
                label="نسبة النجاح %"
                name="exam-pass"
                inputMode="numeric"
                dir="ltr"
                maxLength={3}
                value={e.pass_percentage}
                error={errors.pass_percentage}
                onChange={(ev) => setExam({ pass_percentage: digitsOnly(ev.target.value) })}
              />
            </div>
            {!(Number(e.duration_minutes) > 0) && !errors.duration_minutes && (
              <p className="-mt-8 text-caption text-mid-gray">بدون وقت محدد</p>
            )}
            <div className="flex flex-col gap-8">
              <LimitChoice
                id="exam-attempts-label"
                label="محاولات الدخول"
                value={e.attempts}
                onChange={(attempts) => {
                  setExam({ attempts });
                  if (attempts === "limited") requestAnimationFrame(() => attemptsRef.current?.focus());
                }}
              />
              {e.attempts === "limited" && (
                <Field
                  ref={attemptsRef}
                  label="عدد المحاولات"
                  name="exam-max-attempts"
                  inputMode="numeric"
                  dir="ltr"
                  required
                  maxLength={4}
                  value={e.max_attempts}
                  error={errors.max_attempts}
                  onChange={(ev) => setExam({ max_attempts: digitsOnly(ev.target.value) })}
                />
              )}
            </div>
            <div className="flex flex-col gap-12">
              <HintChoice id="exam-result-label" label="إظهار النتيجة للطالب" options={RESULT_OPTIONS} value={e.result_mode} onChange={(result_mode) => setExam({ result_mode })} />
              {e.result_mode === "at_time" && (
                <DateTimeField key={item?.id ?? "new"} label="موعد ظهور النتيجة" value={e.result_at} onChange={(result_at) => setExam({ result_at })} error={errors.result_at} />
              )}
              {e.result_mode !== "hidden" && (
                <HintChoice
                  id="exam-answers-label"
                  label="إظهار الإجابات الصحيحة للطالب"
                  options={answersOptions(e.attempts === "limited")}
                  value={answersMode}
                  onChange={(answers_mode) => setExam({ answers_mode })}
                />
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
