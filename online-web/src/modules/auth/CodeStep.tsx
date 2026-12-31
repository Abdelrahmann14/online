import { useEffect, useRef, useState } from "react";
import type { CodeSent } from "@/auth/types";
import { Button } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { asciiDigits, DigitBoxes } from "./dynamicFields";

const LENGTH = 6;

/** The code being waited for, kept under `key`: a phone may drop the page while WhatsApp
 *  is open on top of it, and coming back must land on the same code. */
export const keptCode = (key: string) => ({
  get(): string | null {
    try {
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(id: string | null) {
    try {
      if (id) sessionStorage.setItem(key, id);
      else sessionStorage.removeItem(key);
    } catch {
      /* storage unavailable: known until the page is closed */
    }
  },
});

/** Another code for the verification at `path`. */
export async function resendCode(path: string): Promise<CodeSent> {
  try {
    return await api.post<CodeSent>(`${path}/resend`);
  } catch (err) {
    // The answer can be lost on a weak line after the code went out: go on with that code.
    const now = await api.get<CodeSent>(path).catch(() => null);
    if (now && now.seconds > 0) return now;
    throw err;
  }
}

/** Whole seconds until `deadline` (epoch ms), counted down on screen. */
function useCountdown(deadline: number): number {
  const left = () => Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  const [seconds, setSeconds] = useState(left);
  useEffect(() => {
    setSeconds(left());
    // Read off the clock each time: a phone pauses timers while WhatsApp is open.
    const tick = () => setSeconds(left());
    const t = setInterval(tick, 500);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadline]);
  return seconds;
}

/**
 * The six digits sent on WhatsApp: a minute to type them, then a new code can
 * be asked for. The last digit sends them; nothing else to press.
 */
export function CodeStep({
  sent,
  onConfirm,
  onResend,
  onEdit,
  editLabel = "تعديل الرقم",
}: {
  sent: CodeSent;
  /** Rejects with the server's message when the code is not right. */
  onConfirm: (code: string) => Promise<void>;
  onResend: () => Promise<CodeSent>;
  onEdit: () => void;
  editLabel?: string;
}) {
  const [current, setCurrent] = useState(() => ({ ...sent, deadline: Date.now() + sent.seconds * 1000 }));
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<"confirm" | "resend" | null>(null);
  const seconds = useCountdown(current.deadline);
  const expired = seconds === 0;
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // Ready to type from the start, after a wrong code and after a new one.
  useEffect(() => {
    if (!expired && !busy) document.getElementById("wa-code")?.focus({ preventScroll: true });
  }, [expired, busy]);

  async function run(kind: "confirm" | "resend", job: () => Promise<void>, fallback: string) {
    setBusy(kind);
    setError(undefined);
    try {
      await job();
    } catch (e) {
      if (alive.current) {
        setCode("");
        setError(errorMessage(e, fallback));
      }
    } finally {
      if (alive.current) setBusy(null);
    }
  }

  function type(raw: string) {
    const digits = asciiDigits(raw).replace(/\D/g, "").slice(0, LENGTH);
    setCode(digits);
    setError(undefined);
    if (digits.length === LENGTH) void run("confirm", () => onConfirm(digits), "تعذّر التأكد من الكود. حاول مرة أخرى");
  }

  const resend = () =>
    run(
      "resend",
      async () => {
        const next = await onResend();
        setCode("");
        setCurrent({ ...next, deadline: Date.now() + next.seconds * 1000 });
      },
      "تعذّر إرسال كود جديد. حاول مرة أخرى",
    );

  return (
    <div className="flex flex-col gap-20">
      <p className="text-body-sm text-charcoal">
        أرسلنا كودًا من 6 أرقام على واتساب إلى الرقم{" "}
        <span dir="ltr" className="whitespace-nowrap font-numeric font-semibold text-strong">
          {current.phone}
        </span>
      </p>

      <DigitBoxes
        id="wa-code"
        label="كود التأكيد"
        length={LENGTH}
        type="text"
        autoComplete="one-time-code"
        value={code}
        onChange={type}
        // Not disabled while it is being checked: that would close the phone's keyboard.
        readOnly={busy != null}
        disabled={expired}
        error={error}
      />

      <div className="flex flex-wrap items-center justify-between gap-12">
        <p role="status" className="text-body-sm text-mid-gray">
          {busy === "confirm" ? (
            "جارٍ التأكد من الكود"
          ) : expired ? (
            current.sends_left > 0 ? (
              "انتهت مدة الكود"
            ) : (
              "وصلت للحد الأقصى من الأكواد. ابدأ من جديد"
            )
          ) : (
            <>
              ينتهي الكود خلال <span className="font-numeric font-semibold text-strong">{seconds}</span> ثانية
            </>
          )}
        </p>
        <button
          type="button"
          onClick={onEdit}
          disabled={busy != null}
          className="text-body-sm font-semibold text-brand hover:underline disabled:opacity-50"
        >
          {editLabel}
        </button>
      </div>

      {current.sends_left > 0 && (
        <Button variant={expired ? "primary" : "outline"} className="w-full" loading={busy === "resend"} disabled={!expired || busy != null} onClick={resend}>
          إرسال كود جديد
        </Button>
      )}
    </div>
  );
}
