import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { EmptyState, ErrorState, Loader, PageHeader } from "@/components/ui";
import { GraduationCap, Tag, Ticket } from "@/components/icons";
import { getProfile } from "./api";
import { myOffers } from "./catalog";
import { OfferCard } from "./OfferCard";

/** «العروض»: the active offers of the student's own grade. */
export function StudentOffersPage() {
  const profileQ = useQuery({ queryKey: ["profile"], queryFn: getProfile });
  const noGrade = profileQ.isSuccess && !profileQ.data.grade_id;
  const offersQ = useQuery({ queryKey: ["catalog", "offers"], queryFn: myOffers, enabled: profileQ.isSuccess && !noGrade });
  const offers = offersQ.data ?? [];

  return (
    <div className="flex flex-col gap-24">
      <PageHeader
        title="العروض"
        actions={
          <Link
            to="/user/redeem"
            className="inline-flex items-center gap-8 rounded-buttons border border-accent-line bg-pure-white px-16 py-10 text-body-sm font-semibold text-brand shadow-subtle-2 transition hover:bg-purple-haze"
          >
            <Ticket className="size-[16px]" />
            تفعيل كود
          </Link>
        }
      />
      {noGrade ? (
        <EmptyState
          icon={GraduationCap}
          title="اختر صفّك الدراسي أولاً"
          hint="تظهر العروض حسب صفّك. حدّد صفّك من الملف الشخصي."
          action={
            <Link to="/user/profile" className="text-body-sm font-semibold text-brand hover:underline">
              افتح الملف الشخصي
            </Link>
          }
        />
      ) : profileQ.isLoading || offersQ.isLoading ? (
        <Loader />
      ) : profileQ.isError || offersQ.isError ? (
        <ErrorState
          message="تعذّر تحميل العروض"
          error={offersQ.error ?? profileQ.error}
          onRetry={() => {
            profileQ.refetch();
            offersQ.refetch();
          }}
        />
      ) : offers.length === 0 ? (
        <EmptyState icon={Tag} title="لا توجد عروض لصفّك حاليًا" hint="ستظهر العروض الجديدة لصفّك هنا بمجرد نشرها." />
      ) : (
        // Big cards, centred: one per row on phones, two side by side when there is room.
        <ul className="flex flex-wrap justify-center gap-24">
          {offers.map((o) => (
            <li key={o.id} className="w-full sm:w-[30rem]">
              <OfferCard offer={o} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
