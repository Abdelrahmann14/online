import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { useAuth } from "@/auth/AuthContext";
import { Button, ConfirmDialog, ErrorState, Loader, TabPanel } from "@/components/ui";
import { Clock, Download, Loader2, Lock, MessageCircle, NotebookPen, Pencil, Trash2 } from "@/components/icons";
import { errorMessage } from "@/lib/api";
import { downloadNotesPdf } from "@/lib/notesPdf";
import { addSent, ChatComposer, ChatThread, MAX_TEXT, TooLong, useDraft, type ChatMessage } from "@/components/Chat";
import {
  addNote,
  askQuestion,
  deleteNote,
  listNotes,
  myThread,
  updateNote,
  type MyReply,
  type VideoComment,
  type VideoNote,
} from "./feedbackApi";
import { refused } from "./catalog";
import { clock, type PlayerHandle } from "./VideoPlayer";
import { REPLIES_KEY } from "./RepliesBell";

type Tab = "notes" | "questions";

/** One field holding the text and its options: textarea on top, options + send below. */
const COMPOSER = "field-box flex flex-col !p-0";
const COMPOSER_BAR = "flex flex-wrap items-center justify-between gap-12 px-12 pb-10 pt-4";

/** Under the player: the student's own notes, and their private questions to the teacher. */
export function VideoStudyPanel({
  lectureId,
  lectureName,
  itemId,
  videoTitle,
  player,
  initialTab = "notes",
}: {
  lectureId: string;
  lectureName: string;
  itemId: string;
  videoTitle: string;
  /** Null when the panel is open without the video playing: no moment to pin or jump to. */
  player: RefObject<PlayerHandle | null> | null;
  initialTab?: Tab;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const uid = useId();
  const tabs: { id: Tab; label: string; icon: typeof NotebookPen }[] = [
    { id: "notes", label: "ملاحظاتي", icon: NotebookPen },
    { id: "questions", label: "اسأل المدرس", icon: MessageCircle },
  ];
  return (
    <section className="pt-8">
      <div role="tablist" aria-label="المذاكرة على الفيديو" className="no-scrollbar flex gap-4 overflow-x-auto border-b border-carbon/15 sm:gap-8">
        {tabs.map((t) => {
          const on = t.id === tab;
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              id={`${uid}-${t.id}`}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={`${uid}-panel`}
              onClick={() => setTab(t.id)}
              className={`-mb-px flex shrink-0 items-center gap-6 whitespace-nowrap border-b-[3px] px-8 py-12 text-body-sm font-bold transition sm:gap-8 sm:px-12 sm:text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-aubergine/40 ${
                on ? "border-strong text-strong" : "border-transparent text-charcoal hover:text-strong"
              }`}
            >
              <Icon className="size-[18px]" aria-hidden />
              {t.label}
            </button>
          );
        })}
      </div>
      <TabPanel tabs={tabs} active={tab} id={`${uid}-panel`} labelledBy={`${uid}-${tab}`} className="pt-20">
        {tab === "notes" ? (
          <NotesTab lectureId={lectureId} lectureName={lectureName} itemId={itemId} videoTitle={videoTitle} player={player} />
        ) : (
          <QuestionsTab lectureId={lectureId} itemId={itemId} player={player} />
        )}
      </TabPanel>
    </section>
  );
}

/* ───────────────────────────── Notes ───────────────────────────── */

function NotesTab({
  lectureId,
  lectureName,
  itemId,
  videoTitle,
  player,
}: {
  lectureId: string;
  lectureName: string;
  itemId: string;
  videoTitle: string;
  player: RefObject<PlayerHandle | null> | null;
}) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const key = ["video-notes", itemId];
  const notesQ = useQuery({ queryKey: key, queryFn: () => listNotes(lectureId, itemId) });
  const notes = notesQ.data ?? [];
  const draft = useDraft(`${user?.id}:note:${itemId}`);
  const [pin, setPin] = useState(true);
  const [editing, setEditing] = useState<VideoNote | null>(null);
  const [removing, setRemoving] = useState<VideoNote | null>(null);
  const [exporting, setExporting] = useState(false);
  const listEnd = useRef<HTMLLIElement>(null);

  const add = useMutation({
    mutationFn: (v: { body: string; at: number | null }) => addNote(lectureId, itemId, v.body, v.at),
    onSuccess: async (n, v) => {
      draft.sent(v.body);
      await addSent(qc, key, n);
      requestAnimationFrame(() => listEnd.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر حفظ الملاحظة")),
  });

  const save = useMutation({
    mutationFn: (v: { id: string; body: string }) => updateNote(v.id, v.body),
    onSuccess: (n) => {
      qc.setQueryData<VideoNote[]>(key, (old) => (old ?? []).map((x) => (x.id === n.id ? n : x)));
      setEditing(null);
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر تعديل الملاحظة")),
  });

  const remove = async (n: VideoNote) => {
    try {
      await deleteNote(n.id);
      qc.setQueryData<VideoNote[]>(key, (old) => (old ?? []).filter((x) => x.id !== n.id));
      toast.success("تم مسح الملاحظة");
    } catch (e) {
      toast.error(errorMessage(e, "تعذّر مسح الملاحظة"));
    }
  };

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!draft.text.trim() || add.isPending) return;
    add.mutate({ body: draft.text.trim(), at: pin ? (player?.current?.currentTime() ?? null) : null });
  };

  const exportPdf = async () => {
    setExporting(true);
    try {
      await downloadNotesPdf(
        {
          title: lectureName,
          subtitle: videoTitle,
          owner: `${user?.first_name ?? ""} ${user?.second_name ?? ""}`.trim(),
          notes,
        },
        `ملخص - ${videoTitle}`,
      );
    } catch {
      toast.error("تعذّر تجهيز ملف الملاحظات");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex flex-col gap-16">
      {notes.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-12">
          <p className="text-body-sm text-charcoal">
            <bdi dir="ltr" className="font-numeric font-semibold text-strong">{notes.length}</bdi>{" "}
            {notes.length === 1 ? "ملاحظة" : notes.length <= 10 ? "ملاحظات" : "ملاحظة"} على هذا الفيديو
          </p>
          <button
            type="button"
            onClick={exportPdf}
            disabled={exporting}
            className="inline-flex items-center gap-6 rounded-[8px] px-8 py-6 text-body-sm font-semibold text-brand transition hover:bg-purple-haze disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/40"
          >
            {exporting ? <Loader2 className="size-[16px] animate-spin" aria-hidden /> : <Download className="size-[16px]" aria-hidden />}
            تنزيل ملخص PDF
          </button>
        </div>
      )}

      {notesQ.isLoading ? (
        <Loader />
      ) : notesQ.isError && (!notesQ.data || refused(notesQ.error)) ? (
        // Never as an empty list: the student would think their notes are gone.
        <ErrorState message="تعذّر تحميل ملاحظاتك" error={notesQ.error} onRetry={() => notesQ.refetch()} />
      ) : notes.length === 0 ? (
        <div className="flex items-start gap-12 py-4">
          <NotebookPen className="mt-[2px] size-[22px] shrink-0 text-charcoal" aria-hidden />
          <div>
            <p className="text-body font-bold text-strong">اكتب ملاحظاتك أثناء المذاكرة</p>
            <p className="text-body-sm text-charcoal">يمكنك لاحقًا تنزيلها كلها في ملف PDF واحد كملخص لك.</p>
          </div>
        </div>
      ) : (
        <ol className="flex max-h-[460px] flex-col divide-y divide-carbon/15 overflow-y-auto border-y border-carbon/15 pe-4">
          {notes.map((n, i) => (
            <li key={n.id} className="group flex gap-12 py-12">
              <span className="w-[24px] shrink-0 pt-[2px] text-center font-numeric text-body font-bold text-charcoal">{i + 1}</span>
              <div className="min-w-0 flex-1">
                {n.at_seconds != null && <TimeChip seconds={n.at_seconds} onSeek={player ? (s) => player.current?.seek(s) : undefined} />}
                {editing?.id === n.id ? (
                  <EditNote
                    initial={n.body}
                    saving={save.isPending}
                    onCancel={() => setEditing(null)}
                    onSave={(body) => save.mutate({ id: n.id, body })}
                  />
                ) : (
                  <p dir="auto" className="whitespace-pre-wrap break-words text-body text-strong">{n.body}</p>
                )}
              </div>
              {editing?.id !== n.id && (
                <div className="flex shrink-0 items-start gap-4 opacity-100 transition sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
                  <IconBtn label="تعديل الملاحظة" onClick={() => setEditing(n)}>
                    <Pencil className="size-[15px]" />
                  </IconBtn>
                  <IconBtn label="مسح الملاحظة" onClick={() => setRemoving(n)} danger>
                    <Trash2 className="size-[15px]" />
                  </IconBtn>
                </div>
              )}
            </li>
          ))}
          <li ref={listEnd} aria-hidden className="h-0 !border-0" />
        </ol>
      )}

      <form onSubmit={submit} className={COMPOSER}>
        <label htmlFor="new-note" className="sr-only">
          ملاحظة جديدة
        </label>
        <AutoTextarea
          id="new-note"
          bare
          value={draft.text}
          onChange={draft.write}
          onSubmit={submit}
          placeholder="اكتب ملاحظة جديدة…"
          maxLength={MAX_TEXT}
        />
        <div className={COMPOSER_BAR}>
          {player && (
            <label className="flex cursor-pointer items-center gap-8 text-caption text-charcoal">
              <input type="checkbox" checked={pin} onChange={(e) => setPin(e.target.checked)} className="size-[16px] accent-aubergine" />
              اربطها بالدقيقة الحالية من الفيديو
            </label>
          )}
          <div className="ms-auto flex items-center gap-10">
            <span className="hidden text-caption text-charcoal sm:inline">
              <bdi dir="ltr">Ctrl + Enter</bdi> للحفظ
            </span>
            <Button type="submit" loading={add.isPending} disabled={!draft.text.trim()}>
              {!add.isPending && <NotebookPen className="size-[16px]" aria-hidden />}
              إضافة الملاحظة
            </Button>
          </div>
        </div>
      </form>
      {draft.text.length >= MAX_TEXT && <TooLong />}

      <ConfirmDialog
        open={removing != null}
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          if (removing) await remove(removing);
          setRemoving(null);
        }}
        title="مسح الملاحظة؟"
        message="سيتم مسح الملاحظة نهائيًا."
        confirmLabel="مسح"
        danger
      />
    </div>
  );
}

function EditNote({
  initial,
  saving,
  onCancel,
  onSave,
}: {
  initial: string;
  saving: boolean;
  onCancel: () => void;
  onSave: (body: string) => void;
}) {
  const [v, setV] = useState(initial);
  const submit = () => v.trim() && onSave(v.trim());
  return (
    <div className="flex flex-col gap-8">
      <AutoTextarea value={v} onChange={setV} onSubmit={submit} autoFocus maxLength={MAX_TEXT} />
      {v.length >= MAX_TEXT && <TooLong />}
      <div className="flex gap-8">
        <Button className="!px-16 !py-6" onClick={submit} loading={saving} disabled={!v.trim()}>
          حفظ
        </Button>
        <Button variant="ghost" className="!px-16 !py-6" onClick={onCancel} disabled={saving}>
          إلغاء
        </Button>
      </div>
    </div>
  );
}

/* ───────────────────────────── Questions ───────────────────────────── */

function QuestionsTab({ lectureId, itemId, player }: { lectureId: string; itemId: string; player: RefObject<PlayerHandle | null> | null }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const key = ["video-thread", itemId];
  // Replies can land while the student is still here.
  const threadQ = useQuery({
    queryKey: key,
    queryFn: async () => {
      const list = await myThread(lectureId, itemId);
      // Opening the thread marks its replies read: refresh the header bell when
      // it shows one unread here or a poll brought a new reply, not every poll.
      const before = qc.getQueryData<VideoComment[]>(key);
      const replies = (l: VideoComment[]) => l.filter((m) => m.from_staff).length;
      const bell = qc.getQueryData<{ items: MyReply[] }>(REPLIES_KEY);
      const unreadHere = bell?.items.some((r) => !r.read && r.video_item_id === itemId) ?? false;
      if (unreadHere || (before != null && replies(list) > replies(before))) qc.invalidateQueries({ queryKey: REPLIES_KEY });
      return list;
    },
    refetchInterval: 30_000,
  });
  const msgs = threadQ.data ?? [];
  const draft = useDraft(`${user?.id}:question:${itemId}`);
  const [pin, setPin] = useState(true);

  const ask = useMutation({
    mutationFn: (v: { body: string; at: number | null }) => askQuestion(lectureId, itemId, v.body, v.at),
    onSuccess: async (c, v) => {
      draft.sent(v.body);
      toast.success("تم إرسال سؤالك إلى المدرس");
      await addSent(qc, key, c);
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر إرسال السؤال")),
  });

  const chat: ChatMessage[] = msgs.map((m) => ({
    id: m.id,
    mine: !m.from_staff,
    author: m.from_staff ? (m.author_name ?? "المدرس") : "أنت",
    avatarPath: m.from_staff ? (m.author_id ? `/comments/avatar/${m.author_id}` : null) : "/profile/avatar",
    avatarVersion: m.from_staff ? m.author_avatar : (user?.avatar_version ?? null),
    body: m.body,
    at_seconds: m.at_seconds,
    created_at: m.created_at,
  }));

  return (
    <div className="flex flex-col gap-16">
      <p className="flex items-start gap-8 text-body-sm text-charcoal">
        <Lock className="mt-[3px] size-[14px] shrink-0" aria-hidden />
        أسئلتك هنا خاصة: تصل إلى المدرس فقط، ولا يراها أي طالب آخر. سيظهر الرد هنا.
      </p>

      {threadQ.isError && (!threadQ.data || refused(threadQ.error)) ? (
        <ErrorState message="تعذّر تحميل أسئلتك" error={threadQ.error} onRetry={() => threadQ.refetch()} />
      ) : (
        <ChatThread
          messages={chat}
          loading={threadQ.isLoading}
          onSeek={player ? (s) => player.current?.seek(s) : undefined}
          empty={{
            title: "لا توجد أسئلة على هذا الفيديو بعد",
            hint: player ? "اكتب سؤالك أدناه، ويمكنك إرفاق الدقيقة التي توقفت عندها." : "اكتب سؤالك أدناه.",
          }}
          className="max-h-[480px] pe-4"
        />
      )}

      <ChatComposer
        id="new-question"
        label="سؤال للمدرس"
        value={draft.text}
        onChange={draft.write}
        onSend={() => ask.mutate({ body: draft.text.trim(), at: pin ? (player?.current?.currentTime() ?? null) : null })}
        sending={ask.isPending}
        placeholder="اكتب سؤالك للمدرس…"
        options={
          player && (
            <label className="flex cursor-pointer items-center gap-8 text-caption text-charcoal">
              <input type="checkbox" checked={pin} onChange={(e) => setPin(e.target.checked)} className="size-[16px] accent-aubergine" />
              أرفق الدقيقة التي توقفت عندها
            </label>
          )
        }
      />
    </div>
  );
}

/* ───────────────────────────── Bits ───────────────────────────── */

function TimeChip({ seconds, onSeek }: { seconds: number; onSeek?: (s: number) => void }) {
  const cls = "mb-4 inline-flex items-center gap-4 rounded-pills bg-purple-haze px-8 py-[2px] text-eyebrow font-semibold text-brand";
  const body = (
    <>
      <Clock className="size-[12px]" aria-hidden />
      <bdi dir="ltr" className="font-numeric">
        {clock(seconds)}
      </bdi>
    </>
  );
  if (!onSeek) return <span className={cls}>{body}</span>;
  return (
    <button
      type="button"
      onClick={() => onSeek(seconds)}
      title="الانتقال إلى هذه الدقيقة في الفيديو"
      className={`${cls} transition hover:bg-accent-line focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/40`}
    >
      {body}
    </button>
  );
}

function IconBtn({ label, onClick, danger, children }: { label: string; onClick: () => void; danger?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`flex size-[30px] items-center justify-center rounded-[8px] text-steel transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/40 ${
        danger ? "hover:bg-danger-soft hover:text-danger-fg" : "hover:bg-purple-haze hover:text-brand"
      }`}
    >
      {children}
    </button>
  );
}

function AutoTextarea({
  id,
  value,
  onChange,
  onSubmit,
  placeholder,
  maxLength,
  autoFocus,
  bare,
}: {
  bare?: boolean;
  id?: string;
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  placeholder?: string;
  maxLength?: number;
  autoFocus?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [value]);
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      onSubmit();
    }
  };
  return (
    <textarea
      ref={ref}
      id={id}
      rows={2}
      value={value}
      autoFocus={autoFocus}
      maxLength={maxLength}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKey}
      className={
        bare
          ? "block min-h-[72px] w-full resize-none bg-transparent px-16 pb-4 pt-12 text-body leading-relaxed text-strong outline-none placeholder:text-steel"
          : "field-box min-h-[64px] w-full resize-none leading-relaxed"
      }
    />
  );
}

