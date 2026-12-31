import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { useAuth } from "@/auth/AuthContext";
import { Button, EmptyState, ErrorState, Field, Loader, Modal, Pagination, Table, TableBar } from "@/components/ui";
import { AlertCircle, Copy, FileSpreadsheet, Ticket } from "@/components/icons";
import { errorMessage } from "@/lib/api";
import { formatDateTime, formatLectures, formatNumber } from "@/lib/format";
import { useClientPaging } from "@/lib/hooks";
import { downloadXlsx } from "@/lib/xlsx";
import { generateVouchers } from "./api";
import type { GenerateResult, OfferSummary, VoucherAudit } from "./types";
import { AUDIT_COLUMNS, amountError, copyCodes, downloadAudit, fetchAllCodes, stamp } from "./VouchersPage";

/** Every code of one offer (all pages, no cap). */
const allOfferCodes = (offerId: string): Promise<VoucherAudit[]> => fetchAllCodes({ offer_id: offerId });

/**
 * Codes that belong to ONE offer: each opens exactly that offer's lectures
 * (for students of its grade) and nothing else. Generated and tracked here,
 * next to the offer itself.
 */
export function OfferCodesModal({ offer, onClose }: { offer: OfferSummary; onClose: () => void }) {
  const qc = useQueryClient();
  const { hasPermission } = useAuth();
  const canCreate = hasPermission("create:vouchers");
  const [amount, setAmount] = useState("10");
  const [result, setResult] = useState<GenerateResult | null>(null);

  const codesQ = useQuery({ queryKey: ["offer-codes", offer.id], queryFn: () => allOfferCodes(offer.id) });
  const codes = codesQ.data ?? [];
  const unused = codes.filter((c) => c.status === "unused");
  const used = codes.filter((c) => c.status === "used").length;

  const paging = useClientPaging(codes, 25);

  const n = Number(amount);
  const amountInvalid = amountError(amount);
  const empty = offer.lecture_count === 0;

  const gen = useMutation({
    mutationFn: () => generateVouchers({ target_type: "offer", offer_id: offer.id, amount: n }),
    onSuccess: (r) => {
      setResult(r);
      toast.success(`تم توليد ${formatNumber(r.amount)} كود للعرض`);
      qc.invalidateQueries({ queryKey: ["offer-codes", offer.id] });
      qc.invalidateQueries({ queryKey: ["offers"] });
      qc.invalidateQueries({ queryKey: ["batches"] });
      qc.invalidateQueries({ queryKey: ["voucher-audit"] });
      qc.invalidateQueries({ queryKey: ["voucher-creators"] });
    },
    onError: (e) => toast.error(errorMessage(e, "تعذّر توليد الأكواد")),
  });

  const fileBase = `أكواد عرض ${offer.name.trim()}`;

  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={`أكواد عرض «${offer.name.trim()}»`}
      footer={
        <>
          {codes.length > 0 && (
            <Button variant="outline" onClick={() => downloadAudit(codes, `${fileBase} ${stamp()}`)}>
              <FileSpreadsheet className="size-[16px]" />
              تنزيل Excel
            </Button>
          )}
          {unused.length > 0 && (
            <Button variant="outline" onClick={() => copyCodes(unused.map((c) => c.code))}>
              <Copy className="size-[16px]" />
              نسخ المتاح ({formatNumber(unused.length)})
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            إغلاق
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-20">
        <p className="rounded-buttons bg-canvas px-12 py-10 text-body-sm text-charcoal">
          كل كود يفتح محاضرات هذا العرض فقط (<span className="font-semibold text-strong">{formatLectures(offer.lecture_count)}</span>)
          {offer.grade_label ? <>، لطلاب {offer.grade_label}</> : null}، ولا يمكن استخدامه في محاضرة أو عرض آخر.
        </p>

        {offer.status !== "active" && (
          <p className="flex items-start gap-8 rounded-buttons bg-danger-soft px-12 py-10 text-body-sm text-danger-fg">
            <AlertCircle className="mt-[2px] size-[16px] shrink-0" aria-hidden />
            العرض موقوف: لن تعمل أكواده مع الطلاب حتى تفعّله.
          </p>
        )}

        {canCreate && (
          <div className="flex flex-col gap-12">
            <div className="flex flex-wrap items-end gap-12">
              <div className="w-[10rem]">
                <Field
                  label="عدد الأكواد"
                  name="offer-code-amount"
                  inputMode="numeric"
                  dir="ltr"
                  value={amount}
                  error={amountInvalid}
                  onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, "").slice(0, 4))}
                />
              </div>
              <Button loading={gen.isPending} disabled={empty || !!amountInvalid || !n} onClick={() => gen.mutate()}>
                <Ticket className="size-[16px]" />
                ولّد أكواد للعرض
              </Button>
            </div>
            {empty && <p className="text-caption text-danger-fg">لا يحتوي هذا العرض على محاضرات. أضف محاضرات من «تعديل» أولاً.</p>}

            {result && (
              <div className="flex flex-col gap-12 rounded-cards border border-accent-line bg-purple-haze p-16">
                <div className="flex flex-wrap items-center justify-between gap-8">
                  <span className="text-body-sm font-semibold text-strong">
                    تم توليد <bdi className="font-numeric">{formatNumber(result.amount)}</bdi> كود جديد
                  </span>
                  <div className="flex flex-wrap gap-8">
                    <Button
                      variant="ghost"
                      className="px-12 py-6"
                      onClick={() =>
                        downloadXlsx(
                          {
                            name: "الأكواد",
                            headers: ["الكود", "العرض", "الصف", "تاريخ التوليد"],
                            widths: [16, 28, 22, 20],
                            rows: result.codes.map((c) => [c, offer.name, offer.grade_label, formatDateTime(new Date(gen.submittedAt))]),
                          },
                          `${fileBase} جديدة ${stamp()}`,
                        )
                      }
                    >
                      <FileSpreadsheet className="size-[16px]" />
                      تنزيل Excel
                    </Button>
                    <Button variant="ghost" className="px-12 py-6" onClick={() => copyCodes(result.codes)}>
                      <Copy className="size-[16px]" />
                      نسخ الكل
                    </Button>
                  </div>
                </div>
                <div className="no-scrollbar grid max-h-[12rem] grid-cols-2 gap-6 overflow-y-auto sm:grid-cols-4">
                  {result.codes.map((c) => (
                    <bdi key={c} dir="ltr" className="rounded-tags bg-pure-white px-8 py-4 text-center font-numeric text-caption font-semibold tracking-[0.08em] text-strong">
                      {c}
                    </bdi>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-col gap-12">
          <div className="flex flex-wrap items-baseline justify-between gap-8">
            <h3 className="text-body font-bold text-strong">كل أكواد العرض</h3>
            {codes.length > 0 && (
              <span className="text-caption text-mid-gray">
                <bdi className="font-numeric font-semibold text-strong">{formatNumber(codes.length)}</bdi> كود ·{" "}
                <bdi className="font-numeric font-semibold text-strong">{formatNumber(unused.length)}</bdi> متاح ·{" "}
                <bdi className="font-numeric font-semibold text-strong">{formatNumber(used)}</bdi> مستخدم
              </span>
            )}
          </div>
          {codesQ.isLoading ? (
            <Loader />
          ) : codesQ.isError ? (
            <ErrorState message="تعذّر تحميل أكواد العرض" error={codesQ.error} onRetry={() => codesQ.refetch()} />
          ) : codes.length === 0 ? (
            <EmptyState compact icon={Ticket} title="لا توجد أكواد لهذا العرض بعد" />
          ) : (
            <div>
              <TableBar size={paging.size} onSize={paging.setSize} />
              <Table columns={AUDIT_COLUMNS.filter((c) => c.header !== "الهدف")} rows={paging.pageRows} keyOf={(v) => v.id} />
              <Pagination page={paging.page} totalPages={paging.totalPages} onPage={paging.setPage} />
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
