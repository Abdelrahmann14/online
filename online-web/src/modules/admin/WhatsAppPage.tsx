import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { Badge, Button, Card, ConfirmDialog, ErrorState, Loader, PageHeader } from "@/components/ui";
import { AlertCircle, MessageCircle, RefreshCw } from "@/components/icons";
import { errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { getWhatsApp, linkWhatsApp, unlinkWhatsApp, type WhatsAppStatus } from "./requestsApi";

const KEY = ["whatsapp"];

/** Why the number is not connected, and what to do about it. */
const PROBLEMS: Record<NonNullable<WhatsAppStatus["problem"]>, string> = {
  qr_expired: "انتهت مدة رمز الربط قبل مسحه. اطلب رمزًا جديدًا.",
  logged_out: "تم فصل الرقم من الهاتف (الأجهزة المرتبطة). اربطه من جديد.",
  replaced: "يستخدم برنامج آخر الربط نفسه. أوقفه ثم أعد الاتصال.",
  locked: "أوقف واتساب هذا الرقم. افتح واتساب على الهاتف لمعرفة المطلوب، ثم اربطه من جديد أو اربط رقمًا آخر.",
  banned: "حظر واتساب هذا الرقم. افتح واتساب على الهاتف لمعرفة التفاصيل، أو اربط رقمًا آخر.",
  failed: "تعذّر الاتصال بواتساب. تأكد من الإنترنت على الخادم وحاول مرة أخرى.",
};

const STEPS = [
  "افتح واتساب على الهاتف الذي عليه رقم المنصة.",
  "من الإعدادات، افتح «الأجهزة المرتبطة».",
  "اضغط «ربط جهاز»، ثم وجّه الكاميرا إلى الرمز.",
];

/** The number the platform writes to students from: link it by scanning, or unlink it. */
export function WhatsAppPage() {
  const qc = useQueryClient();
  const [unlinking, setUnlinking] = useState(false);
  const q = useQuery({
    queryKey: KEY,
    queryFn: getWhatsApp,
    // While linking, the code changes every 20 seconds and the scan should show at once.
    refetchInterval: ({ state: { data } }) =>
      data && ["starting", "qr", "reconnecting"].includes(data.state) ? 2000 : 15_000,
  });
  const done = (s: WhatsAppStatus) => {
    qc.setQueryData(KEY, s);
    qc.invalidateQueries({ queryKey: ["signup-settings"] });
  };
  const link = useMutation({
    mutationFn: linkWhatsApp,
    onSuccess: done,
    onError: (e) => {
      toast.error(errorMessage(e, "تعذّر بدء الربط"));
      q.refetch();
    },
  });
  const unlink = useMutation({
    mutationFn: unlinkWhatsApp,
    onSuccess: (s) => {
      done(s);
      toast.success("تم فصل الرقم");
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر فصل الرقم")),
  });

  const s = q.data;
  return (
    <div className="flex flex-col gap-24">
      <PageHeader title="الواتساب" />
      {q.isLoading ? (
        <Loader />
      ) : q.isError || !s ? (
        <ErrorState message="تعذّر تحميل حالة الواتساب" error={q.error} onRetry={() => q.refetch()} />
      ) : ["connected", "reconnecting", "resting"].includes(s.state) ? (
        <Card className="flex flex-col gap-20 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-16">
            <span className="flex size-[48px] shrink-0 items-center justify-center rounded-pills bg-success-soft text-success-fg">
              <MessageCircle className="size-[22px]" aria-hidden />
            </span>
            <div className="flex flex-col gap-6">
              <p className="flex flex-wrap items-center gap-10">
                <span dir="ltr" className="font-numeric text-body font-bold text-strong">
                  {s.phone}
                </span>
                {s.state === "connected" ? (
                  <Badge tone="success">متصل</Badge>
                ) : (
                  <Badge tone="warning">{s.state === "resting" ? "متوقف مؤقتًا" : "يعيد الاتصال"}</Badge>
                )}
              </p>
              <p className="text-body-sm text-mid-gray">
                {[s.name, s.since && s.state === "connected" ? `متصل منذ ${formatDateTime(s.since)}` : null]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {s.problem && <Problem text={PROBLEMS[s.problem]} />}
              {s.resting_until && (
                <Problem
                  text={`طلب واتساب ${s.state === "resting" ? "إيقاف الرقم" : "إيقاف فحص الأرقام الجديدة"} حتى ${formatDateTime(s.resting_until)}، وسيعود بعدها تلقائيًا.`}
                />
              )}
              <p className="text-body-sm text-mid-gray">
                أرقام تم فحصها في آخر ساعة: <span className="font-numeric font-semibold text-strong">{s.used_hour}</span> من{" "}
                <span className="font-numeric">{s.cap_hour}</span>
              </p>
              <p className="max-w-[36rem] text-body-sm text-charcoal">
                تُرسل من هذا الرقم أكواد تأكيد الأرقام ورسائل الموافقة على الطلبات. لا تقرأ المنصة الرسائل الواردة إليه.
              </p>
            </div>
          </div>
          <Button variant="outline" onClick={() => setUnlinking(true)} loading={unlink.isPending} className="shrink-0">
            فصل الرقم
          </Button>
        </Card>
      ) : (
        <Card className="grid grid-cols-1 items-center gap-32 md:grid-cols-[minmax(0,1fr)_auto] md:!p-32">
          <div className="flex flex-col gap-20">
            <h2 className="text-body font-bold text-strong">اربط رقم المنصة</h2>
            <ol className="flex flex-col gap-12">
              {STEPS.map((t, i) => (
                <li key={t} className="flex items-start gap-12 text-body-sm text-charcoal">
                  <span className="flex size-[24px] shrink-0 items-center justify-center rounded-pills bg-purple-haze font-numeric text-caption font-semibold text-brand">
                    {i + 1}
                  </span>
                  {t}
                </li>
              ))}
            </ol>
            {s.state === "down" ? (
              <Problem text="خدمة الواتساب لا تعمل على الخادم. شغّلها ثم أعد المحاولة." />
            ) : (
              s.problem && <Problem text={PROBLEMS[s.problem]} />
            )}
            <p className="text-caption text-mid-gray">استخدم رقمًا مخصّصًا للمنصة وغير مرتبط ببرنامج آخر، وأبقِ هاتفه متصلًا بالإنترنت من وقت لآخر.</p>
          </div>

          {/* White only under the code: a phone's camera needs that contrast in dark mode too. */}
          <div
            className={`mx-auto flex size-[280px] max-w-full items-center justify-center overflow-hidden rounded-cards border p-12 ${
              s.state === "qr" && s.qr ? "border-fog bg-white" : "border-dashed border-field-line bg-canvas"
            }`}
          >
            {s.state === "qr" && s.qr ? (
              <img src={s.qr} alt="رمز ربط الواتساب" className="size-full" />
            ) : s.state === "starting" || link.isPending ? (
              <span role="status" className="flex flex-col items-center gap-10 text-caption text-mid-gray">
                <RefreshCw className="size-[24px] animate-spin" aria-hidden />
                جارٍ تجهيز الرمز
              </span>
            ) : (
              <Button onClick={() => link.mutate()} disabled={s.state === "down"}>
                إظهار رمز الربط
              </Button>
            )}
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={unlinking}
        onClose={() => setUnlinking(false)}
        onConfirm={async () => {
          await unlink.mutateAsync();
        }}
        title="فصل رقم الواتساب"
        message="ستتوقف أكواد التأكيد ورسائل الموافقة. إذا كان تأكيد الأرقام مفعّلًا، فلن يستطيع أي طالب التسجيل حتى تربط رقمًا أو توقف التأكيد."
        confirmLabel="فصل الرقم"
        danger
      />
    </div>
  );
}

function Problem({ text }: { text: string }) {
  return (
    <p role="alert" className="flex items-start gap-8 text-body-sm font-semibold text-danger-fg">
      <AlertCircle className="mt-[3px] size-[16px] shrink-0" aria-hidden />
      {text}
    </p>
  );
}
