import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { AuthedImage, useAuthedImageQuery } from "@/components/AuthedImage";
import { BackLink, Badge, Button, Card, ConfirmDialog, ErrorState, Loader, Modal } from "@/components/ui";
import { Gauge } from "@/components/charts";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  ClipboardCheck,
  Clock,
  Eye,
  Hash,
  ListChecks,
  Lock,
  RefreshCw,
  Target,
  Timer,
  Trophy,
} from "@/components/icons";
import { API_BASE_URL, ApiError, errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { getToken } from "@/lib/session";
import {
  ACTIVE_ATTEMPT_KEY,
  answerPath,
  clock,
  getActiveAttempt,
  getExamInfo,
  pts,
  saveAnswer,
  startAttempt,
  stillHere,
  submitAttempt,
  type AttemptResult,
  type AttemptStart,
  type ExamInfo,
  type StudentQuestion,
} from "./examApi";
import { pointsLabel, ReviewList, TimeSpent, useAttemptReview } from "./ExamReview";

type Answers = Record<string, string[]>;

/* ───────────────────────────── Page ───────────────────────────── */

/** /user/exams/:itemId — runs full-screen outside the student chrome. While an
 *  attempt is open nothing on screen leaves the page, the browser back button
 *  is swallowed and a reload asks first. */
export function ExamTakePage() {
  const { itemId = "" } = useParams();
  const nav = useNavigate();
  const fromLecture = (useLocation().state as { fromLecture?: string } | null)?.fromLecture;
  const qc = useQueryClient();
  const activeQ = useQuery({ queryKey: ACTIVE_ATTEMPT_KEY, queryFn: getActiveAttempt, staleTime: 0, retry: false });
  const infoQ = useQuery({
    queryKey: ["exam-info", itemId],
    queryFn: () => getExamInfo(itemId),
    staleTime: 0,
    // Open on another device: watch for the moment it lets go.
    refetchInterval: (q) => (q.state.data?.elsewhere ? 10_000 : false),
  });
  const [attempt, setAttempt] = useState<AttemptStart | null>(null);
  /** server clock − local clock, so the countdown follows the server. */
  const [offset, setOffset] = useState(0);
  const [result, setResult] = useState<AttemptResult | null>(null);
  /** The server closed the attempt but gave no result back. */
  const [closed, setClosed] = useState(false);
  const [timeUp, setTimeUp] = useState(false);
  /** Answers given here that did not reach the server before the end. */
  const [lost, setLost] = useState(0);
  const [confirmStart, setConfirmStart] = useState(false);

  const info = infoQ.data;
  const finished = !!result || closed;
  const inProgress = !finished && (!!attempt || !!info?.resumable);
  useLeaveLock(inProgress);

  const refreshAfterFinish = useCallback(() => {
    // Cleared at once so the student pages never bounce back here on stale data.
    qc.setQueryData(ACTIVE_ATTEMPT_KEY, null);
    qc.invalidateQueries({ queryKey: ACTIVE_ATTEMPT_KEY });
    qc.invalidateQueries({ queryKey: ["exam-info", itemId] });
    // Taking this exam may open the next item in the lecture.
    qc.invalidateQueries({ queryKey: ["catalog", "lecture"] });
    qc.invalidateQueries({ queryKey: ["stats"] });
    qc.invalidateQueries({ queryKey: ["quiz-results"] });
  }, [qc, itemId]);

  const start = useMutation({
    mutationFn: (resume: boolean) => startAttempt(itemId, resume),
    onSuccess: (a) => {
      setOffset(new Date(a.server_now).getTime() - Date.now());
      setAttempt(a);
      setResult(null);
      setClosed(false);
      setTimeUp(false);
      window.scrollTo({ top: 0 });
      qc.invalidateQueries({ queryKey: ACTIVE_ATTEMPT_KEY });
      qc.invalidateQueries({ queryKey: ["exam-info", itemId] });
    },
    onError: (e) => {
      toast.error(errorMessage(e, "تعذّر بدء الامتحان"));
      // 409: the unfinished attempt ended meanwhile, so it has a result now.
      if (e instanceof ApiError && e.status === 409) refreshAfterFinish();
      else infoQ.refetch();
    },
  });

  // Another exam is still open: that one has to be finished first.
  const other = activeQ.data && activeQ.data.exam_item_id !== itemId ? activeQ.data : null;
  if (other && !attempt && !finished) return <Navigate to={`/user/exams/${other.exam_item_id}`} replace />;

  const lectureId = result?.lecture_id ?? attempt?.lecture_id ?? info?.lecture_id ?? activeQ.data?.lecture_id ?? null;
  // Opened from that lecture's page: step back to it, so no copy of it piles up
  // in the history. Otherwise the exam's own entry becomes the lecture.
  const toLecture = () =>
    lectureId && fromLecture !== lectureId ? nav(`/user/lectures/${lectureId}`, { replace: true }) : nav(-1);
  const title = attempt?.exam_name ?? info?.name ?? "الامتحان";

  if (finished) {
    return (
      <ExamShell title={title}>
        {result ? (
          <ResultView result={result} timeUp={timeUp} lost={lost} onBack={toLecture} />
        ) : (
          <Card className="mx-auto flex max-w-xl flex-col items-center gap-12 py-32 text-center">
            <CircleCheck className="size-[40px] text-success-fg" aria-hidden />
            <p className="text-body font-bold text-strong">تم تسليم الامتحان</p>
            <p className="text-body-sm text-mid-gray">ستجد نتيجتك في صفحة النتائج.</p>
            <BackLink label="المحاضرة" onClick={toLecture} className="mt-8" />
          </Card>
        )}
      </ExamShell>
    );
  }

  if (attempt) {
    return (
      <TakeView
        key={attempt.attempt_id}
        attempt={attempt}
        offset={offset}
        onDone={(r, auto, lostCount) => {
          setTimeUp(auto);
          setLost(lostCount);
          setResult(r);
          window.scrollTo({ top: 0 });
          refreshAfterFinish();
        }}
        onClosed={() => {
          setClosed(true);
          refreshAfterFinish();
        }}
        onMoved={() => {
          // Back to the first screen, which says where the exam is open.
          setAttempt(null);
          toast.error("تم فتح الامتحان على جهاز آخر", { id: "exam-moved" });
          infoQ.refetch();
        }}
      />
    );
  }

  if (infoQ.isError) {
    return (
      <ExamShell title={title}>
        <div className="mx-auto flex max-w-2xl flex-col gap-16">
          <ErrorState message="تعذّر تحميل بيانات الامتحان" error={infoQ.error} onRetry={() => infoQ.refetch()} />
          <BackButton onClick={toLecture} />
        </div>
      </ExamShell>
    );
  }

  return (
    <ExamShell title={title}>
      <IntroView
        info={info}
        starting={start.isPending}
        onStart={() => (info?.resumable ? start.mutate(true) : setConfirmStart(true))}
        onBack={toLecture}
      />
      <ConfirmDialog
        open={confirmStart}
        onClose={() => setConfirmStart(false)}
        onConfirm={() => start.mutateAsync(false).then(() => undefined)}
        title="هل تريد بدء الامتحان؟"
        message="سيبدأ الوقت الآن، ولن تتمكن من مغادرة الامتحان حتى تسلّمه."
        confirmLabel="ابدأ الآن"
      />
    </ExamShell>
  );
}

/* ───────────────────────────── Shell ───────────────────────────── */

/** Slim top bar (exam name + timer) and nothing that leaves the page. */
function ExamShell({ title, timer, children }: { title: string; timer?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="sticky top-0 z-30 border-b border-ink-line bg-ink text-on-ink shadow-[0_8px_28px_-10px_rgba(29,28,29,0.5)]">
        <div className="mx-auto flex h-[64px] max-w-[100rem] items-center justify-between gap-12 px-16 sm:px-32">
          <p className="flex min-w-0 items-center gap-10 text-body font-bold">
            <ClipboardCheck className="size-[20px] shrink-0 opacity-80" aria-hidden />
            <span className="truncate">{title}</span>
          </p>
          <div className="flex shrink-0 items-center gap-8">
            {timer}
            <ThemeToggle className="flex size-[36px] items-center justify-center rounded-buttons text-lavender-mist/80 hover:bg-nav-hover hover:text-nav-hover-fg" />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[100rem] flex-1 px-16 pb-48 pt-20 sm:px-32 sm:pt-32">
        <div className="animate-fade-in-up">{children}</div>
      </main>
    </div>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <BackLink label="المحاضرة" onClick={onClick} />
  );
}

/* ─────────────────────────── Leave lock ─────────────────────────── */

/** Leave locks held right now, page-wide: a lock released and taken again at
 *  once (StrictMode's re-run) keeps its spare entry. */
let leaveLocks = 0;

/** Reload/close asks first; the browser back button is swallowed (a spare
 *  history entry is re-pushed on every pop). Releasing the lock takes the
 *  spare back out, so the history holds the exam once. */
function useLeaveLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    // The spare is marked, so it is never stacked twice and can be found again.
    const pin = () => {
      if (window.history.state?.examLock) return;
      window.history.pushState({ ...window.history.state, examLock: true }, "", window.location.href);
    };
    const onPop = () => {
      pin();
      toast.error("يجب تسليم الامتحان أولًا", { id: "exam-lock" });
    };
    leaveLocks++;
    pin();
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("popstate", onPop);
    return () => {
      leaveLocks--;
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("popstate", onPop);
      // After this render settles: still unlocked and still on the spare.
      window.setTimeout(() => {
        if (leaveLocks === 0 && window.history.state?.examLock) window.history.back();
      }, 0);
    };
  }, [active]);
}

/* ─────────────────────────── Intro screen ─────────────────────────── */

function resultPolicy(info: ExamInfo): string {
  if (info.result_mode === "hidden") return "سيعلن المدرس النتيجة";
  if (info.result_mode === "at_time") return info.result_at ? `ستظهر النتيجة يوم ${formatDateTime(info.result_at)}` : "ستظهر النتيجة في موعد يحدده المدرس";
  return "ستظهر النتيجة بمجرد التسليم";
}

function IntroView({
  info,
  starting,
  onStart,
  onBack,
}: {
  info: ExamInfo | undefined;
  starting: boolean;
  onStart: () => void;
  onBack: () => void;
}) {
  if (!info) return <Loader />;
  const shut = info.locked || info.blocked;
  const canGo = !shut && !info.elsewhere && (info.resumable || info.can_attempt);
  const empty = info.question_count === 0;
  const rules = [
    "لا يمكنك مغادرة الامتحان قبل تسليمه.",
    "يعمل الامتحان على جهاز واحد فقط في الوقت نفسه.",
    "يختلف ترتيب الأسئلة من طالب لآخر.",
    "أي سؤال بلا إجابة درجته صفر.",
    ...(info.duration_minutes ? ["عند انتهاء الوقت، يتم تسليم الامتحان تلقائيًا بما أجبت عنه."] : []),
    info.duration_minutes
      ? "يتم حفظ إجاباتك أولًا بأول، وإذا انقطع الإنترنت فتابع الحل، وسيتم إرسال إجاباتك عند عودته قبل انتهاء الوقت."
      : "يتم حفظ إجاباتك أولًا بأول، وإذا انقطع الإنترنت فتابع الحل كالمعتاد.",
    ...(info.answers_mode === "last_attempt" && info.result_mode !== "hidden" && (info.max_attempts ?? 0) > 1
      ? ["تظهر الإجابات الصحيحة بعد استخدام كل المحاولات."]
      : []),
  ];
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-24">
      {!info.resumable && <BackButton onClick={onBack} />}
      <div className="flex flex-col gap-4">
        <span className="text-body-sm font-semibold tracking-wide text-brand">امتحان</span>
        <h1 className="text-heading-sm font-bold leading-snug text-strong">{info.name}</h1>
      </div>
      <Card className="flex flex-col gap-24 sm:!p-32">
        <dl className="grid grid-cols-2 gap-12 sm:grid-cols-3 sm:gap-16">
          <Fact icon={Hash} label="عدد الأسئلة" value={info.question_count ?? "-"} />
          <Fact icon={Trophy} label="الدرجة الكلية" value={pts(info.total_points)} />
          <Fact icon={Clock} label="المدة" value={info.duration_minutes ? `${info.duration_minutes} دقيقة` : "غير محددة"} />
          <Fact
            icon={RefreshCw}
            label="المحاولات"
            value={info.max_attempts != null ? <bdi dir="ltr">{info.attempts_used} / {info.max_attempts}</bdi> : `${info.attempts_used} (بلا حد)`}
          />
          <Fact icon={Target} label="نسبة النجاح" value={<bdi dir="ltr">{info.pass_percentage}%</bdi>} />
          <Fact icon={Eye} label="النتيجة" value={<span className="font-sans text-body-sm">{resultPolicy(info)}</span>} />
        </dl>

        {!shut && (
          <div className="flex flex-col gap-8">
            <p className="flex items-center gap-8 text-body font-bold text-strong">
              <ListChecks className="size-[20px] text-brand" aria-hidden />
              قبل أن تبدأ
            </p>
            <ul className="flex flex-col gap-6 ps-4">
              {rules.map((r) => (
                <li key={r} className="flex items-start gap-10 text-body text-charcoal">
                  <span className="mt-[10px] size-[7px] shrink-0 rounded-pills bg-aubergine" aria-hidden />
                  {r}
                </li>
              ))}
            </ul>
          </div>
        )}

        {info.locked ? (
          <Notice lock>هذا الامتحان مغلق. فعّل المحاضرة أولًا لتتمكن من دخوله.</Notice>
        ) : info.blocked ? (
          <Notice lock>يفتح هذا الامتحان بعد أداء الامتحان الذي يسبقه في المحاضرة.</Notice>
        ) : info.elsewhere ? (
          <Notice lock>
            الامتحان مفتوح الآن على جهاز آخر، فأكمله من هناك. إذا أغلقته هناك أو تعطل ذلك الجهاز، فستتمكن من إكماله هنا بعد نحو دقيقتين
            {info.duration_minutes ? "، والوقت مستمر." : "."}
          </Notice>
        ) : info.resumable ? (
          <Notice>لديك محاولة لم تسلّمها بعد. أكملها من حيث توقفت{info.duration_minutes ? "، فالوقت مستمر منذ أن بدأتها." : "."}</Notice>
        ) : empty ? (
          <Notice lock>لا توجد أسئلة في هذا الامتحان بعد.</Notice>
        ) : !info.can_attempt ? (
          <Notice lock>استنفدت جميع المحاولات المتاحة لهذا الامتحان.</Notice>
        ) : null}

        {canGo && (info.resumable || !empty) && (
          <Button loading={starting} onClick={onStart} className={`w-full sm:w-auto sm:self-start ${BIG}`}>
            {info.resumable ? "أكمل الامتحان" : "ابدأ الامتحان"}
          </Button>
        )}
      </Card>
    </div>
  );
}

function Fact({ icon: Icon, label, value }: { icon: typeof Clock; label: string; value: ReactNode }) {
  return (
    <div className="flex items-start gap-12 rounded-buttons bg-canvas p-16">
      <Icon className="mt-[2px] size-[20px] shrink-0 text-brand" aria-hidden />
      <div className="min-w-0">
        <dt className="text-body-sm text-mid-gray">{label}</dt>
        <dd className="font-numeric text-title font-bold text-strong">{value}</dd>
      </div>
    </div>
  );
}

function Notice({ children, lock = false }: { children: ReactNode; lock?: boolean }) {
  const Icon = lock ? Lock : AlertCircle;
  return (
    <div className="flex items-start gap-10 rounded-buttons bg-fog p-16 text-body-sm text-charcoal">
      <Icon className="mt-[2px] size-[16px] shrink-0 text-mid-gray" aria-hidden />
      <p>{children}</p>
    </div>
  );
}

/* ─────────────────────────── Taking the exam ─────────────────────────── */

type SaveState = "idle" | "saving" | "saved" | "error";

/** One answer as a comparable string (choice order doesn't matter). */
const answerKey = (v: string[]) => [...v].sort().join(",");

/* Answers the server hasn't acknowledged yet are mirrored to this tab's
   sessionStorage, so a reload or a closed app doesn't lose the last ones. */
const PENDING_PREFIX = "online.exam.pending.";

function readPending(attemptId: string): Answers {
  try {
    const raw = JSON.parse(sessionStorage.getItem(PENDING_PREFIX + attemptId) ?? "null") as unknown;
    if (!raw || typeof raw !== "object") return {};
    const out: Answers = {};
    for (const [qid, v] of Object.entries(raw as Record<string, unknown>)) {
      if (Array.isArray(v) && v.every((c) => typeof c === "string")) out[qid] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function writePending(attemptId: string, pending: Answers) {
  try {
    if (Object.keys(pending).length) sessionStorage.setItem(PENDING_PREFIX + attemptId, JSON.stringify(pending));
    else sessionStorage.removeItem(PENDING_PREFIX + attemptId);
  } catch {
    /* private mode / full: memory still holds them */
  }
}

/** Debounced per-question autosave. Writes to one question never overlap, a
 *  failed write retries until it lands, 409 means the server closed it and 423
 *  that another device has the exam open now.
 *  `saved` is what the server already holds; `initial` adds this tab's
 *  unacknowledged answers on top, and those go out again at once. */
function useAutosave(attemptId: string, saved: Answers, initial: Answers, onClosed: () => void, onMoved: () => void) {
  const latest = useRef<Answers>(initial);
  const sent = useRef<Record<string, string>>(
    Object.fromEntries(Object.entries(saved).map(([k, v]) => [k, answerKey(v)])),
  );
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const inflight = useRef(new Set<string>());
  const failed = useRef(new Set<string>());
  const stopped = useRef(false);
  const everSaved = useRef(false);
  const closedRef = useRef(onClosed);
  closedRef.current = onClosed;
  const movedRef = useRef(onMoved);
  movedRef.current = onMoved;
  const [state, setState] = useState<SaveState>("idle");

  const refresh = useCallback(() => {
    if (failed.current.size) setState("error");
    else if (inflight.current.size || timers.current.size) setState("saving");
    else setState(everSaved.current ? "saved" : "idle");
  }, []);

  /** The answers the server hasn't acknowledged yet. */
  const unsent = useCallback(
    (): Answers => Object.fromEntries(Object.entries(latest.current).filter(([qid, v]) => sent.current[qid] !== answerKey(v))),
    [],
  );
  const mirror = useCallback(() => writePending(attemptId, unsent()), [attemptId, unsent]);

  const flush = useCallback(
    async (qid: string) => {
      timers.current.delete(qid);
      if (stopped.current || inflight.current.has(qid)) return refresh();
      const value = latest.current[qid] ?? [];
      const key = answerKey(value);
      if (sent.current[qid] === key) {
        failed.current.delete(qid);
        return refresh();
      }
      inflight.current.add(qid);
      refresh();
      let retry = false;
      try {
        await saveAnswer(attemptId, qid, value);
        sent.current[qid] = key;
        everSaved.current = true;
        failed.current.delete(qid);
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) {
          stopped.current = true;
          closedRef.current();
        } else if (e instanceof ApiError && e.status === 423) {
          stopped.current = true;
          movedRef.current();
        } else {
          failed.current.add(qid);
          retry = true;
        }
      } finally {
        inflight.current.delete(qid);
      }
      if (stopped.current) return;
      mirror();
      if (retry) schedule(qid, 3000);
      // Changed again while the write was in flight: send the newer value.
      else if (sent.current[qid] !== answerKey(latest.current[qid] ?? [])) schedule(qid, 0);
      refresh();
    },
    [attemptId, refresh, mirror],
  );

  function schedule(qid: string, delay: number) {
    const old = timers.current.get(qid);
    if (old) clearTimeout(old);
    timers.current.set(
      qid,
      setTimeout(() => void flush(qid), delay),
    );
    refresh();
  }

  const change = (qid: string, value: string[]) => {
    latest.current = { ...latest.current, [qid]: value };
    mirror();
    schedule(qid, 400);
  };

  /** Stop all background writes (the final submit carries what is unsent). */
  const stop = () => {
    stopped.current = true;
    timers.current.forEach((t) => clearTimeout(t));
    timers.current.clear();
  };
  /** Back to background saving (a submit failed): re-send whatever is unsaved. */
  const resume = () => {
    stopped.current = false;
    for (const qid of Object.keys(unsent())) schedule(qid, 0);
  };
  /** The attempt is over (submitted or closed): nothing left to restore. */
  const discard = () => writePending(attemptId, {});

  useEffect(() => {
    // Restored from this tab's storage: those go out now.
    mirror();
    for (const qid of Object.keys(unsent())) schedule(qid, 0);
    const t = timers.current;
    return () => t.forEach((x) => clearTimeout(x));
  }, []);

  // Off to another app or tab: what still waits for its moment goes out now. A
  // phone may close a page in the background without telling it anything more.
  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState !== "hidden") return;
      for (const [qid, t] of [...timers.current]) {
        clearTimeout(t);
        void flush(qid);
      }
    };
    document.addEventListener("visibilitychange", onHidden);
    return () => document.removeEventListener("visibilitychange", onHidden);
  }, [flush]);

  // The page going away (reload, tab or app closed): whatever isn't
  // acknowledged yet goes out with keepalive, which outlives the page.
  useEffect(() => {
    const onHide = () => {
      const token = getToken();
      for (const [qid, value] of Object.entries(unsent())) {
        void fetch(`${API_BASE_URL}${answerPath(attemptId, qid)}`, {
          method: "PUT",
          keepalive: true,
          headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({ choice_ids: value }),
        }).catch(() => {});
      }
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [attemptId, unsent]);

  return { state, change, stop, resume, discard, unsent };
}

/** The server lets another device in after 90 seconds without a sign of this page. */
const REPORT_EVERY_MS = 25_000;

/** What ends the exam: the student handing it in, the clock, or the server
 *  having ended it already (time ran out there, or another tab handed it in). */
type FinishReason = "student" | "time" | "closed";

function TakeView({
  attempt,
  offset,
  onDone,
  onClosed,
  onMoved,
}: {
  attempt: AttemptStart;
  offset: number;
  onDone: (r: AttemptResult, auto: boolean, lost: number) => void;
  onClosed: () => void;
  /** Another device has the exam open now. */
  onMoved: () => void;
}) {
  const questions = attempt.questions;
  const total = questions.length;
  const { saved, initial } = useMemo(() => {
    const ids = new Set(questions.map((q) => q.id));
    const saved: Answers = {};
    for (const s of attempt.saved ?? []) if (ids.has(s.question_id) && s.choice_ids.length) saved[s.question_id] = s.choice_ids;
    // What this tab chose but the server never acknowledged wins over what it holds.
    const initial: Answers = { ...saved };
    for (const [qid, v] of Object.entries(readPending(attempt.attempt_id))) if (ids.has(qid)) initial[qid] = v;
    return { saved, initial };
  }, [attempt.attempt_id, attempt.saved, questions]);
  const [answers, setAnswers] = useState<Answers>(initial);
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const [index, setIndex] = useState(() => {
    // Resume on the first question still open.
    const i = questions.findIndex((q) => !initial[q.id]?.length);
    return i < 0 ? 0 : i;
  });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submitGuard = useRef(false);

  const [closed, setClosed] = useState(false);
  const closedOnce = useRef(false);
  const handleClosed = () => {
    if (closedOnce.current) return;
    closedOnce.current = true;
    setClosed(true);
    // Collect the result the server kept.
    void finish("closed");
  };
  const movedOnce = useRef(false);
  const handleMoved = () => {
    if (movedOnce.current) return;
    movedOnce.current = true;
    // What never left this device is dropped: brought back later it would
    // replace what was answered on the other one meanwhile.
    save.stop();
    save.discard();
    onMoved();
  };
  const save = useAutosave(attempt.attempt_id, saved, initial, handleClosed, handleMoved);

  // The attempt stays with this device while its page reports. Coming back to
  // the page asks at once whether another device took over meanwhile.
  const report = useRef(() => {});
  report.current = () => {
    if (submitGuard.current || closedOnce.current || movedOnce.current) return;
    stillHere(attempt.attempt_id).catch((e) => {
      if (!(e instanceof ApiError)) return;
      if (e.status === 409) handleClosed();
      else if (e.status === 423) handleMoved();
    });
  };
  useEffect(() => {
    const t = setInterval(() => report.current(), REPORT_EVERY_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") report.current();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  /** The time-up submit's next try, if the last one failed. */
  const retryTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    return () => window.clearTimeout(retryTimer.current);
  }, []);

  /* ── clock ── */
  const deadlineMs = attempt.deadline ? new Date(attempt.deadline).getTime() : null;
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    if (deadlineMs == null) return;
    const t = setInterval(() => setNow(Date.now() + offset), 500);
    return () => clearInterval(t);
  }, [deadlineMs, offset]);
  const remaining = deadlineMs != null ? Math.max(0, Math.ceil((deadlineMs - now) / 1000)) : null;
  const low = remaining != null && remaining < 60;
  /** Nothing chosen from here on would count: the choices are shut. */
  const over = submitting || closed || remaining === 0;

  async function finish(reason: FinishReason) {
    if (submitGuard.current) return;
    submitGuard.current = true;
    setSubmitting(true);
    save.stop();
    // Only what the server hasn't got from here. Sending every question, blank
    // ones too, would wipe answers saved from another device or tab.
    const payload = Object.entries(save.unsent()).map(([question_id, choice_ids]) => ({ question_id, choice_ids }));
    try {
      const r = await submitAttempt(attempt.attempt_id, payload);
      save.discard();
      setConfirmOpen(false);
      const answered = questions.filter((q) => answersRef.current[q.id]?.length).length;
      onDone(r, reason === "time" || r.auto_submitted, Math.max(0, answered - r.answered));
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        save.discard();
        onClosed();
        return;
      }
      if (e instanceof ApiError && e.status === 423) return handleMoved();
      submitGuard.current = false;
      setSubmitting(false);
      save.resume();
      toast.error(errorMessage(e, "تعذّر تسليم الامتحان. تحقق من اتصالك بالإنترنت وحاول مرة أخرى"), { id: "exam-submit" });
      // It is over (or the time ran out during this very try): keep trying on
      // our own, the student can't do anything else.
      const timeIsUp = deadlineMs != null && Date.now() + offset >= deadlineMs;
      if (reason !== "student" || timeIsUp) {
        retryTimer.current = window.setTimeout(() => void finish(reason === "closed" ? "closed" : "time"), 4000);
      }
    }
  }

  // Time's up → submit exactly once.
  useEffect(() => {
    if (remaining === 0) void finish("time");
  }, [remaining === 0]);

  const answeredCount = questions.filter((q) => answers[q.id]?.length).length;
  const unansweredNums = questions.map((q, i) => (answers[q.id]?.length ? null : i + 1)).filter((n): n is number => n != null);
  const q = questions[index];

  function choose(question: StudentQuestion, choiceId: string) {
    if (over) return;
    const cur = answers[question.id] ?? [];
    const next = question.multi ? (cur.includes(choiceId) ? cur.filter((c) => c !== choiceId) : [...cur, choiceId]) : [choiceId];
    setAnswers((a) => ({ ...a, [question.id]: next }));
    save.change(question.id, next);
  }

  /** The student moved to another question: the keyboard follows (the button
   *  pressed belonged to the question that just left the screen). */
  const moved = useRef(false);
  function go(i: number) {
    moved.current = true;
    setIndex(Math.max(0, Math.min(total - 1, i)));
    setNavOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const timer =
    remaining != null ? (
      <span
        role="timer"
        aria-label="الوقت المتبقي"
        className={`flex items-center gap-8 rounded-pills px-16 py-8 font-numeric text-body font-bold ${
          low ? "animate-pulse bg-danger text-white" : "bg-white/10 text-white"
        }`}
      >
        <Timer className="size-[18px]" aria-hidden />
        <bdi dir="ltr">{clock(remaining)}</bdi>
      </span>
    ) : (
      <span className="rounded-pills bg-white/10 px-16 py-8 text-body-sm font-semibold text-white">بلا وقت محدد</span>
    );

  const navigator = (
    <Navigator
      questions={questions}
      answers={answers}
      index={index}
      onJump={go}
    />
  );

  return (
    <ExamShell title={attempt.exam_name} timer={timer}>
      {low && (
        <p role="alert" className="mb-20 flex items-center gap-10 rounded-buttons border border-danger/40 bg-danger-soft px-20 py-12 text-body font-bold text-danger-fg">
          <AlertCircle className="size-[18px] shrink-0" aria-hidden />
          {remaining === 0 ? "انتهى الوقت، جارٍ تسليم الامتحان..." : "تبقّى أقل من دقيقة، وسيتم تسليم الامتحان تلقائيًا عند انتهاء الوقت."}
        </p>
      )}

      <PictureLoader questions={questions} />

      {/* Phones/tablets: collapsible strip with the question map. */}
      <div className="sticky top-[72px] z-20 mb-16 lg:hidden">
        <div className="overflow-hidden rounded-cards border border-fog bg-pure-white/95 shadow-card backdrop-blur">
          <button
            type="button"
            onClick={() => setNavOpen((o) => !o)}
            aria-expanded={navOpen}
            className="flex w-full items-center justify-between gap-12 px-16 py-12 text-start"
          >
            <span className="text-body font-bold text-strong">
              أجبت عن <bdi dir="ltr" className="font-numeric">{answeredCount}</bdi> من <bdi dir="ltr" className="font-numeric">{total}</bdi>
            </span>
            <span className="flex items-center gap-8 text-caption text-mid-gray">
              <SaveStatus state={save.state} />
              <ChevronDown className={`size-[18px] transition-transform ${navOpen ? "rotate-180" : ""}`} aria-hidden />
            </span>
          </button>
          <Progress value={answeredCount} total={total} />
          {navOpen && <div className="border-t border-fog p-12 animate-fade-in">{navigator}</div>}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-24 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start xl:gap-32">
        {q ? (
          <QuestionCard
            key={q.id}
            question={q}
            index={index}
            total={total}
            chosen={answers[q.id] ?? []}
            disabled={over}
            takeFocus={moved.current}
            onChoose={(cid) => choose(q, cid)}
            footer={
              <div className="flex flex-wrap items-center justify-between gap-8 border-t border-fog pt-20">
                <Button variant="outline" onClick={() => go(index - 1)} disabled={index === 0} className={BIG}>
                  <ChevronRight className="size-[18px]" />
                  السابق
                </Button>
                {index < total - 1 ? (
                  <Button onClick={() => go(index + 1)} className={BIG}>
                    التالي
                    <ChevronLeft className="size-[18px]" />
                  </Button>
                ) : (
                  <Button onClick={() => setConfirmOpen(true)} loading={submitting} className={BIG}>
                    سلّم الامتحان
                  </Button>
                )}
              </div>
            }
          />
        ) : (
          <Card>
            <p className="text-center text-body-sm text-mid-gray">لا توجد أسئلة في هذا الامتحان.</p>
          </Card>
        )}

        <aside className="hidden flex-col gap-16 lg:sticky lg:top-[96px] lg:flex">
          <Card className="flex flex-col gap-16 !p-20">
            <div className="flex items-center justify-between gap-8">
              <p className="text-body font-bold text-strong">
                أجبت عن <bdi dir="ltr" className="font-numeric">{answeredCount}</bdi> من <bdi dir="ltr" className="font-numeric">{total}</bdi>
              </p>
              <span className="text-caption text-mid-gray">
                <SaveStatus state={save.state} />
              </span>
            </div>
            <div className="overflow-hidden rounded-pills">
              <Progress value={answeredCount} total={total} />
            </div>
            {navigator}
            <Legend />
          </Card>
          <Button onClick={() => setConfirmOpen(true)} loading={submitting} className={`w-full ${BIG}`}>
            <Check className="size-[18px]" />
            سلّم الامتحان
          </Button>
        </aside>
      </div>

      {/* Phones: submit always reachable under the question. */}
      <div className="mt-16 lg:hidden">
        <Button variant="outline" onClick={() => setConfirmOpen(true)} loading={submitting} className={`w-full ${BIG}`}>
          <Check className="size-[18px]" />
          سلّم الامتحان
        </Button>
      </div>

      <SubmitDialog
        open={confirmOpen}
        onClose={() => !submitting && setConfirmOpen(false)}
        unanswered={unansweredNums}
        total={total}
        busy={submitting}
        onJump={(n) => {
          setConfirmOpen(false);
          go(n - 1);
        }}
        onConfirm={() => void finish("student")}
      />
    </ExamShell>
  );
}

/** After "عن": "سؤال واحد / سؤالين / 3 أسئلة / 11 سؤالًا". */
function questionsLabel(n: number): string {
  if (n === 1) return "سؤال واحد";
  if (n === 2) return "سؤالين";
  return n <= 10 ? `${n} أسئلة` : `${n} سؤالًا`;
}

/** Bigger action buttons inside the exam. */
const BIG = "!px-24 !py-12 !text-body";

function Progress({ value, total }: { value: number; total: number }) {
  return (
    <div className="h-[6px] w-full bg-fog" aria-hidden>
      <div className="h-full bg-aubergine transition-all duration-300" style={{ width: `${total ? (value / total) * 100 : 0}%` }} />
    </div>
  );
}

function SaveStatus({ state }: { state: SaveState }) {
  if (state === "saving") return <span className="whitespace-nowrap">جارٍ الحفظ...</span>;
  if (state === "saved")
    return (
      <span className="flex items-center gap-4 whitespace-nowrap">
        <Check className="size-[14px]" aria-hidden />
        تم الحفظ
      </span>
    );
  if (state === "error") return <span className="whitespace-nowrap font-semibold text-danger-fg">لم يتم الحفظ، جارٍ إعادة المحاولة</span>;
  return null;
}

function Navigator({
  questions,
  answers,
  index,
  onJump,
}: {
  questions: StudentQuestion[];
  answers: Answers;
  index: number;
  onJump: (i: number) => void;
}) {
  return (
    <ol className="grid grid-cols-[repeat(auto-fill,minmax(46px,1fr))] gap-8" aria-label="الأسئلة">
      {questions.map((q, i) => {
        const done = !!answers[q.id]?.length;
        const current = i === index;
        return (
          <li key={q.id}>
            <button
              type="button"
              onClick={() => onJump(i)}
              aria-current={current ? "step" : undefined}
              aria-label={`السؤال ${i + 1}${done ? "، تمت الإجابة" : "، بلا إجابة"}`}
              className={`flex h-[46px] w-full items-center justify-center rounded-[10px] border font-numeric text-body font-bold ${
                done ? "border-aubergine bg-aubergine text-white" : "border-carbon/25 bg-pure-white text-charcoal hover:bg-purple-haze"
              } ${current ? "ring-2 ring-aubergine ring-offset-2 ring-offset-pure-white" : ""}`}
            >
              {i + 1}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap gap-x-16 gap-y-6 text-body-sm text-mid-gray">
      <span className="flex items-center gap-6">
        <span className="size-[12px] rounded-[4px] bg-aubergine" aria-hidden />
        تمت الإجابة
      </span>
      <span className="flex items-center gap-6">
        <span className="size-[12px] rounded-[4px] border border-carbon/25" aria-hidden />
        بلا إجابة
      </span>
      <span className="flex items-center gap-6">
        <span className="size-[12px] rounded-[4px] ring-2 ring-aubergine" aria-hidden />
        السؤال الحالي
      </span>
    </div>
  );
}

/** Fetches the exam's pictures one after another once it opens and holds them
 *  while it runs, so a question reached after the connection dropped still has
 *  its picture. One at a time: on a slow line the answers must get through. */
function PictureLoader({ questions }: { questions: StudentQuestion[] }) {
  const pictures = questions.filter((q) => q.has_image);
  const [upTo, setUpTo] = useState(1);
  return pictures.slice(0, upTo).map((q, i) => <Picture key={q.id} question={q} onSettled={() => setUpTo((n) => Math.max(n, i + 2))} />);
}

function Picture({ question, onSettled }: { question: StudentQuestion; onSettled: () => void }) {
  const q = useAuthedImageQuery(picturePath(question), question.image_version);
  const settled = q.isSuccess || q.isError;
  useEffect(() => {
    if (settled) onSettled();
  }, [settled]);
  // A failed one is asked for again until it lands, unless it isn't there at all.
  useEffect(() => {
    if (!q.isError || (q.error instanceof ApiError && q.error.status === 404)) return;
    const t = setTimeout(() => void q.refetch(), 10_000);
    return () => clearTimeout(t);
  }, [q.isError, q.errorUpdatedAt]);
  return null;
}

const picturePath = (q: StudentQuestion) => `/questions/${q.id}/image`;

function QuestionCard({
  question: q,
  index,
  total,
  chosen,
  disabled,
  takeFocus,
  onChoose,
  footer,
}: {
  question: StudentQuestion;
  index: number;
  total: number;
  chosen: string[];
  disabled: boolean;
  /** Put the keyboard on this question as it appears. */
  takeFocus: boolean;
  onChoose: (choiceId: string) => void;
  footer: ReactNode;
}) {
  const fieldRef = useRef<HTMLFieldSetElement>(null);
  useEffect(() => {
    if (takeFocus) fieldRef.current?.focus({ preventScroll: true });
  }, []);
  return (
    <Card className="flex flex-col gap-24 !p-20 animate-fade-in sm:!p-32 xl:!p-40">
      <div className="flex flex-wrap items-center justify-between gap-8">
        <span className="text-body-sm font-semibold text-mid-gray">
          السؤال <bdi dir="ltr" className="font-numeric text-strong">{index + 1}</bdi> من <bdi dir="ltr" className="font-numeric">{total}</bdi>
        </span>
        <span className="inline-flex items-center rounded-badges bg-purple-haze px-12 py-6 text-body-sm font-semibold text-brand">{pointsLabel(q.points)}</span>
      </div>
      <fieldset ref={fieldRef} tabIndex={-1} className="flex min-w-0 flex-col gap-20 focus:outline-none">
        <legend className="sr-only">السؤال {index + 1}</legend>
        {q.text?.trim() && <p className="whitespace-pre-wrap break-words text-title font-bold leading-[1.9] text-strong sm:text-subheading">{q.text}</p>}
        {q.has_image && (
          <AuthedImage
            path={picturePath(q)}
            version={q.image_version}
            alt={`صورة السؤال ${index + 1}`}
            className="max-h-[34rem] w-auto max-w-full self-start rounded-buttons border border-fog object-contain"
          />
        )}
        {q.multi && (
          <p className="flex items-center gap-8 text-body-sm font-semibold text-brand">
            <ListChecks className="size-[18px]" aria-hidden />
            اختر كل الإجابات الصحيحة
          </p>
        )}
        <ul className="flex flex-col gap-12">
          {q.choices.map((c) => {
            const checked = chosen.includes(c.id);
            return (
              <li key={c.id}>
                <label
                  className={`flex min-h-[64px] items-center gap-16 rounded-buttons border-2 px-20 py-12 text-body sm:min-h-[72px] sm:px-24 sm:text-title ${
                    checked ? "border-aubergine bg-purple-haze font-semibold text-strong" : `border-fog text-charcoal ${disabled ? "" : "hover:border-accent-line hover:bg-purple-haze"}`
                  } ${disabled ? "cursor-default opacity-70" : "cursor-pointer"}`}
                >
                  <input
                    type={q.multi ? "checkbox" : "radio"}
                    name={`q-${q.id}`}
                    checked={checked}
                    disabled={disabled}
                    onChange={() => onChoose(c.id)}
                    className="size-[22px] shrink-0 accent-aubergine sm:size-[24px]"
                  />
                  <span className="min-w-0 flex-1 break-words">{c.text}</span>
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>
      {footer}
    </Card>
  );
}

function SubmitDialog({
  open,
  onClose,
  unanswered,
  total,
  busy,
  onJump,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  unanswered: number[];
  total: number;
  busy: boolean;
  onJump: (n: number) => void;
  onConfirm: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="تسليم الامتحان؟"
      footer={
        <>
          <Button loading={busy} onClick={onConfirm}>
            سلّم الآن
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            العودة إلى الأسئلة
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-12 text-body-sm text-charcoal">
        <p>
          أجبت عن <bdi dir="ltr" className="font-numeric font-semibold text-strong">{total - unanswered.length}</bdi> من{" "}
          <bdi dir="ltr" className="font-numeric font-semibold text-strong">{total}</bdi> سؤال. لا يمكنك تغيير إجاباتك بعد التسليم.
        </p>
        {unanswered.length > 0 && (
          <div className="flex flex-col gap-10 rounded-buttons border border-danger/40 bg-danger-soft p-12">
            <p className="flex items-start gap-8 font-semibold text-danger-fg">
              <AlertCircle className="mt-[2px] size-[16px] shrink-0" aria-hidden />
              لم تجب عن {questionsLabel(unanswered.length)}، ودرجة أي سؤال بلا إجابة صفر.
            </p>
            <div className="flex flex-wrap gap-6">
              {unanswered.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => onJump(n)}
                  disabled={busy}
                  aria-label={`انتقل إلى السؤال ${n}`}
                  className="flex size-[34px] items-center justify-center rounded-[8px] border border-danger/50 bg-pure-white font-numeric text-caption font-semibold text-danger-fg hover:bg-purple-haze"
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ─────────────────────────── Result ─────────────────────────── */

function ResultView({
  result,
  timeUp,
  lost,
  onBack,
}: {
  result: AttemptResult;
  timeUp: boolean;
  lost: number;
  onBack: () => void;
}) {
  const [reviewing, setReviewing] = useState(false);
  const reviewQ = useAttemptReview(reviewing ? result.attempt_id : null);
  const auto = timeUp || result.auto_submitted;
  const autoNote = auto && (
    <div className="flex flex-col items-center gap-8">
      <p className="flex items-center gap-6 rounded-buttons bg-danger-soft px-12 py-8 text-caption font-semibold text-danger-fg">
        <Timer className="size-[14px]" aria-hidden />
        انتهى الوقت وتم تسليم الامتحان تلقائيًا
      </p>
      {lost > 0 && <p className="text-caption text-charcoal">لم يتم احتساب إجابتك عن {questionsLabel(lost)} لأنها لم تصل قبل انتهاء الوقت.</p>}
    </div>
  );
  const back = <BackLink label="المحاضرة" onClick={onBack} />;

  if (reviewing) {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-24">
        <div className="flex flex-wrap items-center justify-between gap-8">
          <Button variant="outline" onClick={() => setReviewing(false)}>
            <ArrowRight className="size-[16px]" />
            العودة إلى النتيجة
          </Button>
          {back}
        </div>
        {reviewQ.isError ? (
          <ErrorState message="تعذّر تحميل المراجعة" error={reviewQ.error} onRetry={() => reviewQ.refetch()} />
        ) : reviewQ.data ? (
          <ReviewList review={reviewQ.data} />
        ) : (
          <Loader />
        )}
      </div>
    );
  }

  if (!result.result_visible) {
    return (
      <Card className="mx-auto flex w-full max-w-2xl flex-col items-center gap-12 py-32 text-center">
        <span className="flex size-[64px] items-center justify-center rounded-pills bg-success-soft text-success-fg">
          <CircleCheck className="size-[34px]" aria-hidden />
        </span>
        <p className="text-subheading font-bold text-strong">تم تسليم الامتحان ✓</p>
        {autoNote}
        <p className="text-body-sm text-charcoal">
          {result.result_available_at ? (
            <>ستظهر النتيجة يوم {formatDateTime(result.result_available_at)}</>
          ) : (
            "سيعلن المدرس النتيجة"
          )}
        </p>
        <p className="text-caption text-mid-gray">
          أجبت عن <bdi dir="ltr" className="font-numeric">{result.answered}</bdi> سؤال
          {result.time_spent_seconds != null && (
            <>
              {" · "}
              <TimeSpent seconds={result.time_spent_seconds} durationMinutes={result.duration_minutes} lead="في" />
            </>
          )}
        </p>
        <div className="mt-8">{back}</div>
      </Card>
    );
  }

  const score = result.score_pct != null ? Math.round(Number(result.score_pct) * 100) / 100 : 0;
  return (
    <Card className="mx-auto flex w-full max-w-2xl flex-col items-center gap-16 py-32 text-center">
      <p className="text-body font-bold text-strong">نتيجة الامتحان</p>
      <Gauge value={score} size={160} tone={result.passed ? "success" : "danger"} />
      {result.passed != null && <Badge tone={result.passed ? "success" : "danger"}>{result.passed ? "ناجح" : "لم تنجح هذه المرة"}</Badge>}
      <div className="flex flex-col items-center gap-6 text-body-sm text-charcoal">
        {result.score_points != null && (
          <p>
            <bdi dir="ltr" className="font-numeric text-body font-bold text-strong">{pts(result.score_points)}</bdi> من{" "}
            <bdi dir="ltr" className="font-numeric font-semibold text-strong">{pts(result.total_points)}</bdi> درجة
          </p>
        )}
        {result.correct != null && (
          <p>
            أجبت إجابة صحيحة عن <bdi dir="ltr" className="font-numeric font-semibold text-strong">{result.correct}</bdi> من{" "}
            <bdi dir="ltr" className="font-numeric font-semibold text-strong">{result.total}</bdi> سؤال
          </p>
        )}
        {result.time_spent_seconds != null && (
          <p>
            <TimeSpent seconds={result.time_spent_seconds} durationMinutes={result.duration_minutes} />
          </p>
        )}
        {result.pass_percentage != null && (
          <p className="text-caption text-mid-gray">
            نسبة النجاح <bdi dir="ltr" className="font-numeric">{result.pass_percentage}%</bdi>
          </p>
        )}
      </div>
      {autoNote}
      {result.answers_visible === false && <p className="text-body-sm text-mid-gray">ستظهر الإجابات الصحيحة بعد استخدام كل المحاولات.</p>}
      <div className="mt-8 flex flex-wrap justify-center gap-8">
        {result.answers_visible !== false && (
          <Button onClick={() => setReviewing(true)}>
            <Eye className="size-[16px]" />
            راجع إجاباتك
          </Button>
        )}
        {back}
      </div>
    </Card>
  );
}
