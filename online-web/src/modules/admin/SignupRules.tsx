import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { Link } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import { AlertCircle } from "@/components/icons";
import { Card, ErrorState, Skeleton, Switch } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { getSignupSettings, setSignupSettings, type SignupRules as Rules, type SignupSettings } from "./requestsApi";

const KEY = ["signup-settings"];

/** The two rules on new accounts, each on its own switch, applied at once. */
export function SignupRules() {
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const canEdit = hasPermission("update:signup:settings");
  const canLink = hasPermission("update:whatsapp");
  const q = useQuery({ queryKey: KEY, queryFn: getSignupSettings, refetchInterval: 20_000 });

  const save = useMutation({
    mutationFn: setSignupSettings,
    onMutate: async (next: Partial<Rules>) => {
      await qc.cancelQueries({ queryKey: KEY });
      const prev = qc.getQueryData<SignupSettings>(KEY);
      if (prev) qc.setQueryData<SignupSettings>(KEY, { ...prev, ...next });
      return { prev };
    },
    onSuccess: (saved) => {
      qc.setQueryData(KEY, saved);
      qc.invalidateQueries({ queryKey: ["signup-options"] });
      toast.success("تم الحفظ");
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(KEY, ctx.prev);
      toast.error(errorMessage(e, "تعذّر حفظ التعديل"));
    },
  });

  if (q.isLoading) return <Skeleton className="h-[150px] w-full rounded-cards" />;
  if (q.isError || !q.data) return <ErrorState message="تعذّر تحميل شروط التسجيل" error={q.error} onRetry={() => q.refetch()} />;
  const s = q.data;
  const linkHint = canLink ? (
    <Link to="/admin/whatsapp" className="font-semibold text-brand hover:underline">
      اربط رقم الواتساب
    </Link>
  ) : (
    "يلزم ربط رقم الواتساب"
  );

  return (
    <Card className="flex flex-col gap-20 !p-20">
      {s.verify_whatsapp && !s.whatsapp_connected && (
        <div role="alert" className="flex items-start gap-10 rounded-buttons bg-danger-soft px-12 py-10 text-body-sm text-danger-fg">
          <AlertCircle className="mt-[3px] size-[18px] shrink-0" aria-hidden />
          <p>
            <b>التسجيل متوقف الآن.</b>{" "}
            {s.resting_until ? (
              <>
                طلب واتساب إيقاف فحص الأرقام حتى {formatDateTime(s.resting_until)}. لتستمر التسجيلات الآن، أوقف تأكيد الأرقام.
              </>
            ) : (
              <>تأكيد الأرقام مفعّل ورقم الواتساب غير متصل، فلا يستطيع أي طالب إنشاء حساب. {linkHint} أو أوقف تأكيد الأرقام.</>
            )}
          </p>
        </div>
      )}
      <div className="grid grid-cols-1 gap-20 md:grid-cols-2 md:gap-32">
        <div className="flex flex-col gap-8">
          <Switch
            checked={s.verify_whatsapp}
            disabled={!canEdit || save.isPending || (!s.verify_whatsapp && !s.whatsapp_connected)}
            onChange={(v) => save.mutate({ verify_whatsapp: v })}
            label="تأكيد الأرقام بالواتساب"
            description="يُرفض أي رقم ليس عليه واتساب، للطالب أو لولي الأمر، ويُرسل كود إلى رقم الطالب لتأكيده. ينطبق أيضًا عند تغيير الطالب لرقمه."
          />
          {!s.verify_whatsapp && !s.whatsapp_connected && (
            <p className="text-caption text-mid-gray">{linkHint} أولًا لتتمكن من تفعيله.</p>
          )}
        </div>
        <Switch
          checked={s.review_requests}
          disabled={!canEdit || save.isPending}
          onChange={(v) => save.mutate({ review_requests: v })}
          label="مراجعة الطلبات قبل فتح الحساب"
          description={
            s.review_requests
              ? s.whatsapp_connected
                ? "لا يستطيع الطالب الدخول إلا بعد الموافقة على طلبه، وتصله رسالة واتساب عند الموافقة."
                : "لا يستطيع الطالب الدخول إلا بعد الموافقة على طلبه. رقم الواتساب غير متصل، فلن تصله رسالة عند الموافقة."
              : "يدخل الطالب إلى حسابه بمجرد التسجيل، دون انتظار موافقة."
          }
        />
      </div>
    </Card>
  );
}
