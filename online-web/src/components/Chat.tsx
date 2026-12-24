// Shared chat pieces for the private student ↔ teacher threads on videos.
// Used on both ends (student under the video, staff in the inbox) so the two
// sides of one conversation look the same, just mirrored.
import { useEffect, useRef, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { Loader2, MessageCircle, Play, Send } from "@/components/icons";
import { Loader } from "@/components/ui";
import { useAvatarUrl } from "@/components/Avatar";

export type ChatMessage = {
  id: string;
  /** Sent by the person looking at the screen: sits on the start side, in purple. */
  mine: boolean;
  author: string;
  /** API path of the author's picture + its version; no version = first-letter circle. */
  avatarPath?: string | null;
  avatarVersion?: number | null;
  body: string;
  at_seconds: number | null;
  created_at: string;
};

/** Consecutive messages from one side within this window share one name + avatar. */
const GROUP_MS = 5 * 60_000;

export function ChatThread({
  messages,
  loading,
  empty,
  onSeek,
  className = "",
}: {
  messages: ChatMessage[];
  loading?: boolean;
  empty: { title: string; hint: string };
  /** When set, the minute tag jumps the video there. */
  onSeek?: (seconds: number) => void;
  className?: string;
}) {
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Braces: scrollIntoView returns a Promise in newer browsers (see memory).
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length]);

  if (loading) return <Loader />;
  if (messages.length === 0) {
    return (
      <div className={`flex flex-col items-center gap-8 px-16 py-32 text-center ${className}`}>
        <span className="flex size-[48px] items-center justify-center rounded-full bg-purple-haze text-strong" aria-hidden>
          <MessageCircle className="size-[22px]" />
        </span>
        <p className="text-body font-bold text-strong">{empty.title}</p>
        <p className="max-w-[26rem] text-body-sm text-charcoal">{empty.hint}</p>
      </div>
    );
  }

  // Build day separators + groups in one pass.
  const blocks: ReactNode[] = [];
  let lastDay = "";
  let group: ChatMessage[] = [];
  const flush = () => {
    if (group.length) blocks.push(<Group key={group[0].id} messages={group} onSeek={onSeek} />);
    group = [];
  };
  for (const m of messages) {
    const day = dayLabel(m.created_at);
    if (day !== lastDay) {
      flush();
      blocks.push(
        <div key={`d-${m.id}`} className="flex items-center gap-12 py-4" role="separator">
          <span className="h-px flex-1 bg-carbon/15" />
          <span className="text-caption font-semibold text-charcoal">{day}</span>
          <span className="h-px flex-1 bg-carbon/15" />
        </div>,
      );
      lastDay = day;
    }
    const prev = group[group.length - 1];
    if (prev && (prev.mine !== m.mine || prev.author !== m.author || +new Date(m.created_at) - +new Date(prev.created_at) > GROUP_MS)) flush();
    group.push(m);
  }
  flush();

  return (
    <div className={`flex flex-col gap-16 overflow-y-auto overscroll-contain ${className}`} aria-live="polite">
      {blocks}
      <div ref={endRef} />
    </div>
  );
}

function Group({ messages, onSeek }: { messages: ChatMessage[]; onSeek?: (s: number) => void }) {
  const first = messages[0];
  const mine = first.mine;
  return (
    // RTL: row puts the avatar on the right (mine); row-reverse puts it on the left (theirs).
    <div className={`flex items-end gap-10 ${mine ? "flex-row" : "flex-row-reverse"}`}>
      <ChatAvatar m={first} />
      <div className={`flex min-w-0 max-w-[78%] flex-col gap-4 ${mine ? "items-start" : "items-end"}`}>
        <p className="px-4 text-caption font-bold text-strong">{first.author}</p>
        {messages.map((m, i) => (
          <Bubble key={m.id} m={m} tail={i === messages.length - 1} onSeek={onSeek} />
        ))}
      </div>
    </div>
  );
}

function ChatAvatar({ m }: { m: ChatMessage }) {
  const src = useAvatarUrl(m.avatarPath ?? null, m.avatarVersion);
  return src ? (
    <img src={src} alt="" className="mb-[2px] size-[34px] shrink-0 rounded-full object-cover ring-2 ring-carbon/10" />
  ) : (
    <span
      aria-hidden
      className={`mb-[2px] flex size-[34px] shrink-0 items-center justify-center rounded-full text-body-sm font-bold ${
        m.mine ? "bg-aubergine text-white" : "bg-strong text-canvas"
      }`}
    >
      {m.author.trim()[0] ?? "؟"}
    </span>
  );
}

function Bubble({ m, tail, onSeek }: { m: ChatMessage; tail: boolean; onSeek?: (s: number) => void }) {
  const mine = m.mine;
  // The corner nearest the avatar goes sharp on the group's last bubble.
  const corner = tail ? (mine ? "rounded-es-[6px]" : "rounded-ee-[6px]") : "";
  return (
    <div
      className={`rounded-[18px] px-[14px] pb-8 pt-10 shadow-subtle-2 ${corner} ${
        mine ? "bg-aubergine text-white" : "border border-carbon/15 bg-pure-white text-strong"
      }`}
    >
      {m.at_seconds != null && <MinuteTag seconds={m.at_seconds} light={mine} onSeek={onSeek} />}
      <p className="whitespace-pre-wrap break-words text-body leading-relaxed">{m.body}</p>
      <p className={`mt-4 text-end text-[11px] ${mine ? "text-white/70" : "text-charcoal"}`}>
        <bdi>{time(m.created_at)}</bdi>
      </p>
    </div>
  );
}

function MinuteTag({ seconds, light, onSeek }: { seconds: number; light: boolean; onSeek?: (s: number) => void }) {
  const cls = `mb-6 inline-flex items-center gap-6 rounded-pills px-10 py-[3px] text-[12px] font-bold ${
    light ? "bg-white/20 text-white" : "bg-purple-haze text-strong"
  }`;
  const body = (
    <>
      <Play className="size-[10px] fill-current" aria-hidden />
      عند الدقيقة
      <bdi dir="ltr" className="font-numeric">
        {clock(seconds)}
      </bdi>
    </>
  );
  return onSeek ? (
    <button
      type="button"
      onClick={() => onSeek(seconds)}
      title="الانتقال إلى هذه الدقيقة في الفيديو"
      className={`${cls} ${light ? "hover:bg-white/30" : "hover:bg-accent-line"} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60`}
    >
      {body}
    </button>
  ) : (
    <span className={cls}>{body}</span>
  );
}

/** Message box: Enter sends, Shift+Enter makes a new line. `options` sit above the field. */
export function ChatComposer({
  id,
  value,
  onChange,
  onSend,
  sending,
  placeholder,
  label,
  options,
  sendLabel = "إرسال",
  disabled = false,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  sending: boolean;
  placeholder: string;
  label: string;
  options?: ReactNode;
  sendLabel?: string;
  /** Nothing can be sent right now (the placeholder says why). */
  disabled?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [value]);
  const can = value.trim().length > 0 && !sending && !disabled;
  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (can) onSend();
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };
  return (
    <div className="flex flex-col gap-8">
      {options}
      <form onSubmit={submit} className="field-box flex items-end gap-8 !py-6 !pe-6 !ps-16">
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
        <textarea
          ref={ref}
          id={id}
          rows={1}
          value={value}
          maxLength={2000}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKey}
          className="block min-h-[36px] flex-1 resize-none bg-transparent py-6 text-[15px] leading-relaxed text-strong outline-none placeholder:text-steel"
        />
        <button
          type="submit"
          disabled={!can}
          className="inline-flex h-[36px] shrink-0 items-center gap-6 rounded-[10px] bg-aubergine px-12 text-body-sm font-bold text-white hover:bg-plum-shadow disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aubergine/40"
        >
          {sending ? <Loader2 className="size-[16px] animate-spin" aria-hidden /> : <Send className="size-[16px] -scale-x-100" aria-hidden />}
          {sendLabel}
        </button>
      </form>
    </div>
  );
}

function clock(total: number): string {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function time(iso: string): string {
  return new Date(iso).toLocaleTimeString("ar-EG-u-nu-latn", { hour: "numeric", minute: "2-digit" });
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(new Date()) - start(d)) / 86_400_000);
  if (diff === 0) return "اليوم";
  if (diff === 1) return "أمس";
  return d.toLocaleDateString("ar-EG-u-nu-latn", { weekday: "long", day: "numeric", month: "long" });
}
