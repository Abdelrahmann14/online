import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  Badge,
  Button,
  Card,
  Checkbox,
  EmptyState,
  ErrorState,
  Loader,
  Modal,
  PageHeader,
  Pagination,
  SearchInput,
  TableBar,
  TabPanel,
  Tabs,
} from "@/components/ui";
import { Check, Pencil, Search, UserPlus } from "@/components/icons";
import { useAuth } from "@/auth/AuthContext";
import { ApiError, errorMessage } from "@/lib/api";
import { formatStamp } from "@/lib/format";
import { useDebounced } from "@/lib/hooks";
import { approveRequests, listRequests, rejectRequest, type RequestStatus, type SignupRequestRow } from "./requestsApi";
import { SignupRules } from "./SignupRules";

const TABS: { id: RequestStatus; label: string }[] = [
  { id: "pending", label: "في الانتظار" },
  { id: "approved", label: "تمت الموافقة" },
  { id: "rejected", label: "معادة للتعديل" },
];

const EMPTY: Record<RequestStatus, string> = {
  pending: "لا توجد طلبات في الانتظار",
  approved: "لم تتم الموافقة على أي طلب بعد",
  rejected: "لا توجد طلبات في انتظار تعديل من الطلاب",
};

/** «طلب واحد» / «طلبان» / «5 طلبات» / «12 طلبًا». */
function requestsCount(n: number): string {
  if (n === 1) return "طلب واحد";
  if (n === 2) return "طلبين";
  const r = n % 100;
  return `${n} ${r >= 3 && r <= 10 ? "طلبات" : r >= 11 ? "طلبًا" : "طلب"}`;
}

/** New accounts: staff read what each student wrote, then open the account or send it back to be corrected. */
export function RequestsPage() {
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const canDecide = hasPermission("approve:signup:requests");
  const [tab, setTab] = useState<RequestStatus>("pending");
  const [q, setQ] = useState("");
  const term = useDebounced(q);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const [picked, setPicked] = useState<string[]>([]);
  const [rejecting, setRejecting] = useState<SignupRequestRow | null>(null);

  const listQ = useQuery({
    queryKey: ["signup-requests", tab, term, page, size],
    queryFn: () => listRequests(tab, term, page, size),
    // Never another tab's rows: they would stand here with this tab's buttons.
    placeholderData: (prev, q) => (q?.queryKey[1] === tab ? prev : undefined),
    refetchInterval: 20_000,
  });
  const rows = listQ.data?.content ?? [];

  // Only what is on screen can stay picked (someone else may have decided on a row).
  useEffect(() => {
    if (!listQ.data) return;
    const here = new Set(listQ.data.content.map((r) => r.id));
    setPicked((p) => (p.every((id) => here.has(id)) ? p : p.filter((id) => here.has(id))));
  }, [listQ.data]);
  useEffect(() => {
    if (listQ.data && page > 0 && page >= listQ.data.total_pages) setPage(Math.max(0, listQ.data.total_pages - 1));
  }, [listQ.data, page]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["signup-requests"] });
    qc.invalidateQueries({ queryKey: ["users"] });
  };
  const approve = useMutation({
    mutationFn: (ids: string[]) => approveRequests(ids, tab),
    onSuccess: ({ approved }, ids) => {
      const skipped = ids.length - approved;
      if (approved) toast.success(`تمت الموافقة على ${requestsCount(approved)}`);
      if (skipped) toast(skipped === 1 ? "طلب واحد راجعه عضو آخر من الفريق قبلك" : `${skipped} من الطلبات راجعها عضو آخر من الفريق قبلك`);
      setPicked((p) => p.filter((id) => !ids.includes(id)));
      refresh();
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّرت الموافقة على الطلب")),
  });

  function open(next: RequestStatus) {
    setTab(next);
    setPage(0);
    setPicked([]);
  }
  const allPicked = rows.length > 0 && rows.every((r) => picked.includes(r.id));

  return (
    <div className="flex flex-col gap-24">
      <PageHeader title="طلبات التسجيل" />
      <SignupRules />

      <section className="flex flex-col gap-16">
        <div className="flex flex-wrap items-end justify-between gap-12">
          <Tabs tabs={TABS} active={tab} onChange={(id) => open(id as RequestStatus)} />
          <SearchInput
            label="بحث في الطلبات"
            value={q}
            onChange={(v) => {
              setQ(v);
              setPage(0);
            }}
            placeholder="اسم، بريد، أو رقم"
            className="w-full sm:w-[18rem]"
          />
        </div>

        <TabPanel tabs={TABS} active={tab}>
          {listQ.isLoading ? (
            <Loader />
          ) : listQ.isError ? (
            <ErrorState message="تعذّر تحميل الطلبات" error={listQ.error} onRetry={() => listQ.refetch()} />
          ) : rows.length === 0 ? (
            <Card>
              {term ? (
                <EmptyState icon={Search} title="لا توجد نتائج مطابقة للبحث" />
              ) : (
                <EmptyState icon={UserPlus} title={EMPTY[tab]} />
              )}
            </Card>
          ) : (
            <>
              <TableBar
                label="عدد الطلبات"
                total={listQ.data?.total_elements ?? 0}
                size={size}
                onSize={(s) => {
                  setSize(s);
                  setPage(0);
                }}
              />
              {tab === "pending" && canDecide && rows.length > 1 && (
                <div className="mb-12 flex min-h-[44px] flex-wrap items-center justify-between gap-12">
                  <Checkbox checked={allPicked} onChange={(on) => setPicked(on ? rows.map((r) => r.id) : [])}>
                    تحديد كل الطلبات في هذه الصفحة
                  </Checkbox>
                  {picked.length > 0 && (
                    <Button loading={approve.isPending} onClick={() => approve.mutate(picked)}>
                      <Check className="size-[16px]" />
                      الموافقة على {requestsCount(picked.length)}
                    </Button>
                  )}
                </div>
              )}
              <ul className="flex flex-col gap-12">
                {rows.map((r) => (
                  <RequestCard
                    key={r.id}
                    request={r}
                    tab={tab}
                    canDecide={canDecide}
                    picked={picked.includes(r.id)}
                    selectable={rows.length > 1}
                    busy={approve.isPending}
                    onPick={(on) => setPicked((p) => (on ? [...p, r.id] : p.filter((id) => id !== r.id)))}
                    onApprove={() => approve.mutate([r.id])}
                    onReject={() => setRejecting(r)}
                  />
                ))}
              </ul>
              <Pagination page={listQ.data?.number ?? 0} totalPages={listQ.data?.total_pages ?? 0} onPage={setPage} />
            </>
          )}
        </TabPanel>
      </section>

      {rejecting && (
        <RejectModal
          request={rejecting}
          onClose={() => setRejecting(null)}
          onDone={() => {
            setRejecting(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}

function RequestCard({
  request: r,
  tab,
  canDecide,
  picked,
  selectable,
  busy,
  onPick,
  onApprove,
  onReject,
}: {
  request: SignupRequestRow;
  tab: RequestStatus;
  canDecide: boolean;
  picked: boolean;
  selectable: boolean;
  busy: boolean;
  onPick: (on: boolean) => void;
  onApprove: () => void;
  onReject: () => void;
}) {
  const details: { label: string; value: string; ltr?: boolean }[] = [
    { label: "البريد", value: r.email, ltr: true },
    { label: "النوع", value: r.gender === "female" ? "طالبة" : "طالب" },
    ...r.answers.map((a) => ({ ...a, ltr: /^[\d+-]+$/.test(a.value) })),
  ];
  return (
    <li
      className={`rounded-cards border bg-pure-white p-16 shadow-card transition-colors sm:p-20 ${
        picked ? "border-aubergine" : "border-fog"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-12">
        <div className="flex min-w-0 items-start gap-4">
          {tab === "pending" && canDecide && selectable && (
            <Checkbox checked={picked} onChange={onPick} className="-ms-8 !py-4">
              <span className="sr-only">تحديد طلب {r.name}</span>
            </Checkbox>
          )}
          <div className="flex min-w-0 flex-col gap-4">
            <h2 className="text-body font-bold text-strong">{r.name}</h2>
            <p className="flex flex-wrap items-center gap-x-12 gap-y-4 text-body-sm text-charcoal">
              <span>{r.grade_label ?? "بدون صف"}</span>
              <span dir="ltr" className="font-numeric">
                {r.phone}
              </span>
              {r.phone_verified && <Badge tone="success">رقم مؤكّد</Badge>}
            </p>
          </div>
        </div>
        <time dateTime={r.created_at} className="font-numeric text-caption text-mid-gray">
          {formatStamp(r.created_at)}
        </time>
      </div>

      <dl className="mt-16 grid grid-cols-1 gap-x-24 gap-y-10 border-t border-fog pt-16 sm:grid-cols-2 xl:grid-cols-3">
        {details.map((d, i) => (
          <div key={i} className="flex min-w-0 flex-col gap-[2px]">
            <dt className="text-caption text-mid-gray">{d.label}</dt>
            <dd className="break-words text-body-sm font-semibold text-strong">
              {d.ltr ? (
                <bdi dir="ltr" className="font-numeric">
                  {d.value}
                </bdi>
              ) : (
                d.value
              )}
            </dd>
          </div>
        ))}
      </dl>

      {tab === "pending" && r.reason && (
        <p className="mt-16 break-words rounded-buttons bg-gold-soft px-12 py-10 text-body-sm text-strong">
          <b className="text-gold-fg">أعاد الطالب إرساله بعد التعديل.</b> كان المطلوب: {r.reason}
        </p>
      )}

      {tab !== "pending" && r.decided_at && (
        <div className="mt-16 flex flex-wrap items-center gap-x-12 gap-y-6 text-caption text-mid-gray">
          <span>
            {tab === "approved" ? "وافق" : "أعاده"} {r.decided_by ?? "أحد أعضاء الفريق"} ·{" "}
            <span className="font-numeric">{formatStamp(r.decided_at)}</span>
          </span>
          <MessageState request={r} about={tab === "approved" ? "الموافقة" : "التعديل"} />
          {r.reason && <span className="basis-full text-body-sm text-charcoal">المطلوب تعديله: {r.reason}</span>}
        </div>
      )}

      {canDecide && tab !== "approved" && (
        <div className="mt-16 flex flex-wrap gap-8">
          <Button disabled={busy} onClick={onApprove} className="flex-1 sm:flex-none">
            <Check className="size-[16px]" />
            موافقة
          </Button>
          {tab === "pending" && (
            <Button variant="outline" disabled={busy} onClick={onReject} className="flex-1 sm:flex-none">
              <Pencil className="size-[16px]" />
              طلب تعديل
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

/** Whether the student was told on WhatsApp. */
function MessageState({ request: r, about }: { request: SignupRequestRow; about: string }) {
  if (r.message_status === "sent") return <Badge tone="success">تم إرسال رسالة {about}</Badge>;
  if (r.message_status === "queued") {
    return (
      <Badge tone="warning">
        {r.message_error === "not_connected" ? "الرسالة تنتظر اتصال الواتساب" : "الرسالة في انتظار الإرسال"}
      </Badge>
    );
  }
  if (r.message_status === "failed") {
    return (
      <Badge tone="danger">
        {r.message_error === "not_on_whatsapp" ? "لم تصل الرسالة: الرقم ليس عليه واتساب" : `تعذّر إرسال رسالة ${about}`}
      </Badge>
    );
  }
  return null;
}

function RejectModal({
  request,
  onClose,
  onDone,
}: {
  request: SignupRequestRow;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState("");
  const reject = useMutation({
    mutationFn: () => rejectRequest(request.id, reason.trim()),
    onSuccess: () => {
      toast.success("تمت إعادة الطلب إلى الطالب");
      onDone();
    },
    onError: (e) => {
      toast.error(errorMessage(e, "تعذّرت إعادة الطلب"));
      if (e instanceof ApiError && e.status === 409) onDone(); // decided meanwhile
    },
  });
  return (
    <Modal
      open
      onClose={onClose}
      title={`طلب تعديل من ${request.name}`}
      footer={
        <>
          <Button loading={reject.isPending} disabled={!reason.trim()} onClick={() => reject.mutate()}>
            إعادة الطلب إلى الطالب
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={reject.isPending}>
            إلغاء
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-8">
        <label htmlFor="reject-reason" className="text-caption font-semibold text-charcoal">
          ما الذي يجب أن يعدّله الطالب؟
        </label>
        <textarea
          id="reject-reason"
          rows={3}
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="مثال: اكتب اسمك الرباعي كما في شهادة الميلاد"
          className="field-box resize-y"
        />
        <p className="text-caption text-mid-gray">
          تُرسل هذه الرسالة إلى الطالب على واتساب إذا كان رقم المنصة مربوطًا، ويراها أيضًا عند تسجيل الدخول. يعدّل بياناته ويرسل الطلب من
          جديد، فيعود إلى قائمة الانتظار.
        </p>
      </div>
    </Modal>
  );
}
