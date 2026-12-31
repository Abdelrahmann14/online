import { useEffect, useId, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { Button } from "@/components/ui";
import { Check, Copy, Gift, X } from "@/components/icons";
import { errorMessage } from "@/lib/api";
import { getBirthdayGift, openBirthdayGift, type BirthdayGift as GiftData } from "./birthdayApi";

// Birthday gift box. On the student's birthday (season 1 Aug → 31 May) a box
// sits fixed on every student page until they open it; unopened it waits for
// them to come back. Opening it pops the lid, throws confetti and reveals a
// free-lecture code for their grade with a birthday greeting. Once opened it
// stays (to reopen and copy the code) until the day ends. The rules live in the
// backend (BirthdayGiftService); this file only shows what it says.

const SEEN_KEY = "online.birthday-gift.seen";

export function BirthdayGift() {
  const q = useQuery({
    queryKey: ["birthday-gift"],
    queryFn: getBirthdayGift,
    staleTime: 5 * 60_000,
    // Midnight ends an opened box; a periodic check takes it down.
    refetchInterval: 15 * 60_000,
  });
  const gift = q.data ?? null;
  const [open, setOpen] = useState(false);

  // First sight in this tab: the closed box comes forward by itself (opening
  // it stays the student's own tap). Dismissed, it waits in the corner.
  useEffect(() => {
    if (!gift || gift.state !== "ready") return;
    let seen = false;
    try {
      seen = sessionStorage.getItem(SEEN_KEY) === gift.birthday;
      sessionStorage.setItem(SEEN_KEY, gift.birthday);
    } catch {
      // Storage blocked: just don't auto-open.
      seen = true;
    }
    if (!seen) setOpen(true);
  }, [gift]);

  if (!gift) return null;
  return (
    <>
      {!open && <GiftLauncher gift={gift} onClick={() => setOpen(true)} />}
      {open && <GiftDialog gift={gift} onClose={() => setOpen(false)} />}
    </>
  );
}

/* ── the box itself ─────────────────────────────────────────────────────── */

/** Purple box, rose ribbon. `opened` lifts the lid off (animated when it changes). */
function GiftBoxArt({ opened, size }: { opened: boolean; size: number }) {
  const glow = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <svg viewBox="0 0 120 120" style={{ width: size, height: size }} className="overflow-visible" aria-hidden>
      <defs>
        <radialGradient id={glow} cx="50%" cy="100%" r="70%">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="60" cy="111" rx="38" ry="5" fill="#000" opacity="0.14" />
      {/* Light escaping the open box */}
      <ellipse cx="60" cy="50" rx="34" ry="22" fill={`url(#${glow})`} className={`gift-glow ${opened ? "gift-glow--on" : ""}`} />
      <rect x="22" y="54" width="76" height="52" rx="8" fill="var(--color-aubergine)" />
      <rect x="22" y="54" width="76" height="9" fill="#000" opacity="0.18" />
      <rect x="54" y="54" width="12" height="52" fill="var(--color-danger-fg)" />
      <g className={`gift-lid ${opened ? "gift-lid--off" : ""}`}>
        <rect x="15" y="40" width="90" height="18" rx="6" fill="var(--color-plum-shadow)" />
        <rect x="54" y="40" width="12" height="18" fill="var(--color-danger-fg)" />
        <path d="M60 41 C49 21 31 26 37 38 C40 43 52 42 60 41Z" fill="var(--color-danger-fg)" />
        <path d="M60 41 C71 21 89 26 83 38 C80 43 68 42 60 41Z" fill="var(--color-danger-fg)" />
        <path d="M60 41 C53 30 42 30 43 37" fill="none" stroke="#000" strokeOpacity="0.18" strokeWidth="2" />
        <path d="M60 41 C67 30 78 30 77 37" fill="none" stroke="#000" strokeOpacity="0.18" strokeWidth="2" />
        <rect x="54.5" y="35" width="11" height="9" rx="3.5" fill="var(--color-danger-fg)" />
      </g>
    </svg>
  );
}

/** Confetti burst from the box: brand purples and rose only. */
const CONFETTI_COLORS = ["var(--color-aubergine)", "var(--color-danger-fg)", "var(--color-plum-shadow)", "var(--color-danger-soft)"];
function Confetti() {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[96px] flex justify-center" aria-hidden>
      {Array.from({ length: 34 }, (_, i) => {
        // Even fan upward with a little per-piece variation (deterministic).
        const angle = -Math.PI / 2 + ((i / 33) * 2 - 1) * 1.25 + (((i * 37) % 11) - 5) * 0.03;
        const dist = 90 + ((i * 53) % 70);
        const round = i % 3 === 0;
        return (
          <span
            key={i}
            className="confetti-piece absolute"
            style={
              {
                width: round ? 8 : 6,
                height: round ? 8 : 12,
                borderRadius: round ? "50%" : 2,
                background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
                "--x": `${Math.round(Math.cos(angle) * dist)}px`,
                "--y": `${Math.round(Math.sin(angle) * dist)}px`,
                "--r": `${((i * 97) % 540) - 270}deg`,
                "--d": `${(i % 6) * 25}ms`,
              } as CSSProperties
            }
          />
        );
      })}
    </div>
  );
}

/* ── corner launcher ────────────────────────────────────────────────────── */

function GiftLauncher({ gift, onClick }: { gift: GiftData; onClick: () => void }) {
  const ready = gift.state === "ready";
  // On phones the redeem page keeps its own button at the bottom, exactly where this one floats.
  const inTheWay = useLocation().pathname.startsWith("/user/redeem");
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ready ? "لديك هدية عيد ميلاد، افتحها" : "هدية عيد ميلادك"}
      className={`group fixed bottom-[84px] end-16 z-40 flex items-center gap-6 rounded-pills bg-pure-white py-4 pe-16 ps-4 shadow-pop ring-1 ring-fog transition hover:-translate-y-[2px] md:bottom-24 md:end-24 animate-scale-in ${
        inTheWay ? "max-lg:hidden" : ""
      }`}
    >
      <span className="relative grid size-[56px] place-items-center">
        {ready && <span className="absolute inset-[6px] rounded-full bg-danger-fg/25 animate-ping-slow" aria-hidden />}
        <span className="relative animate-float">
          <GiftBoxArt opened={!ready} size={52} />
        </span>
      </span>
      <span className="flex flex-col items-start leading-tight">
        <span className="text-body-sm font-semibold text-strong">{ready ? "لديك هدية!" : "هديتك"}</span>
        <span className="text-caption text-mid-gray">{ready ? "اضغط لفتحها" : "اعرض الكود"}</span>
      </span>
    </button>
  );
}

/* ── the reveal ─────────────────────────────────────────────────────────── */

type Phase = "closed" | "popping" | "revealed";

function GiftDialog({ gift, onClose }: { gift: GiftData; onClose: () => void }) {
  const qc = useQueryClient();
  const titleId = useId();
  const [phase, setPhase] = useState<Phase>(gift.state === "opened" ? "revealed" : "closed");
  // Confetti only for the moment of opening, not when reopening later.
  const [burst, setBurst] = useState(false);

  const openIt = useMutation({
    mutationFn: openBirthdayGift,
    onSuccess: (g) => {
      qc.setQueryData(["birthday-gift"], g);
      setPhase("popping");
      setBurst(true);
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر فتح الهدية. حاول مرة أخرى")),
  });

  useEffect(() => {
    if (phase !== "popping") return;
    const t = window.setTimeout(() => setPhase("revealed"), 520);
    return () => window.clearTimeout(t);
  }, [phase]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const she = gift.gender === "female";
  const opened = phase !== "closed";

  return createPortal(
    <div className="fixed inset-0 z-[65] grid place-items-center overflow-y-auto bg-ink/70 p-16 backdrop-blur-sm animate-fade-in">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full max-w-[26rem] overflow-hidden rounded-[28px] bg-pure-white px-24 pb-24 pt-16 text-center shadow-pop animate-scale-in"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute end-12 top-12 z-10 rounded-full p-8 text-mid-gray transition hover:bg-purple-haze hover:text-strong"
          aria-label="إغلاق"
        >
          <X className="size-[18px]" />
        </button>

        {/* Soft rose wash behind the box */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[170px] bg-gradient-to-b from-danger-soft/60 to-transparent" aria-hidden />

        <div className="relative flex justify-center pt-8">
          <button
            type="button"
            onClick={() => !opened && openIt.mutate()}
            disabled={opened || openIt.isPending}
            tabIndex={-1}
            aria-hidden
            className={`gift-art relative ${opened ? "" : "cursor-pointer animate-float"} ${phase === "revealed" ? "gift-art--small" : ""}`}
          >
            <GiftBoxArt opened={opened} size={150} />
          </button>
          {burst && <Confetti />}
        </div>

        {phase !== "revealed" ? (
          <div className="relative mt-8 flex flex-col items-center gap-8">
            <h2 id={titleId} className="text-balance text-subheading font-bold text-strong">
              عيد ميلاد سعيد، {gift.first_name}!
            </h2>
            <p className="max-w-[20rem] text-body-sm text-charcoal">
              أعددنا لك هدية صغيرة بمناسبة عيد ميلادك.
            </p>
            <Button
              autoFocus
              className="mt-8 w-full"
              loading={openIt.isPending || phase === "popping"}
              onClick={() => openIt.mutate()}
            >
              <Gift className="size-[18px]" aria-hidden />
              افتح{she ? "ي" : ""} الهدية
            </Button>
          </div>
        ) : (
          <Revealed gift={gift} she={she} titleId={titleId} onClose={onClose} />
        )}
      </div>
    </div>,
    document.body,
  );
}

function Revealed({
  gift,
  she,
  titleId,
  onClose,
}: {
  gift: GiftData;
  she: boolean;
  titleId: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(gift.code ?? "");
      setCopied(true);
      toast.success("تم نسخ الكود");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("تعذّر نسخ الكود. اكتبه يدويًا");
    }
  };
  const used = gift.code_used === true;
  const stopped = gift.code_stopped === true;
  // A box opened later than the birthday itself: the age is right, "today" is not.
  const isToday = gift.birthday === new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });

  return (
    <div className="relative flex flex-col items-center gap-12 animate-fade-in-up">
      <div className="flex flex-col items-center gap-6">
        <h2 id={titleId} className="text-balance text-subheading font-bold text-strong">
          كل عام وأنت بخير، {gift.first_name}!
        </h2>
        <p className="max-w-[21rem] text-body-sm text-charcoal">
          {gift.age != null && (
            <>
              أتممت{isToday ? " اليوم" : ""} <bdi className="font-numeric font-semibold text-strong">{gift.age}</bdi> عامًا.{" "}
            </>
          )}
          نتمنى لك عامًا مليئًا بالنجاح والتفوق.
        </p>
      </div>

      {/* The gift: a ticket with a tear line */}
      <div className="relative w-full rounded-[18px] border border-dashed border-accent-line bg-canvas px-16 py-16">
        <span className="absolute -start-[9px] top-1/2 size-[18px] -translate-y-1/2 rounded-full bg-pure-white" aria-hidden />
        <span className="absolute -end-[9px] top-1/2 size-[18px] -translate-y-1/2 rounded-full bg-pure-white" aria-hidden />
        <p className="text-body-sm font-semibold text-strong">هديتك: حصة مجانية</p>
        <p className="mt-4 text-caption text-mid-gray">يفتح هذا الكود أي محاضرة مدفوعة في {gift.grade_label}.</p>
        <div className="mt-12 flex items-center justify-center gap-8">
          <bdi dir="ltr" className="min-w-0 select-all rounded-[12px] bg-pure-white px-16 py-8 font-numeric text-subheading font-bold tracking-[0.12em] text-strong">
            {gift.code}
          </bdi>
          <button
            type="button"
            onClick={copy}
            className="grid size-[44px] place-items-center rounded-[12px] text-mid-gray transition hover:bg-purple-haze hover:text-strong"
            aria-label="انسخ الكود"
          >
            {copied ? <Check className="size-[18px] text-success-fg" /> : <Copy className="size-[18px]" />}
          </button>
        </div>
        {used && <p className="mt-8 text-caption font-semibold text-success-fg">تم استخدام هذا الكود.</p>}
        {stopped && <p className="mt-8 text-caption font-semibold text-danger-fg">أوقفت الإدارة هذا الكود. تواصل مع المسؤول.</p>}
      </div>

      {used || stopped ? (
        <Button autoFocus className="w-full" onClick={onClose}>
          {used ? "شكرًا!" : "إغلاق"}
        </Button>
      ) : (
        <>
          <Link
            autoFocus
            to={`/user/redeem?code=${encodeURIComponent(gift.code ?? "")}`}
            onClick={onClose}
            className="flex w-full items-center justify-center gap-8 rounded-buttons bg-aubergine px-16 py-12 text-body-sm font-semibold text-white transition hover:bg-plum-shadow"
          >
            <Gift className="size-[18px]" aria-hidden />
            {she ? "استخدميه" : "استخدمه"} الآن
          </Link>
          <p className="text-caption text-mid-gray">
            صلاحية الكود غير محدودة. لاستخدامه لاحقًا {she ? "انسخيه واحتفظي" : "انسخه واحتفظ"} به، فستختفي الهدية من هنا بنهاية اليوم.
          </p>
        </>
      )}
    </div>
  );
}
