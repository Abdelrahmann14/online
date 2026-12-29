import { Component, lazy, Suspense, type ComponentType, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import { Protected, RequireAdmin } from "@/auth/guards";
import { RequirePermission } from "@/auth/RequirePermission";
import { DeviceSync } from "@/components/DeviceSetup";
import { ErrorState, Loader } from "@/components/ui";
import { TOP_STUDENTS } from "@/config/features";
import { PublicLayout } from "@/pages/PublicLayout";
import { LoginPage } from "@/modules/auth/LoginPage";
import { HomePage } from "@/modules/public/HomePage";

/** The site is published again while this tab is open: the files its other pages
 *  live in are gone from the server, and loading the site again brings the new
 *  ones. Once a minute at most, so a file that is really missing cannot loop. */
function reloadForNewVersion(): boolean {
  if (!navigator.onLine) return false;
  const KEY = "online.reloadedAt";
  try {
    if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < 60_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

/** Fetches a page's code; the loader stays up while the site reloads. */
const fetchPage = <T,>(load: () => Promise<T>): Promise<T> =>
  load().catch((e: unknown) => {
    if (reloadForNewVersion()) return new Promise<never>(() => {});
    throw e;
  });

/* Only the landing page and sign-in ship up front; every other page is its
   own chunk, fetched the first time it is opened. */
const page = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) =>
  lazy(() => fetchPage(load).then((m) => ({ default: m[name] })));
const AdminLayout = page(() => import("@/pages/AdminLayout"), "AdminLayout");
const StudentLayout = page(() => import("@/pages/StudentLayout"), "StudentLayout");
const SignupPage = page(() => import("@/modules/auth/SignupPage"), "SignupPage");
const DashboardPage = page(() => import("@/modules/admin/DashboardPage"), "DashboardPage");
const MembersPage = page(() => import("@/modules/admin/MembersPage"), "MembersPage");
const RolesPage = page(() => import("@/modules/admin/RolesPage"), "RolesPage");
const CoursesPage = page(() => import("@/modules/admin/CoursesPage"), "CoursesPage");
const CourseLecturesPage = page(() => import("@/modules/admin/CourseLecturesPage"), "CourseLecturesPage");
const LectureContentPage = page(() => import("@/modules/admin/LectureContentPage"), "LectureContentPage");
const QuestionsBuilderPage = page(() => import("@/modules/admin/QuestionsBuilderPage"), "QuestionsBuilderPage");
const OffersPage = page(() => import("@/modules/admin/OffersPage"), "OffersPage");
const VouchersPage = page(() => import("@/modules/admin/VouchersPage"), "VouchersPage");
const SignupFormPage = page(() => import("@/modules/admin/SignupFormPage"), "SignupFormPage");
const RequestsPage = page(() => import("@/modules/admin/RequestsPage"), "RequestsPage");
const WhatsAppPage = page(() => import("@/modules/admin/WhatsAppPage"), "WhatsAppPage");
const TopStudentsPage = TOP_STUDENTS ? page(() => import("@/modules/admin/TopStudentsPage"), "TopStudentsPage") : null;
const SchedulePage = page(() => import("@/modules/admin/SchedulePage"), "SchedulePage");
const CentersPage = page(() => import("@/modules/admin/CentersPage"), "CentersPage");
const TeamPage = page(() => import("@/modules/admin/TeamPage"), "TeamPage");
const GradesPage = page(() => import("@/modules/admin/GradesPage"), "GradesPage");
const CommentsPage = page(() => import("@/modules/admin/CommentsPage"), "CommentsPage");
const StudentHome = page(() => import("@/modules/student/StudentHome"), "StudentHome");
const ProfilePage = page(() => import("@/modules/student/ProfilePage"), "ProfilePage");
const StudentCourseDetailPage = page(() => import("@/modules/student/StudentCourseDetailPage"), "StudentCourseDetailPage");
const StudentLecturePage = page(() => import("@/modules/student/StudentLecturePage"), "StudentLecturePage");
const StatsPage = page(() => import("@/modules/student/StatsPage"), "StatsPage");
const ExamTakePage = page(() => import("@/modules/student/ExamTakePage"), "ExamTakePage");
const QuizResultsPage = page(() => import("@/modules/student/QuizResultsPage"), "QuizResultsPage");
const ExamReviewPage = page(() => import("@/modules/student/ExamReview"), "ExamReviewPage");
const RedeemPage = page(() => import("@/modules/student/RedeemPage"), "RedeemPage");
const StudentOffersPage = page(() => import("@/modules/student/StudentOffersPage"), "StudentOffersPage");
const MyLecturesPage = page(() => import("@/modules/student/MyLecturesPage"), "MyLecturesPage");

/** Signing in lands on the student home (/user), for staff too: the header
 *  there links on to the admin panel. The one exception is a course picked on
 *  the landing page (`open`), which opens right after. */
function LoginRoute() {
  const { user, loading } = useAuth();
  const open = (useLocation().state as { open?: string } | null)?.open;
  if (user) return <Navigate to={open ?? "/user"} replace />;
  // A saved session still being checked: no form that disappears a moment later.
  if (loading) return <Loader />;
  return <LoginPage />;
}

/** An admin page behind the permission its sidebar link needs (AdminLayout GROUPS). */
const gate = (perm: string | string[], el: ReactNode) => <RequirePermission perm={perm}>{el}</RequirePermission>;
const GRADES_PERMS = ["create:grades", "update:grades", "delete:grades"];
const TEAM_PERMS = ["create:team", "update:team", "delete:team"];

/** /admin itself: the first back-office page this staff member may open. */
const AdminIndex = lazy(() =>
  fetchPage(() => import("@/pages/AdminLayout")).then((m) => ({
    default: function AdminIndex() {
      return <Navigate to={m.useAdminHome()} replace />;
    },
  })),
);

/** A page that fails while drawing (or whose code never arrived) would take the
 *  whole app down to a blank screen; this says so instead. Going to another
 *  address, with the back button for one, tries that page as usual. */
class PageErrors extends Component<{ at: string; children: ReactNode }, { failedAt: string | null }> {
  state = { failedAt: null as string | null };

  static getDerivedStateFromError() {
    return { failedAt: "" };
  }

  componentDidCatch() {
    this.setState({ failedAt: this.props.at });
  }

  componentDidUpdate() {
    if (this.state.failedAt && this.state.failedAt !== this.props.at) this.setState({ failedAt: null });
  }

  render() {
    if (this.state.failedAt === null) return this.props.children;
    return (
      <div className="grid min-h-screen place-items-center bg-canvas px-16">
        <div className="w-full max-w-md animate-fade-in-up">
          <ErrorState
            message="تعذّر فتح هذه الصفحة"
            error={{ detail: "أعد المحاولة، وإذا تكرر ذلك فتأكد من الإنترنت" }}
            onRetry={() => window.location.reload()}
          />
        </div>
      </div>
    );
  }
}

export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <DeviceSync />
      <Pages />
    </BrowserRouter>
  );
}

function Pages() {
  const { pathname } = useLocation();
  return (
    <PageErrors at={pathname}>
      <Suspense fallback={<Loader />}>
      <Routes>
        <Route path="/login" element={<LoginRoute />} />
        {/* Signed-in visitors are redirected inside the page (it must not race its own post-signup navigation). */}
        <Route path="/signup" element={<SignupPage />} />

        {/* Public / marketing */}
        <Route element={<PublicLayout />}>
          <Route index element={<HomePage />} />
        </Route>

        {/* Exam: full screen, no student chrome (nothing that leaves the page). */}
        <Route
          path="/user/exams/:itemId"
          element={
            <Protected>
              <ExamTakePage />
            </Protected>
          }
        />

        {/* Student area */}
        <Route
          path="/user"
          element={
            <Protected>
              <StudentLayout />
            </Protected>
          }
        >
          <Route index element={<StudentHome />} />
          <Route path="profile" element={<ProfilePage />} />
          {/* Old grade-picker links: courses now follow the student's own grade. */}
          <Route path="grades/:gradeId/courses" element={<Navigate to="/user" replace />} />
          <Route path="courses/:id" element={<StudentCourseDetailPage />} />
          <Route path="lectures/:id" element={<StudentLecturePage />} />
          <Route path="my-lectures" element={<MyLecturesPage />} />
          <Route path="redeem" element={<RedeemPage />} />
          <Route path="offers" element={<StudentOffersPage />} />
          <Route path="redeem/:lectureId" element={<RedeemPage />} />
          <Route path="quizzesResults" element={<QuizResultsPage />} />
          <Route path="attempts/:attemptId/review" element={<ExamReviewPage />} />
          <Route path="stats" element={<StatsPage />} />
        </Route>

        {/* Admin back-office */}
        <Route
          path="/admin"
          element={
            <RequireAdmin>
              <AdminLayout />
            </RequireAdmin>
          }
        >
          <Route index element={<AdminIndex />} />
          <Route path="dashboard" element={gate("read:dashboard", <DashboardPage />)} />
          <Route path="members" element={gate("read:users", <MembersPage />)} />
          <Route path="requests" element={gate("read:signup:requests", <RequestsPage />)} />
          <Route path="whatsapp" element={gate("update:whatsapp", <WhatsAppPage />)} />
          <Route path="signup-form" element={gate("read:signup:fields", <SignupFormPage />)} />
          <Route path="grades" element={gate(GRADES_PERMS, <GradesPage />)} />
          {TopStudentsPage && <Route path="top-students" element={gate("update:top:students", <TopStudentsPage />)} />}
          <Route path="schedule" element={gate("update:schedule", <SchedulePage />)} />
          <Route path="centers" element={gate("update:centers", <CentersPage />)} />
          <Route path="team" element={gate(TEAM_PERMS, <TeamPage />)} />
          <Route path="courses" element={gate("read:courses", <CoursesPage />)} />
          <Route path="courses/:courseId/lectures" element={gate("read:courses", <CourseLecturesPage />)} />
          <Route path="courses/:courseId/lectures/:lectureId" element={gate("read:courses", <LectureContentPage />)} />
          <Route
            path="courses/:courseId/lectures/:lectureId/items/:itemId/questions"
            element={gate("read:exams", <QuestionsBuilderPage />)}
          />
          <Route path="offers" element={gate("read:offers", <OffersPage />)} />
          <Route path="vouchers" element={gate("read:vouchers", <VouchersPage />)} />
          <Route path="comments" element={gate("read:comments", <CommentsPage />)} />
          <Route path="roles" element={gate(["read:roles", "read:permissions"], <RolesPage />)} />
          {/* Account assignment is now a tab of the roles page. */}
          <Route path="permissions" element={<Navigate to="/admin/roles?tab=perms" replace />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
    </PageErrors>
  );
}
