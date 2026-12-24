import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { EmptyState, Loader, ErrorState } from "@/components/ui";
import { BookOpen, GraduationCap, Pencil, Ticket } from "@/components/icons";
import { useAuth } from "@/auth/AuthContext";
import { getProfile } from "./api";
import { myCourses, myLectures, type CatalogCourse } from "./catalog";
import { CourseCard } from "./CourseCard";
import { CourseContentModal } from "./CourseContentModal";
import { CourseTypeTabs } from "./CourseTypeTabs";

/** "الكورسات": only the student's own grade. The grade is changed from the
 *  profile page, never picked here. */
export function StudentHome() {
  const { user } = useAuth();
  const [previewing, setPreviewing] = useState<CatalogCourse | null>(null);
  const profileQ = useQuery({ queryKey: ["profile"], queryFn: getProfile });
  const coursesQ = useQuery({ queryKey: ["catalog", "my-courses"], queryFn: myCourses });
  const courses = coursesQ.data ?? [];
  const gradeLabel = profileQ.data?.grade_label ?? null;
  const noGrade = profileQ.isSuccess && !profileQ.data.grade_id;

  const lecturesQ = useQuery({ queryKey: ["catalog", "my-lectures"], queryFn: myLectures });
  const ownedIn = new Map<string, number>();
  for (const l of lecturesQ.data ?? []) if (l.course_id) ownedIn.set(l.course_id, (ownedIn.get(l.course_id) ?? 0) + 1);
  // What the student already opened comes first; the rest keep their order.
  const started = (c: CatalogCourse) => (ownedIn.has(c.id) ? 0 : 1);
  const sorted = [...courses].sort((a, b) => started(a) - started(b));

  const center = sorted.filter((c) => c.type === "center");
  const online = sorted.filter((c) => c.type !== "center");
  const bothTypes = center.length > 0 && online.length > 0;

  const grid = (shown: CatalogCourse[]) => {
    const wide = shown.length <= 2;
    return (
      <ul
        className={`grid grid-cols-1 gap-12 sm:gap-16 ${
          shown.length === 1
            ? "mx-auto w-full max-w-[60rem]"
            : wide
              ? "lg:grid-cols-2"
              : "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        }`}
      >
        {shown.map((c) => (
          <li key={c.id}>
            <CourseCard
              course={c}
              onShowContent={() => setPreviewing(c)}
              owned={ownedIn.get(c.id)}
              wide={wide}
              showType={!bothTypes}
            />
          </li>
        ))}
      </ul>
    );
  };

  return (
    <div className="flex flex-col gap-20 sm:gap-24">
      <header className="flex items-end justify-between gap-16">
        <div className="min-w-0">
          {user && <p className="text-body-sm text-charcoal sm:text-body">{`مرحبًا ${user.first_name}`}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-x-16 gap-y-8">
            <h1 className="text-subheading font-bold text-strong">{gradeLabel ? `كورسات ${gradeLabel}` : "الكورسات"}</h1>
            {gradeLabel && (
              // Beside the grade it changes, so a student on the wrong one spots it.
              <Link
                to="/user/profile"
                className="inline-flex min-h-[32px] items-center gap-6 whitespace-nowrap rounded-pills border border-accent-line bg-purple-haze px-12 text-caption font-bold text-brand transition hover:shadow-subtle-2"
              >
                <Pencil className="size-[12px] shrink-0" aria-hidden />
                تغيير الصف
              </Link>
            )}
          </div>
        </div>
        {/* On phones the bottom bar already has it. */}
        <Link
          to="/user/redeem"
          className="hidden shrink-0 items-center gap-8 rounded-buttons bg-white px-16 py-10 text-body-sm font-bold text-[#1d1c1d] shadow-subtle-2 ring-1 ring-black/5 transition hover:bg-[#ead5f8] md:inline-flex"
        >
          <Ticket className="size-[16px]" />
          تفعيل كود
        </Link>
      </header>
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
      ) : bothTypes ? (
        <CourseTypeTabs counts={{ center: center.length, online: online.length }}>
          {(type) => grid(type === "center" ? center : online)}
        </CourseTypeTabs>
      ) : (
        // One type only: no tabs, an empty one would just be in the way.
        grid(sorted)
      )}

      <CourseContentModal course={previewing} onClose={() => setPreviewing(null)} />
    </div>
  );
}
