import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { Button, Collapse, EmptyState, ErrorState, Loader, PageHeader } from "@/components/ui";
import {
  Check,
  ChevronDown,
  Clock,
  CircleHelp,
  Download,
  Loader2,
  Lock,
  MonitorPlay,
  Paperclip,
  Play,
  PlayCircle,
} from "@/components/icons";
import { ApiError, errorMessage } from "@/lib/api";
import { downloadFile } from "@/lib/download";
import { catalogLecture, lectureDoor, refused, type CatalogItem, type CatalogLectureContent, type LectureDoor } from "./catalog";
import { getExamInfo } from "./examApi";
import { buyLecture } from "./redeemApi";
import { completeVideo, playGrant, type PlayGrant } from "./videoApi";
import { clock, latinKey, VideoPlayer, type PlayerHandle } from "./VideoPlayer";
import { VideoStudyPanel } from "./VideoStudyPanel";
import { FilePreview, MaterialTypeIcon } from "@/components/FilePreview";
import { KIND_LABEL, fileKind } from "@/lib/fileKind";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/40";
const PRIMARY = `inline-flex items-center justify-center gap-8 rounded-buttons bg-aubergine px-16 py-10 text-body-sm font-semibold text-white shadow-subtle-2 transition hover:bg-plum-shadow disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`;
const PANEL = "rounded-cards border border-fog bg-pure-white shadow-card";

type Active = { itemId: string; title: string; grant: PlayGrant };

const media = (q: string) => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(q).matches : false);

/** Lecture content + limited-view video player.
 *  Desktop: content sidebar on the start side, player on the end side. */
export function StudentLecturePage() {
  const { id = "" } = useParams();
  // Keyed so the selected video / accordion reset when moving between lectures.
  return <LectureView key={id} id={id} />;
}

function LectureView({ id }: { id: string }) {
  const qc = useQueryClient();
  const contentQ = useQuery({ queryKey: ["catalog", "lecture", id], queryFn: () => catalogLecture(id) });
  const location = useLocation();
  const navState = location.state as {
    from?: { label: string };
    /** From the header bell: show this video's questions without playing it (no view spent). */
    questionsFor?: { itemId: string; title: string };
  } | null;
  const [params, setParams] = useSearchParams();
  const [active, setActive] = useState<Active | null>(null);
  /** The video whose questions thread is open without playing it. `at` is the
   *  navigation that asked, so asking again opens it afresh. */
  const [questionsFor, setQuestionsFor] = useState<{ itemId: string; title?: string; at: string } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  /** Latest view counters per video, known once a play grant was issued. */
  const [grants, setGrants] = useState<Record<string, PlayGrant>>({});
  const [completed, setCompleted] = useState<ReadonlySet<string>>(() => new Set());
  const playerRef = useRef<HTMLElement>(null);
  const playerApi = useRef<PlayerHandle>(null);
  const [theater, setTheater] = useState(() => readFlag(THEATER_KEY));
  const toggleTheater = () =>
    setTheater((t) => {
      writeFlag(THEATER_KEY, !t);
      return !t;
    });

  // Keep the usual "grab the page" shortcuts away from the lecture page
  // (dev tools, view source, save page, print).
  useEffect(() => {
    const block = (e: globalThis.KeyboardEvent) => {
      const k = latinKey(e);
      const mod = e.ctrlKey || e.metaKey;
      if (
        e.key === "F12" ||
        (mod && e.shiftKey && (k === "i" || k === "j" || k === "c")) ||
        (mod && (k === "u" || k === "s" || k === "p"))
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("keydown", block, true);
    return () => window.removeEventListener("keydown", block, true);
  }, []);

  // A video's questions asked for, by the header bell (navigation state) or a
  // device notification tapped with the app closed (?questions=). It wins over
  // what is playing without spending a view: the same video keeps playing with
  // its panel on the questions, another video's player closes.
  useEffect(() => {
    const asked = params.get("questions") ?? navState?.questionsFor?.itemId;
    if (!asked) return;
    const title = navState?.questionsFor?.itemId === asked ? navState.questionsFor.title : undefined;
    setQuestionsFor({ itemId: asked, title, at: location.key });
    setActive((a) => (a && a.itemId !== asked ? null : a));
    if (params.has("questions")) {
      // Used once: the address goes back to the plain lecture.
      const next = new URLSearchParams(params);
      next.delete("questions");
      setParams(next, { replace: true });
    }
  }, [location.key]);

  // On small screens the player sits above the list: bring it into view.
  const revealPlayer = () => {
    if (media("(min-width: 1024px)")) return;
    requestAnimationFrame(() =>
      playerRef.current?.scrollIntoView({
        behavior: media("(prefers-reduced-motion: reduce)") ? "auto" : "smooth",
        block: "start",
      }),
    );
  };

  const grant = useMutation({
    mutationFn: (item: CatalogItem) => playGrant(id, item.id),
    onSuccess: (g, item) => {
      setActive({ itemId: item.id, title: item.title, grant: g });
      setQuestionsFor(null);
      setGrants((prev) => ({ ...prev, [item.id]: g }));
      revealPlayer();
      // The view just spent shows in the content list (and anywhere it is cached).
      qc.invalidateQueries({ queryKey: ["catalog", "lecture", id] });
    },
    onError: (e) => {
      toast.error(errorMessage(e, "تعذّر تشغيل الفيديو"));
      // Hidden, moved behind an exam, or closed since this page was loaded: show it as it is now.
      if (refused(e)) qc.invalidateQueries({ queryKey: ["catalog", "lecture", id] });
    },
  });

  // Seed with what the server already counts as done, so re-watching a
  // finished video doesn't post (and toast) the completion again.
  useEffect(() => {
    const done = (contentQ.data?.items ?? []).filter((x) => x.completed).map((x) => x.id);
    if (!done.length) return;
    setCompleted((prev) => (done.every((d) => prev.has(d)) ? prev : new Set([...prev, ...done])));
  }, [contentQ.data]);

  const complete = useMutation({
    mutationFn: (itemId: string) => completeVideo(id, itemId),
    onSuccess: (_, itemId) => {
      setCompleted((prev) => new Set(prev).add(itemId));
      toast.success("تم تسجيل إكمال الفيديو");
      qc.invalidateQueries({ queryKey: ["stats"] });
      qc.invalidateQueries({ queryKey: ["catalog", "lecture", id] });
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر تسجيل إكمال الفيديو")),
    // A line that dropped in the last minute must not cost the student the whole
    // viewing. Paused while offline, sent when the line is back.
    retry: (n, e) => n < 5 && !(e instanceof ApiError && e.status >= 400 && e.status < 500),
  });

  const download = useMutation({
    mutationFn: (m: { id: string; title: string }) => downloadFile(`/materials/${m.id}/download`, m.title),
    onError: (e) => toast.error(errorMessage(e, "تعذّر تنزيل الملف")),
  });

  const watch = (item: CatalogItem) => {
    // Already playing: don't spend another view, just show the player.
    if (active?.itemId === item.id) return revealPlayer();
    grant.mutate(item);
  };

  const c = contentQ.data;
  const from = navState?.from;
  // A notification link carries only the video's id: its title comes from the
  // content list. Not in the list (hidden or deleted since): nothing to open.
  const askedVideo = questionsFor ? c?.items.find((x) => x.type === "video" && x.id === questionsFor.itemId) : undefined;
  const questionsTitle = askedVideo?.title ?? questionsFor?.title ?? "";
  /** The playing video's panel opens on its questions when those were asked for. */
  const activeAsked = active != null && questionsFor?.itemId === active.itemId ? questionsFor : null;

  // A refresh that failed on a weak line keeps what is on screen: replacing it
  // would stop the video that is playing, and starting it again costs a view.
  if (contentQ.isError && (!c || refused(contentQ.error))) {
    if (contentQ.error instanceof ApiError && contentQ.error.status === 403) return <ClosedLecture id={id} />;
    return (
      <div className="flex flex-col gap-24">
        <PageHeader back={{ label: "رجوع" }} title="المحاضرة" />
        <ErrorState message="تعذّر تحميل المحاضرة" error={contentQ.error} onRetry={() => contentQ.refetch()} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-24">
      <PageHeader
        back={
          // Back goes where the student came from (e.g. "محاضراتي"); a direct
          // visit falls back to the lecture's course.
          from
            ? { label: from.label }
            : c?.course_id
              ? { to: `/user/courses/${c.course_id}`, label: c.course_name ?? "الكورس" }
              : { label: "رجوع" }
        }
        title={c?.name ?? ""}
      />

      <div
        className={`grid items-start gap-20 lg:gap-24 ${
          theater ? "" : "lg:grid-cols-[minmax(0,1fr)_380px]"
        }`}
      >
        {/* Player first: it leads everywhere, and on lg the content list sits beside it (or under it in theater mode). */}
        <div className="flex min-w-0 flex-col gap-16">
          <section ref={playerRef} aria-label="الفيديو" className="scroll-mt-[76px]">
            {active ? (
              <div className="flex flex-col gap-12">
                <VideoPlayer
                  ref={playerApi}
                  key={active.itemId}
                  itemId={active.itemId}
                  videoId={active.grant.video_id}
                  watermark={active.grant.watermark}
                  theater={theater}
                  onTheater={toggleTheater}
                  onEnded={() => {
                    if (!completed.has(active.itemId)) complete.mutate(active.itemId);
                  }}
                />
                <div className="flex flex-wrap items-center justify-between gap-12 px-4">
                  <div className="min-w-0">
                    <h2 className="text-title font-bold leading-snug text-strong sm:text-subheading">{active.title}</h2>
                    <p className="text-body-sm text-charcoal">
                      {active.grant.max_views != null ? (
                        <>
                          المشاهدات:{" "}
                          <bdi dir="ltr" className="font-numeric font-semibold text-strong">
                            {active.grant.views_used} / {active.grant.max_views}
                          </bdi>
                        </>
                      ) : (
                        "مشاهدات بلا حد"
                      )}
                    </p>
                  </div>
                  {(completed.has(active.itemId) || c?.items.find((x) => x.id === active.itemId)?.completed) && (
                    <span className="inline-flex items-center gap-6 rounded-pills bg-success-soft px-12 py-6 text-caption font-semibold text-success-fg">
                      <Check className="size-[14px]" aria-hidden />
                      أكملت هذا الفيديو
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <PlayerPlaceholder />
            )}
          </section>

          {!active && c && questionsFor && !askedVideo && (
            <EmptyState compact icon={MonitorPlay} title="هذا الفيديو لم يعد متاحًا" />
          )}
          {!active && c && questionsFor && askedVideo && (
            <div className="flex flex-col gap-4">
              {questionsTitle && <h2 className="px-4 text-title font-bold text-strong">{questionsTitle}</h2>}
              <VideoStudyPanel
                key={`q-${questionsFor.itemId}-${questionsFor.at}`}
                lectureId={id}
                lectureName={c.name}
                itemId={questionsFor.itemId}
                videoTitle={questionsTitle}
                player={null}
                initialTab="questions"
              />
            </div>
          )}

          {active && c && (
            <VideoStudyPanel
              key={activeAsked ? `${active.itemId}-q-${activeAsked.at}` : active.itemId}
              lectureId={id}
              lectureName={c.name}
              itemId={active.itemId}
              videoTitle={active.title}
              player={playerApi}
              initialTab={activeAsked ? "questions" : undefined}
            />
          )}
        </div>

        <aside
          className={`flex flex-col gap-32 border-t border-carbon/15 pt-24 ${
            theater ? "lg:grid lg:grid-cols-2 lg:items-start" : "lg:sticky lg:top-[80px] lg:border-s lg:border-t-0 lg:ps-24 lg:pt-0"
          }`}
        >
          <ContentPanel
            content={c}
            loading={contentQ.isLoading}
            lectureId={id}
            openId={openId}
            onToggle={(itemId) => setOpenId((cur) => (cur === itemId ? null : itemId))}
            activeId={active?.itemId ?? null}
            completed={completed}
            grants={grants}
            pendingId={grant.isPending ? (grant.variables?.id ?? null) : null}
            onWatch={watch}
          />
          <MaterialsPanel
            content={c}
            loading={contentQ.isLoading}
            downloadingId={download.isPending ? (download.variables?.id ?? null) : null}
            onDownload={(m) => download.mutate(m)}
          />
        </aside>
      </div>
    </div>
  );
}

/* ───────────────────────────── Not open ───────────────────────────── */

const CLOSED_TITLE = { offer: "لم تعد هذه الحصة ضمن العرض الذي اشتريته", staff: "أوقفت الإدارة وصولك إلى هذه الحصة" } as const;

/** Why the lecture does not open for this student, and the way in: at once when it is free, else with a code. */
function ClosedLecture({ id }: { id: string }) {
  const qc = useQueryClient();
  const doorQ = useQuery({ queryKey: ["catalog", "door", id], queryFn: () => lectureDoor(id), staleTime: 0 });
  const open = useMutation({
    mutationFn: () => buyLecture(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["catalog"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر فتح الحصة")),
  });
  const door = doorQ.data;
  return (
    <div className="flex flex-col gap-24">
      <PageHeader back={{ label: "رجوع" }} title={door?.name ?? "المحاضرة"} />
      {doorQ.isLoading ? (
        <Loader />
      ) : !door ? (
        refused(doorQ.error) ? (
          <EmptyState icon={Lock} title="هذه الحصة غير متاحة لك" hint={errorMessage(doorQ.error, "")} action={<ToCourses />} />
        ) : (
          <ErrorState message="تعذّر تحميل المحاضرة" error={doorQ.error} onRetry={() => doorQ.refetch()} />
        )
      ) : (
        <EmptyState
          icon={Lock}
          title={door.closed_by ? CLOSED_TITLE[door.closed_by] : door.free ? "هذه الحصة مجانية" : "لم تشتر هذه الحصة بعد"}
          hint={doorHint(door)}
          action={
            <div className="flex flex-wrap items-center justify-center gap-16">
              {door.available && door.free && door.closed_by !== "staff" && (
                <Button loading={open.isPending || open.isSuccess} onClick={() => open.mutate()}>
                  فتح الحصة
                </Button>
              )}
              {door.available && !door.free && (
                <Link to={`/user/redeem/${id}`} className={PRIMARY}>
                  افتحها بكود
                </Link>
              )}
              {door.available ? (
                <Link to={`/user/courses/${door.course_id}?lecture=${id}`} className="text-body-sm font-semibold text-brand hover:underline">
                  صفحة الكورس
                </Link>
              ) : (
                <ToCourses />
              )}
            </div>
          }
        />
      )}
    </div>
  );
}

const ToCourses = () => (
  <Link to="/user" className="text-body-sm font-semibold text-brand hover:underline">
    العودة إلى الكورسات
  </Link>
);

function doorHint(door: LectureDoor): string {
  if (!door.available) return "الحصة غير متاحة للفتح حاليًا.";
  if (door.closed_by === "staff") return door.free ? "تواصل مع المسؤول لاستعادته." : "تواصل مع المسؤول لاستعادته، أو افتحها بكود جديد.";
  return door.free ? "تفتح مباشرة دون كود." : "تفتح بكود الحصة أو بكود عرض يشملها.";
}

const THEATER_KEY = "online.theater";
function readFlag(k: string): boolean {
  try {
    return localStorage.getItem(k) === "1";
  } catch {
    return false;
  }
}
function writeFlag(k: string, v: boolean) {
  try {
    localStorage.setItem(k, v ? "1" : "0");
  } catch {
    /* private mode */
  }
}

/* ───────────────────────────── Player placeholder ───────────────────────────── */

function PlayerPlaceholder() {
  return (
    <div
      className={`${PANEL} relative flex min-h-[280px] flex-col items-center justify-center gap-12 overflow-hidden px-24 py-40 text-center sm:aspect-video sm:min-h-0`}
    >
      {/* Soft dotted backdrop, token-coloured so it follows dark mode. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--color-fog)_1px,transparent_1px)] [background-size:18px_18px] [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_70%)]"
      />
      <div aria-hidden className="relative mb-12">
        <span className="flex size-[96px] items-center justify-center rounded-cards border border-accent-line bg-purple-haze text-brand shadow-card">
          <MonitorPlay className="size-[44px]" strokeWidth={1.5} />
        </span>
        <span className="absolute -top-[12px] -end-[20px] flex size-[40px] items-center justify-center rounded-pills bg-aubergine text-white shadow-card">
          <Play className="size-[16px] fill-current" />
        </span>
        <span className="absolute -bottom-[10px] -start-[22px] flex size-[36px] items-center justify-center rounded-pills border border-fog bg-pure-white text-brand shadow-card">
          <Paperclip className="size-[16px]" />
        </span>
      </div>
      <h2 className="relative text-title font-bold text-strong">اختر فيديو من محتوى المحاضرة</h2>
      <p className="relative max-w-[28rem] text-body-sm text-mid-gray">
        ستجد تحت الفيديو ملاحظاتك ومكانًا لسؤال المدرس.
      </p>
    </div>
  );
}

/* ───────────────────────────── Content panel ───────────────────────────── */

/** Arabic count: 1 → one, 2 → dual, 3-10 → plural, 0 and 11+ → singular. */
function countOf(n: number, [one, two, few, many]: [string, string, string, string]) {
  if (n === 1) return one;
  if (n === 2) return two;
  const tail = n % 100;
  return (
    <>
      {num(n)} {tail >= 3 && tail <= 10 ? few : many}
    </>
  );
}
const TIMES: [string, string, string, string] = ["مرة واحدة", "مرتان", "مرات", "مرة"];

function PanelTitle({ children, meta }: { children: ReactNode; meta?: ReactNode }) {
  return (
    <div className="mb-10 flex items-baseline justify-between gap-8 border-b border-carbon/15 px-4 pb-10">
      <h2 className="text-title font-bold text-strong">{children}</h2>
      {meta != null && <span className="text-caption font-semibold text-charcoal">{meta}</span>}
    </div>
  );
}

function ContentPanel({
  content,
  loading,
  lectureId,
  openId,
  onToggle,
  activeId,
  completed,
  grants,
  pendingId,
  onWatch,
}: {
  content: CatalogLectureContent | undefined;
  loading: boolean;
  lectureId: string;
  openId: string | null;
  onToggle: (itemId: string) => void;
  activeId: string | null;
  completed: ReadonlySet<string>;
  grants: Record<string, PlayGrant>;
  pendingId: string | null;
  onWatch: (item: CatalogItem) => void;
}) {
  const items = content?.items ?? [];
  // The server blocks everything after the first exam not taken yet, so the
  // item right before the first blocked one is that exam.
  const firstBlocked = items.findIndex((it) => it.blocked);
  const current = firstBlocked > 0 ? items[firstBlocked - 1] : undefined;
  return (
    <section>
      <PanelTitle meta={content && items.length > 0 ? countOf(items.length, ["عنصر واحد", "عنصران", "عناصر", "عنصر"]) : undefined}>
        محتوى المحاضرة
      </PanelTitle>
      {loading ? (
        <Loader />
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-6 px-12 py-24 text-center">
          <PlayCircle className="size-[22px] text-mid-gray" aria-hidden />
          <p className="text-body-sm font-semibold text-strong">لا يوجد محتوى في هذه المحاضرة بعد</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-4">
          {items.map((it, i) => (
            <ItemRow
              key={it.id}
              item={it}
              last={i === items.length - 1}
              lectureId={lectureId}
              open={openId === it.id}
              onToggle={() => onToggle(it.id)}
              playing={activeId === it.id}
              completed={completed.has(it.id)}
              waitingFor={current?.title}
              grant={grants[it.id]}
              loading={pendingId === it.id}
              busy={pendingId != null}
              onWatch={() => onWatch(it)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function StatRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-4">
      <dt className="text-charcoal">{label}</dt>
      <dd className="font-semibold text-strong">{children}</dd>
    </div>
  );
}

const num = (n: number | string) => (
  <bdi dir="ltr" className="font-numeric">
    {n}
  </bdi>
);

function ItemRow({
  item,
  last,
  lectureId,
  open,
  onToggle,
  playing,
  completed,
  waitingFor,
  grant,
  loading,
  busy,
  onWatch,
}: {
  waitingFor: string | undefined;
  item: CatalogItem;
  last: boolean;
  lectureId: string;
  open: boolean;
  onToggle: () => void;
  playing: boolean;
  completed: boolean;
  grant: PlayGrant | undefined;
  loading: boolean;
  busy: boolean;
  onWatch: () => void;
}) {
  const uid = useId();
  const panelId = `${uid}-panel`;
  const headId = `${uid}-head`;
  const isVideo = item.type === "video";

  // Exam details load lazily the first time the row is opened (then cached).
  const examQ = useQuery({
    queryKey: ["exam-info", item.id],
    queryFn: () => getExamInfo(item.id),
    enabled: !isVideo && !item.blocked && open,
    staleTime: 30_000,
  });
  const exam = examQ.data;

  // Server-side progress (survives reloads) + anything finished this visit.
  const done = completed || item.completed;
  // Waits behind an exam, also when it was finished before the teacher put that exam in front of it.
  const blocked = item.blocked;
  const StatusIcon = done ? Check : blocked ? Lock : isVideo ? Play : CircleHelp;
  const circle = done
    ? "bg-success-soft text-success-fg"
    : blocked
      ? "border-2 border-carbon/20 bg-canvas text-charcoal"
      : playing
        ? "bg-aubergine text-white"
        : "border-2 border-aubergine bg-canvas text-brand";
  const status = done ? "مكتمل" : blocked ? "يفتح بعد الامتحان" : undefined;

  // Views: the latest play grant if one was issued this visit, else the server's count.
  const viewsUsed = grant ? grant.views_used : (item.views_used ?? 0);
  const maxViews = grant ? grant.max_views : item.max_views;
  const remaining = maxViews != null ? Math.max(0, maxViews - viewsUsed) : null;
  const examMinutes = exam?.duration_minutes ?? item.duration_minutes;
  const usedUp = exam != null && !exam.resumable && exam.max_attempts != null && exam.attempts_used >= exam.max_attempts;

  return (
    <li className="relative">
      {/* The path between steps: content opens in order, so the line reads as progress. */}
      {!last && (
        <span
          aria-hidden
          className={`pointer-events-none absolute start-[31px] top-[54px] -bottom-[10px] w-[2px] rounded-full ${done ? "bg-aubergine/50" : "bg-carbon/20"}`}
        />
      )}
      <button
        type="button"
        id={headId}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className={`relative flex w-full items-center gap-12 rounded-[12px] px-12 py-10 text-start transition-colors ${
          playing ? "bg-purple-haze" : "hover:bg-purple-haze"
        } ${FOCUS}`}
      >
        {playing && <span aria-hidden className="absolute inset-y-[10px] -start-[1px] w-[3px] rounded-full bg-aubergine" />}
        <span className={`relative flex size-[40px] shrink-0 items-center justify-center rounded-pills ${circle}`}>
          <StatusIcon className={`size-[18px] ${StatusIcon === Play ? "fill-current" : ""}`} aria-hidden />
          {status && <span className="sr-only">{status}</span>}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block text-body font-bold ${blocked && !done ? "text-charcoal" : "text-strong"}`}>{item.title}</span>
          <span className="mt-[2px] flex flex-wrap items-center gap-6 text-caption text-charcoal">
            {isVideo ? "فيديو" : "امتحان"}
            {isVideo && item.duration_seconds != null && item.duration_seconds > 0 && (
              <>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-4">
                  <Clock className="size-[12px]" aria-hidden />
                  {num(clock(item.duration_seconds))}
                </span>
              </>
            )}
            {!isVideo && examMinutes != null && examMinutes > 0 && (
              <>
                <span aria-hidden>·</span>
                <span>{num(examMinutes)} دقيقة</span>
              </>
            )}
            {playing && (
              <>
                <span aria-hidden>·</span>
                <span className="font-semibold text-strong">قيد التشغيل</span>
              </>
            )}
            {blocked && (
              <>
                <span aria-hidden>·</span>
                <span>يفتح بعد الامتحان</span>
              </>
            )}
          </span>
        </span>
        <ChevronDown
          className={`size-[18px] shrink-0 text-charcoal transition-transform duration-300 ${open ? "rotate-180" : ""}`}
          aria-hidden
        />
      </button>

      <Collapse open={open} id={panelId} labelledBy={headId} className="pb-12 pe-12 ps-[64px] pt-4">
        {blocked ? (
          <p className="text-body-sm text-charcoal">
            {waitingFor ? (
              <>
                يفتح كل ما بعد <span className="font-semibold text-strong">«{waitingFor}»</span> بعد أن تؤدي هذا الامتحان.
              </>
            ) : (
              "يفتح كل ما بعد الامتحان السابق بعد أن تؤديه."
            )}
          </p>
        ) : isVideo ? (
          <div className="flex flex-col gap-10">
            <dl className="flex flex-wrap gap-x-16 gap-y-4 text-body-sm">
              <StatRow label="شاهدته">{countOf(viewsUsed, TIMES)}</StatRow>
              <StatRow label="المتبقي">{remaining != null ? countOf(remaining, TIMES) : "بلا حد"}</StatRow>
            </dl>
            {remaining === 0 && <p className="text-caption text-danger-fg">استنفدت جميع مرات المشاهدة لهذا الفيديو.</p>}
            {!playing && (
              <button type="button" onClick={onWatch} disabled={busy && !loading} className={`${PRIMARY} self-start !px-16 !py-8`}>
                {loading ? <Loader2 className="size-[16px] animate-spin" aria-hidden /> : <Play className="size-[14px] fill-current" aria-hidden />}
                مشاهدة الفيديو
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-10">
            {examQ.isLoading ? (
              <Loader />
            ) : exam ? (
              <dl className="flex flex-wrap gap-x-16 gap-y-4 text-body-sm">
                <StatRow label="المدة">{exam.duration_minutes > 0 ? <>{num(exam.duration_minutes)} دقيقة</> : "بلا وقت محدد"}</StatRow>
                <StatRow label="المحاولات">
                  {exam.max_attempts != null ? num(`${exam.attempts_used} / ${exam.max_attempts}`) : "بلا حد"}
                </StatRow>
                <StatRow label="نسبة النجاح">{num(`${exam.pass_percentage}%`)}</StatRow>
                {exam.best_score != null && <StatRow label="أفضل نتيجة">{num(`${Math.round(exam.best_score)}%`)}</StatRow>}
              </dl>
            ) : examQ.isError ? (
              <p className="flex flex-wrap items-center gap-8 text-caption text-danger-fg">
                تعذّر تحميل بيانات الامتحان
                <button type="button" onClick={() => examQ.refetch()} className={`font-semibold text-brand hover:underline ${FOCUS}`}>
                  إعادة المحاولة
                </button>
              </p>
            ) : null}
            {usedUp && <p className="text-caption text-danger-fg">لا توجد محاولات متبقية لهذا الامتحان.</p>}
            {/* The exam page goes back to this entry (not a new one) when it is done. */}
            <Link to={`/user/exams/${item.id}`} state={{ fromLecture: lectureId }} className={`${PRIMARY} self-start !px-16 !py-8`}>
              <CircleHelp className="size-[16px]" aria-hidden />
              {exam?.resumable ? "أكمل الامتحان" : usedUp ? "صفحة الامتحان" : "ابدأ الامتحان"}
            </Link>
          </div>
        )}
      </Collapse>
    </li>
  );
}

/* ───────────────────────────── Materials panel ───────────────────────────── */

function MaterialsPanel({
  content,
  loading,
  downloadingId,
  onDownload,
}: {
  content: CatalogLectureContent | undefined;
  loading: boolean;
  downloadingId: string | null;
  onDownload: (m: { id: string; title: string }) => void;
}) {
  const materials = content?.materials ?? [];
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  return (
    <section>
      <PanelTitle meta={content && materials.length > 0 ? countOf(materials.length, ["ملف واحد", "ملفان", "ملفات", "ملف"]) : undefined}>
        ملفات المحاضرة
      </PanelTitle>
      {loading ? (
        <Loader />
      ) : materials.length === 0 ? (
        <p className="flex items-center gap-8 px-12 py-8 text-body-sm text-charcoal">
          <Paperclip className="size-[14px] shrink-0" aria-hidden />
          لا توجد ملفات مرفقة بهذه المحاضرة
        </p>
      ) : (
        <ul className="flex flex-col">
          {materials.map((m, i) => {
            const busy = downloadingId === m.id;
            const kindLabel = KIND_LABEL[fileKind(m.file_type, m.title)];
            return (
              <li key={m.id} className="flex items-center gap-4 rounded-[12px] transition-colors hover:bg-purple-haze">
                <button
                  type="button"
                  onClick={() => setPreviewIndex(i)}
                  aria-label={`معاينة ${m.title}`}
                  title="معاينة"
                  className={`flex min-w-0 flex-1 items-center gap-12 rounded-[12px] px-12 py-10 text-start ${FOCUS}`}
                >
                  <MaterialTypeIcon mime={m.file_type} name={m.title} className="size-[20px] shrink-0 text-charcoal" />
                  <span className="flex min-w-0 flex-col">
                    <span className="break-words text-body font-bold text-strong">{m.title}</span>
                    <span className="text-caption text-charcoal">{kindLabel}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onDownload(m)}
                  disabled={busy}
                  aria-label={`تنزيل ${m.title}`}
                  title="تنزيل"
                  className={`me-6 inline-flex size-[36px] shrink-0 items-center justify-center rounded-[8px] text-brand transition hover:bg-pure-white disabled:opacity-60 ${FOCUS}`}
                >
                  {busy ? <Loader2 className="size-[16px] animate-spin" aria-hidden /> : <Download className="size-[16px]" aria-hidden />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <FilePreview files={materials} index={previewIndex} onIndexChange={setPreviewIndex} onClose={() => setPreviewIndex(null)} />
    </section>
  );
}
