import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { useAuth } from "@/auth/AuthContext";
import { BackLink, EmptyState, ErrorState, Loader, PageHeader, Pagination, SearchInput, TabPanel, Tabs } from "@/components/ui";
import { MessagesSquare, Phone } from "@/components/icons";
import { addSent, ChatComposer, ChatThread, useDraft, type ChatMessage } from "@/components/Chat";
import { errorMessage } from "@/lib/api";
import { TIME_ZONE } from "@/lib/format";
import { useDebounced } from "@/lib/hooks";
import { refused } from "@/modules/student/catalog";
import { commentThread, commentThreads, commentThreadSummary, replyComment, type CommentThread, type VideoComment } from "./commentsApi";

type Filter = "waiting" | "all";
const FILTER_TABS = [
  { id: "waiting", label: "بانتظار الرد" },
  { id: "all", label: "كل المحادثات" },
];
const PAGE_SIZE = 30;
const threadKey = (t: { student_id: string; video_item_id: string }) => `${t.student_id}:${t.video_item_id}`;

/** Staff inbox: every student's private questions on videos, one thread per (student, video). */
export function CommentsPage() {
  const [params, setParams] = useSearchParams();
  const filter: Filter = params.get("filter") === "all" ? "all" : "waiting";
  const openKey = params.get("t");
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim());
  const [page, setPage] = useState(0);
  // A new filter or search starts again from the first page.
  useEffect(() => setPage(0), [filter, q]);
  const threadsQ = useQuery({
    queryKey: ["comments", "threads", filter, q, page],
    queryFn: () => commentThreads({ filter, q: q || undefined, page, size: PAGE_SIZE }),
    placeholderData: (prev) => prev,
    refetchInterval: 30_000,
  });
  const threads = threadsQ.data?.content ?? [];
  // Answering empties "waiting": step back from a page that is no longer there.
  const pages = threadsQ.data?.total_pages;
  useEffect(() => {
    if (pages != null && !threadsQ.isPlaceholderData && page > 0 && page >= pages) setPage(Math.max(0, pages - 1));
  }, [pages, page, threadsQ.isPlaceholderData]);
  // Keep the open thread even when it drops out of "waiting" after a reply.
  const [pinned, setPinned] = useState<CommentThread | null>(null);
  const known = threads.find((t) => threadKey(t) === openKey) ?? (pinned && threadKey(pinned) === openKey ? pinned : null);
  // Opened by its address (a refresh, a link) while it is not on this page of the list.
  const [studentId, itemId] = openKey?.split(":") ?? [];
  const summaryQ = useQuery({
    queryKey: ["comments", "summary", studentId, itemId],
    queryFn: () => commentThreadSummary(studentId!, itemId!),
    enabled: !known && !!studentId && !!itemId && !threadsQ.isLoading,
  });
  const open = known ?? (openKey ? (summaryQ.data ?? null) : null);

  const set = (next: Record<string, string | null>, replace = true) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) (v == null ? p.delete(k) : p.set(k, v));
    setParams(p, { replace });
  };
  const pick = (t: CommentThread) => {
    setPinned(t);
    // The first one gets its own step in the history: on a phone it covers the
    // list, and the phone's back button must lead to the list, not off the page.
    set({ t: threadKey(t) }, openKey != null);
  };

  return (
    <div className="flex flex-col gap-20">
      <PageHeader
        title="أسئلة الطلاب"
      />

      <div className="grid min-h-[560px] grid-cols-1 overflow-hidden rounded-cards border border-fog bg-pure-white shadow-card lg:grid-cols-[380px_minmax(0,1fr)]">
        {/* Thread list */}
        <div className={`flex min-h-0 flex-col border-fog lg:border-e ${open ? "hidden lg:flex" : "flex"}`}>
          <div className="px-12 pt-8">
            <Tabs
              tabs={FILTER_TABS}
              active={filter}
              onChange={(id) => set({ filter: id === "all" ? "all" : null })}
            />
          </div>
          <div className="px-12 pt-12">
            <SearchInput value={search} onChange={setSearch} placeholder="ابحث باسم الطالب أو الهاتف أو الفيديو" label="بحث في الأسئلة" />
          </div>
          <TabPanel tabs={FILTER_TABS} active={filter} className="flex min-h-0 flex-col">
            {threadsQ.isLoading ? (
              <Loader />
            ) : threadsQ.isError && !threadsQ.data ? (
              <ErrorState message="تعذّر تحميل الأسئلة" error={threadsQ.error} onRetry={() => threadsQ.refetch()} />
            ) : threads.length === 0 ? (
              <EmptyState
                icon={MessagesSquare}
                title={q ? "لا توجد نتائج" : filter === "waiting" ? "لا توجد أسئلة بانتظار الرد" : "لا توجد أسئلة بعد"}
                hint={q ? "جرّب كلمة بحث أخرى." : "بمجرد أن يسأل طالب عن فيديو، سيظهر سؤاله هنا مع علامة في القائمة الجانبية."}
              />
            ) : (
              <ul className="flex max-h-[70vh] flex-col overflow-y-auto">
                {threads.map((t) => {
                  const on = open != null && threadKey(open) === threadKey(t);
                  return (
                    <li key={threadKey(t)}>
                      <button
                        type="button"
                        onClick={() => pick(t)}
                        aria-current={on ? "true" : undefined}
                        className={`flex w-full flex-col gap-4 border-b border-fog px-16 py-12 text-start transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-aubergine/40 ${
                          on ? "bg-purple-haze" : "hover:bg-purple-haze"
                        }`}
                      >
                        <span className="flex items-center justify-between gap-8">
                          <span className={`truncate text-body-sm ${t.unread > 0 ? "font-extrabold text-strong" : "font-semibold text-strong"}`}>
                            {t.student_name}
                          </span>
                          <span className="flex shrink-0 items-center gap-6">
                            {t.unread > 0 && (
                              <span className="flex h-[20px] min-w-[20px] items-center justify-center rounded-pills bg-aubergine px-6 font-numeric text-[11px] font-bold text-white">
                                {t.unread}
                              </span>
                            )}
                            <span className="text-[11px] text-mid-gray">{ago(t.last_at)}</span>
                          </span>
                        </span>
                        <span className="truncate text-caption text-mid-gray">
                          {t.course_name} · {t.lecture_name} · {t.video_title}
                        </span>
                        <span className="line-clamp-1 text-caption text-charcoal">
                          {t.last_from_staff && <span className="font-bold text-brand">الرد: </span>}
                          {t.last_body}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {threadsQ.data && (
              <div className="px-12">
                <Pagination page={threadsQ.data.number} totalPages={threadsQ.data.total_pages} onPage={setPage} />
              </div>
            )}
          </TabPanel>
        </div>

        {/* Conversation */}
        <div className={`min-h-0 flex-col ${open ? "flex" : "hidden lg:flex"}`}>
          {open ? (
            <Conversation key={threadKey(open)} thread={open} onBack={() => set({ t: null })} />
          ) : summaryQ.isError ? (
            <EmptyState icon={MessagesSquare} title="تعذّر فتح المحادثة" hint={errorMessage(summaryQ.error, "")} />
          ) : (
            <EmptyState icon={MessagesSquare} title="اختر محادثة" />
          )}
        </div>
      </div>
    </div>
  );
}

function Conversation({ thread, onBack }: { thread: CommentThread; onBack: () => void }) {
  const qc = useQueryClient();
  const { user, hasPermission } = useAuth();
  const canReply = hasPermission("reply:comments");
  const key = ["comments", "thread", thread.student_id, thread.video_item_id];
  const opened = useRef(false);
  const msgsQ = useQuery({
    queryKey: key,
    queryFn: async () => {
      const list = await commentThread(thread.student_id, thread.video_item_id);
      // Opening it cleared its unread count on the server: refresh the inbox
      // and the sidebar badge when it had unread messages or a poll brought a
      // new one, not on every poll.
      const first = !opened.current;
      opened.current = true;
      const before = qc.getQueryData<VideoComment[]>(key);
      const fromStudent = (l: VideoComment[]) => l.filter((m) => !m.from_staff).length;
      if ((first && thread.unread > 0) || (before != null && fromStudent(list) > fromStudent(before))) {
        qc.invalidateQueries({ queryKey: ["comments", "threads"] });
        qc.invalidateQueries({ queryKey: ["comments", "unread"] });
      }
      return list;
    },
    refetchInterval: 30_000,
  });
  const msgs = msgsQ.data ?? [];
  const draft = useDraft(`${user?.id}:reply:${threadKey(thread)}`);

  const reply = useMutation({
    mutationFn: (body: string) => replyComment(thread.student_id, thread.video_item_id, body),
    onSuccess: async (c, body) => {
      draft.sent(body);
      toast.success("تم إرسال الرد");
      await addSent(qc, key, c);
      // Read again: a colleague may have answered, or the student asked more, meanwhile.
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ["comments", "threads"] });
      qc.invalidateQueries({ queryKey: ["comments", "unread"] });
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر إرسال الرد")),
  });
  const chat: ChatMessage[] = msgs.map((m) => ({
    id: m.id,
    mine: m.from_staff,
    author: m.from_staff ? (m.author_name ?? "فريق المنصة") : thread.student_name,
    avatarPath: m.author_id ? `/comments/avatar/${m.author_id}` : null,
    avatarVersion: m.author_avatar,
    body: m.body,
    at_seconds: m.at_seconds,
    created_at: m.created_at,
  }));

  return (
    <>
      <div className="flex items-start gap-12 border-b border-fog px-16 py-12">
        <BackLink label="القائمة" onClick={onBack} className="lg:hidden" />
        <div className="min-w-0 flex-1">
          <p className="text-body font-bold text-strong">{thread.student_name}</p>
          <p className="flex flex-wrap items-center gap-x-10 text-caption text-mid-gray">
            {thread.student_phone && (
              <span className="inline-flex items-center gap-4">
                <Phone className="size-[12px]" aria-hidden />
                <bdi dir="ltr" className="font-numeric">
                  {thread.student_phone}
                </bdi>
              </span>
            )}
            <span className="min-w-0 break-words">
              {thread.course_name} · {thread.lecture_name} · {thread.video_title}
            </span>
          </p>
        </div>
      </div>

      <div className="flex min-h-[320px] flex-1 flex-col bg-canvas/60">
        {msgsQ.isError && (!msgsQ.data || refused(msgsQ.error)) ? (
          <ErrorState message="تعذّر تحميل المحادثة" error={msgsQ.error} onRetry={() => msgsQ.refetch()} />
        ) : (
          <ChatThread
            messages={chat}
            loading={msgsQ.isLoading}
            empty={{ title: "المحادثة فارغة", hint: "لا توجد رسائل بعد." }}
            className="max-h-[60vh] flex-1 p-16 sm:p-20"
          />
        )}
      </div>

      {canReply ? (
        <div className="border-t border-fog p-12 sm:p-16">
          <ChatComposer
            id="reply"
            label="ردك"
            value={draft.text}
            onChange={draft.write}
            onSend={() => reply.mutate(draft.text.trim())}
            sending={reply.isPending}
            placeholder={`اكتب ردك على ${thread.student_name}…`}
            sendLabel="رد"
          />
        </div>
      ) : (
        <p className="border-t border-fog p-12 text-center text-caption text-mid-gray">ليست لديك صلاحية الرد على أسئلة الطلاب.</p>
      )}
    </>
  );
}

function ago(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "الآن";
  if (mins < 60) return `منذ ${mins} د`;
  const h = Math.round(mins / 60);
  if (h < 24) return `منذ ${h} س`;
  return new Date(iso).toLocaleDateString("ar-EG-u-nu-latn", { day: "numeric", month: "short", timeZone: TIME_ZONE });
}
