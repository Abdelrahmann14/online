import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { EmptyState, Loader, ErrorState, PageHeader } from "@/components/ui";
import { BookOpen, GraduationCap, Pencil, Ticket } from "@/components/icons";
import { useAuth } from "@/auth/AuthContext";
import { getProfile } from "./api";
import { myCourses } from "./catalog";
import { CourseCard } from "./CourseCard";
import { CourseTypeTabs } from "./CourseTypeTabs";

/** "الكورسات": only the student's own grade. The grade is changed from the
 *  profile page, never picked here. */
export function StudentHome() {
  const { user } = useAuth();
  const profileQ = useQuery({ queryKey: ["profile"], queryFn: getProfile });
  const coursesQ = useQuery({ queryKey: ["catalog", "my-courses"], queryFn: myCourses });
  const courses = coursesQ.data ?? [];
  const gradeLabel = profileQ.data?.grade_label ?? null;
  const noGrade = profileQ.isSuccess && !profileQ.data.grade_id;

  const center = courses.filter((c) => c.type === "center");
  const online = courses.filter((c) => c.type !== "center");

  return (
    <div className="flex flex-col gap-24">
      <PageHeader
        title={gradeLabel ? `كورسات ${gradeLabel}` : "الكورسات"}
        actions={
          <Link
            to="/user/redeem"
            className="inline-flex items-center gap-8 rounded-buttons bg-white px-16 py-10 text-body-sm font-bold text-[#1d1c1d] shadow-subtle-2 ring-1 ring-black/5 transition hover:bg-[#ead5f8]"
          >
            <Ticket className="size-[16px]" />
            تفعيل كود
          </Link>
        }
      />
      <div className="flex flex-col items-center gap-10 text-center">
        {user && <p className="text-body text-charcoal">{`مرحبًا ${user.first_name}`}</p>}
        {gradeLabel && (
          // A chip, not a plain link, so a student on the wrong grade spots it.
          <Link
            to="/user/profile"
            className="inline-flex items-center gap-6 whitespace-nowrap rounded-pills border border-accent-line bg-purple-haze px-12 py-4 text-caption font-bold text-brand transition hover:shadow-subtle-2"
          >
            <GraduationCap className="size-[14px] shrink-0" aria-hidden />
            هذا ليس صفّك؟ غيّره
            <Pencil className="size-[12px] shrink-0 opacity-70" aria-hidden />
          </Link>
        )}
      </div>
      {noGrade ? (
        <EmptyState
          icon={GraduationCap}
          title="اختر صفّك الدراسي أولاً"
          hint="تظهر الكورسات حسب صفّك. حدّد صفّك من الملف الشخصي."
          action={
            <Link to="/user/profile" className="text-body-sm font-bold text-brand hover:underline">
              افتح الملف الشخصي
            </Link>
          }
        />
      ) : coursesQ.isLoading ? (
        <Loader />
      ) : coursesQ.isError ? (
        <ErrorState message="تعذّر تحميل الكورسات" error={coursesQ.error} onRetry={() => coursesQ.refetch()} />
      ) : courses.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="لا توجد كورسات لصفّك بعد"
          hint="ستظهر الكورسات هنا بمجرد نشرها."
        />
      ) : (
        <CourseTypeTabs
          counts={{ center: center.length, online: online.length }}
        >
          {(type) => {
            const shown = type === "center" ? center : online;
            return shown.length === 0 ? (
              <EmptyState
                icon={BookOpen}
                title={type === "center" ? "لا توجد كورسات سنتر لصفّك بعد" : "لا توجد كورسات أونلاين لصفّك بعد"}
                hint="ستظهر الكورسات هنا بمجرد نشرها."
              />
            ) : (
              <ul className="grid grid-cols-1 gap-16 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {shown.map((c) => (
                  <li key={c.id}>
                    <CourseCard course={c} />
                  </li>
                ))}
              </ul>
            );
          }}
        </CourseTypeTabs>
      )}
    </div>
  );
}
