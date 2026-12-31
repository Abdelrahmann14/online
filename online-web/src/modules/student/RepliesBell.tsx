import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { Bell, BookOpen, CheckCheck, ClipboardCheck, FileText, MessageCircle, PlayCircle, School, Tag } from "@/components/icons";
import { useAvatarUrl } from "@/components/Avatar";
import { PushOffer } from "@/components/DeviceSetup";
import { ErrorState, Loader } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { formatMoney, TIME_ZONE } from "@/lib/format";
import { clearDeviceNotifications, setDeviceBadge } from "@/lib/push";
import { markRepliesRead, myReplies, type MyReply } from "./feedbackApi";
import { markNewLecturesRead, newLectures, type Notice } from "./catalog";

export const REPLIES_KEY = ["my-replies"] as const;
export const NEW_LECTURES_KEY = ["new-lectures"] as const;

/** One bell row: a teacher's reply, or something new in the student's grade. */
type Row = { kind: "reply"; at: string; r: MyReply } | { kind: "new"; at: string; n: Notice };

/** Toasts once when a count goes up while the student is around; the badge keeps it. */
function useRiseToast(count: number, ready: boolean, text: string) {
  const seen = useRef<number | null>(null);
  useEffect(() => {
    if (!ready) return;
    if (seen.current != null && count > seen.current) {
      toast(text, { icon: "🔔" });
    }
    seen.current = count;
  }, [ready, count, text]);
}

/** Header bell: the teacher's replies to this student's questions on videos,
 *  and new lectures released in their grade (so they can open or buy them). */
export function RepliesBell({ className = "" }: { className?: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const q = useQuery({ queryKey: REPLIES_KEY, queryFn: myReplies, refetchInterval: 30_000 });
  const lq = useQuery({ queryKey: NEW_LECTURES_KEY, queryFn: newLectures, refetchInterval: 60_000 });
  const replyUnread = q.data?.unread ?? 0;
  const lectureUnread = lq.data?.unread ?? 0;
  const unread = replyUnread + lectureUnread;
  const items = useMemo<Row[]>(
    () =>
      [
        ...(q.data?.items ?? []).map((r): Row => ({ kind: "reply", at: r.created_at, r })),
        ...(lq.data?.items ?? []).map((n): Row => ({ kind: "new", at: n.at, n })),
      ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()),
    [q.data, lq.data],
  );

  useRiseToast(replyUnread, !!q.data, "ردّ المدرس على سؤالك");
  useRiseToast(lectureUnread, !!lq.data, "يوجد محتوى جديد في الإشعارات");

  // The installed app's icon carries the same count.
  useEffect(() => {
    if (q.data && lq.data) setDeviceBadge(unread);
  }, [q.data, lq.data, unread]);
  // Opening the bell reads the device's banners too.
  useEffect(() => {
    if (open) void clearDeviceNotifications();
  }, [open]);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Both lists come newest first. Only up to what is on screen is marked: one
  // that arrived since the last look has not been seen.
  const newestReply = q.data?.items[0]?.created_at;
  const newestNotice = lq.data?.items[0]?.at;
  const readAll = useMutation({
    mutationFn: () =>
      Promise.all([
        replyUnread > 0 && newestReply ? markRepliesRead(newestReply) : null,
        lectureUnread > 0 && newestNotice ? markNewLecturesRead(newestNotice) : null,
      ]),
    onError: (e) => toast.error(errorMessage(e, "تعذّر تعليم الإشعارات كمقروءة")),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: REPLIES_KEY });
      qc.invalidateQueries({ queryKey: NEW_LECTURES_KEY });
    },
  });
  // «جديد» notices clear together (one "seen up to" mark): opening any of them clears the rest.
  const readLectures = useMutation({
    mutationFn: markNewLecturesRead,
    onSuccess: () => qc.invalidateQueries({ queryKey: NEW_LECTURES_KEY }),
  });

  const go = (r: MyReply) => {
    setOpen(false);
    navigate(`/user/lectures/${r.lecture_id}`, { state: { questionsFor: { itemId: r.video_item_id, title: r.video_title } } });
  };
  const goNotice = (n: Notice) => {
    setOpen(false);
    if (lectureUnread > 0 && newestNotice) readLectures.mutate(newestNotice);
    navigate(noticeLink(n));
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unread > 0 ? `الإشعارات، ${unread} جديد` : "الإشعارات"}
        className={`relative ${className}`}
      >
        <Bell className="size-[20px]" aria-hidden />
        {unread > 0 && (
          <span className="absolute -end-[2px] -top-[2px] flex h-[18px] min-w-[18px] items-center justify-center rounded-pills bg-white px-4 font-numeric text-eyebrow font-semibold text-aubergine ring-2 ring-ink">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="الإشعارات"
          // Phones: across the screen. Hanging from the bell, which is not at the edge, it ran off the side.
          className="fixed inset-x-16 top-[76px] z-40 flex max-h-[70vh] flex-col sm:absolute sm:inset-x-auto sm:end-0 sm:top-[calc(100%+8px)] sm:w-[24rem] rounded-cards border border-fog bg-pure-white text-start text-strong shadow-pop animate-fade-in-up"
        >
          <div className="flex items-center justify-between gap-8 border-b border-fog px-16 py-12">
            <p className="text-body font-bold">الإشعارات</p>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => readAll.mutate()}
                disabled={readAll.isPending}
                className="inline-flex items-center gap-6 rounded-[8px] px-8 py-4 text-caption font-semibold text-brand hover:bg-purple-haze disabled:opacity-60"
              >
                <CheckCheck className="size-[14px]" aria-hidden />
                علّم الكل كمقروء
              </button>
            )}
          </div>

          <div className="overflow-y-auto overscroll-contain p-6">
            <PushOffer className="m-4 mb-8" />
            {(q.isLoading || lq.isLoading) && items.length === 0 ? (
              <Loader />
            ) : items.length === 0 && (q.isError || lq.isError) ? (
              <ErrorState
                message="تعذّر تحميل الإشعارات"
                error={q.error ?? lq.error}
                onRetry={() => {
                  void q.refetch();
                  void lq.refetch();
                }}
              />
            ) : items.length === 0 ? (
              <div className="flex flex-col items-center gap-6 px-16 py-32 text-center">
                <span className="flex size-[44px] items-center justify-center rounded-full bg-purple-haze" aria-hidden>
                  <MessageCircle className="size-[20px]" />
                </span>
                <p className="text-body-sm font-semibold">لا توجد إشعارات بعد</p>
                <p className="text-caption text-charcoal">ستجد هنا المحتوى الجديد وردود المدرس على أسئلتك.</p>
              </div>
            ) : (
              <ul className="flex flex-col gap-[2px]">
                {items.map((n) =>
                  n.kind === "reply" ? (
                    <li key={`r-${n.r.id}`}>
                      <ReplyRow r={n.r} onOpen={() => go(n.r)} />
                    </li>
                  ) : (
                    <li key={`${n.n.kind}-${n.n.id}`}>
                      <NoticeRow n={n.n} onOpen={() => goNotice(n.n)} />
                    </li>
                  ),
                )}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ReplyRow({ r, onOpen }: { r: MyReply; onOpen: () => void }) {
  const src = useAvatarUrl(r.author_id ? `/comments/avatar/${r.author_id}` : null, r.author_avatar);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`flex w-full items-start gap-10 rounded-[12px] px-10 py-10 text-start hover:bg-purple-haze focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/40 ${
        r.read ? "" : "bg-purple-haze/50"
      }`}
    >
      {src ? (
        <img src={src} alt="" className="size-[36px] shrink-0 rounded-full object-cover" />
      ) : (
        <span aria-hidden className="flex size-[36px] shrink-0 items-center justify-center rounded-full bg-aubergine text-body-sm font-semibold text-white">
          {r.author_name.trim()[0] ?? "؟"}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-body-sm leading-snug">
          <span className="font-semibold">{r.author_name}</span> رد على سؤالك في <span className="font-semibold">«{r.video_title}»</span>
        </span>
        <span className="mt-[2px] line-clamp-2 block text-caption text-charcoal">{r.body}</span>
        <span className="mt-4 block text-eyebrow text-mid-gray">
          {r.lecture_name} · {ago(r.created_at)}
        </span>
      </span>
      {!r.read && <span className="mt-[6px] size-[8px] shrink-0 rounded-full bg-aubergine" aria-label="جديد" />}
    </button>
  );
}

/** Where a notice leads. A lecture open to the student opens itself; any other,
 *  its row on the course page, where it is bought or (free) opened. */
function noticeLink(n: Notice): string {
  const row = `/user/courses/${n.course_id}?lecture=${n.lecture_id}`;
  switch (n.kind) {
    case "course":
      return `/user/courses/${n.id}`;
    case "offer":
      return "/user/offers";
    case "item":
    default:
      return n.enrolled ? `/user/lectures/${n.lecture_id}` : row;
  }
}

const ITEM_TEXT = { video: "فيديو جديد", exam: "امتحان جديد", file: "ملف جديد" } as const;
const ITEM_ICON = { video: PlayCircle, exam: ClipboardCheck, file: FileText } as const;

function NoticeRow({ n, onOpen }: { n: Notice; onOpen: () => void }) {
  const type = n.course_type === "center" ? "سنتر" : "أونلاين";
  const money = (v: number | null) => (
    <span className="font-numeric font-semibold text-money">{v != null && v > 0 ? formatMoney(v) : "مجانية"}</span>
  );
  let Icon = n.course_type === "center" ? School : PlayCircle;
  let head: string;
  let sub: ReactNode;
  if (n.kind === "course") {
    Icon = BookOpen;
    head = "كورس جديد";
    sub = `كورس ${type}`;
  } else if (n.kind === "offer") {
    Icon = Tag;
    head = "عرض جديد";
    sub = <>العرض كاملًا بـ {money(n.price)}</>;
  } else if (n.kind === "item") {
    const t = n.item_type ?? "video";
    Icon = ITEM_ICON[t];
    head = ITEM_TEXT[t];
    sub = `في محاضرة ${n.lecture_name}`;
  } else {
    head = "محاضرة جديدة";
    sub = (
      <>
        في كورس {n.course_name} · {n.enrolled ? "لديك بالفعل" : money(n.price)}
      </>
    );
  }
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`flex w-full items-start gap-10 rounded-[12px] px-10 py-10 text-start hover:bg-purple-haze focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/40 ${
        n.read ? "" : "bg-purple-haze/50"
      }`}
    >
      <span aria-hidden className="flex size-[36px] shrink-0 items-center justify-center rounded-full bg-purple-haze text-brand">
        <Icon className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-body-sm leading-snug">
          <span className="font-semibold">{head}:</span> «{n.title}»
        </span>
        <span className="mt-[2px] line-clamp-2 block text-caption text-charcoal">{sub}</span>
        <span className="mt-4 block text-eyebrow text-mid-gray">{ago(n.at)}</span>
      </span>
      {!n.read && <span className="mt-[6px] size-[8px] shrink-0 rounded-full bg-aubergine" aria-label="جديد" />}
    </button>
  );
}

/** "دقيقة", "دقيقتين", "5 دقائق", "12 دقيقة". */
const counted = (n: number, one: string, two: string, few: string) =>
  n === 1 ? one : n === 2 ? two : `${n} ${n <= 10 ? few : one}`;

function ago(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "الآن";
  if (mins < 60) return `منذ ${counted(mins, "دقيقة", "دقيقتين", "دقائق")}`;
  const h = Math.round(mins / 60);
  if (h < 24) return `منذ ${counted(h, "ساعة", "ساعتين", "ساعات")}`;
  return new Date(iso).toLocaleDateString("ar-EG-u-nu-latn", { day: "numeric", month: "short", timeZone: TIME_ZONE });
}
