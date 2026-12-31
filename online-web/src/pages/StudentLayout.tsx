import { useEffect, useRef, useState, Suspense } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthContext";
import {
  BarChart3,
  BookOpen,
  ChevronDown,
  ClipboardCheck,
  Layers,
  LayoutDashboard,
  LogOut,
  Tag,
  Ticket,
  User,
} from "@/components/icons";
import { Avatar, useAvatarUrl } from "@/components/Avatar";
import { BrandMark } from "@/components/Brand";
import { InstallAppButton } from "@/components/DeviceSetup";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useLogoutConfirm } from "@/components/LogoutConfirm";
import { Loader } from "@/components/ui";
import { BirthdayGift } from "@/modules/student/BirthdayGift";
import { RepliesBell } from "@/modules/student/RepliesBell";
import { ACTIVE_ATTEMPT_KEY, getActiveAttempt } from "@/modules/student/examApi";

const NAV = [
  { to: "/user", label: "الكورسات", short: "الكورسات", icon: BookOpen, match: ["/user", "/user/grades", "/user/courses", "/user/lectures"] },
  { to: "/user/offers", label: "العروض", short: "العروض", icon: Tag },
  { to: "/user/my-lectures", label: "محاضراتي", short: "محاضراتي", icon: Layers, match: ["/user/my-lectures"] },
  { to: "/user/redeem", label: "تفعيل كود", short: "كود", icon: Ticket },
  { to: "/user/quizzesResults", label: "النتائج", short: "النتائج", icon: ClipboardCheck, match: ["/user/quizzesResults", "/user/attempts"] },
  { to: "/user/stats", label: "الإحصائيات", short: "الإحصائيات", icon: BarChart3 },
] as const;

type NavItem = { to: string; match?: readonly string[] };

/** "الكورسات" stays active through the whole browse → lecture → exam path. */
function isActive(pathname: string, item: NavItem): boolean {
  if (item.match) {
    return item.match.some((m) => (m === "/user" ? pathname === "/user" || pathname === "/user/" : pathname.startsWith(m)));
  }
  return pathname.startsWith(item.to);
}

const barBtn =
  "flex items-center justify-center rounded-buttons text-lavender-mist/80 transition hover:bg-nav-hover hover:text-nav-hover-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50";

/** An exam still in progress owns the student: every other student page
 *  sends them back to it until it is submitted (the exam page itself runs
 *  outside this layout). */
function useActiveAttempt() {
  return useQuery({
    queryKey: ACTIVE_ATTEMPT_KEY,
    queryFn: getActiveAttempt,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: true,
  });
}

/** Student area shell: ink top bar (brand, sections, account menu); on phones
 *  a slim top bar plus a thumb-reach bottom tab bar. */
export function StudentLayout() {
  const activeQ = useActiveAttempt();
  if (activeQ.data) return <Navigate to={`/user/exams/${activeQ.data.exam_item_id}`} replace />;
  // A failed check never locks anyone out; only a pending first check waits.
  if (activeQ.isPending) return <Loader />;
  return <StudentChrome />;
}

function StudentChrome() {
  const location = useLocation();
  // Course grids (5 per row) use the full width; reading pages stay narrow.
  // The header keeps one width everywhere so it never jumps between pages.
  const wide =
    location.pathname === "/user" ||
    location.pathname === "/user/my-lectures" ||
    location.pathname.startsWith("/user/lectures/") ||
    location.pathname.startsWith("/user/courses/");
  return (
    <div className="min-h-screen bg-canvas">
      <header className="sticky top-0 z-30 border-b border-ink-line bg-ink text-on-ink shadow-[0_8px_28px_-10px_rgba(29,28,29,0.5)]">
        <div className={`mx-auto flex h-[72px] max-w-[120rem] items-center justify-between gap-12 px-16 sm:px-24`}>
          <div className="flex min-w-0 items-center gap-24">
            <BrandMark to="/user" />
            <nav className="hidden items-center gap-[2px] md:flex xl:gap-4" aria-label="القائمة الرئيسية">
              {NAV.map((n) => {
                const active = isActive(location.pathname, n);
                const Icon = n.icon;
                return (
                  <NavLink
                    key={n.to}
                    to={n.to}
                    aria-current={active ? "page" : undefined}
                    aria-label={n.label}
                    title={n.label}
                    className={`flex items-center gap-8 whitespace-nowrap rounded-pills px-10 py-10 text-body transition xl:px-[14px] ${
                      active ? "bg-nav-active font-semibold text-nav-active-fg" : "text-lavender-mist/80 hover:bg-nav-hover hover:text-nav-hover-fg"
                    }`}
                  >
                    <Icon className="size-[18px] shrink-0" aria-hidden />
                    {/* Six sections: icons on tablets, short names on laptops, full names when there's room. */}
                    <span className="hidden lg:inline xl:hidden">{n.short}</span>
                    <span className="hidden xl:inline">{n.label}</span>
                  </NavLink>
                );
              })}
            </nav>
          </div>
          <div className="flex shrink-0 items-center gap-8">
            <InstallAppButton className={`${barBtn} size-[44px] shrink-0`} />
            <ThemeToggle className={`${barBtn} size-[44px] shrink-0`} />
            <RepliesBell className={`${barBtn} size-[44px] shrink-0`} />
            {/* Wide screens: every account action in plain sight, icon + name.
                Narrower: the same actions inside the avatar menu. */}
            <AccountBar />
            <div className="xl:hidden">
              <AccountMenu />
            </div>
          </div>
        </div>
      </header>

      {/* Clipped sideways: a tab sliding in starts outside the edge, and a phone
          then keeps the whole page that much wider. */}
      <main
        className={`mx-auto overflow-x-clip ${wide ? "max-w-[120rem]" : "max-w-[80rem]"} px-16 pb-[6rem] pt-20 sm:px-24 sm:pt-24 md:pb-40`}
      >
        <div key={location.pathname} className="animate-fade-in-up">
          <Suspense fallback={<Loader />}>
            <Outlet />
          </Suspense>
        </div>
      </main>

      {/* Birthday gift box: shows itself only on the student's birthday. */}
      <BirthdayGift />

      {/* Phone bottom tab bar */}
      <nav
        aria-label="التنقل السريع"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-fog bg-pure-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_20px_-8px_rgba(29,28,29,0.18)] backdrop-blur md:hidden"
      >
        {NAV.map((n) => {
          const active = isActive(location.pathname, n);
          const Icon = n.icon;
          return (
            <NavLink
              key={n.to}
              to={n.to}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-[56px] flex-col items-center justify-center gap-4 text-eyebrow transition ${
                active ? "font-semibold text-brand" : "text-mid-gray"
              }`}
            >
              <span className={`flex h-[26px] w-[44px] items-center justify-center rounded-pills transition ${active ? "bg-purple-haze" : ""}`}>
                <Icon className="size-[18px]" />
              </span>
              {n.short}
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}

const pill = "flex items-center gap-8 whitespace-nowrap rounded-pills px-[14px] py-10 text-body transition";
const pillIdle = "text-lavender-mist/80 hover:bg-nav-hover hover:text-nav-hover-fg";
const pillActive = "bg-nav-active font-semibold text-nav-active-fg";

function AccountBar() {
  const { user, isAdmin } = useAuth();
  const signOut = useLogoutConfirm();
  const { pathname } = useLocation();
  const avatar = useAvatarUrl("/profile/avatar", user?.avatar_version);
  const onProfile = pathname.startsWith("/user/profile");
  return (
    <div className="hidden items-center gap-4 border-s border-white/15 ps-8 xl:flex">
      {isAdmin && (
        <Link to="/admin" className={`${pill} ${pillIdle}`}>
          <LayoutDashboard className="size-[16px] shrink-0" aria-hidden />
          لوحة التحكم
        </Link>
      )}
      <Link to="/user/profile" aria-current={onProfile ? "page" : undefined} className={`${pill} !py-6 !ps-6 ${onProfile ? pillActive : pillIdle}`}>
        <Avatar src={avatar} name={user?.first_name} size={24} />
        الملف الشخصي
      </Link>
      <button type="button" onClick={signOut.ask} className={`${pill} text-lavender-mist/80 hover:bg-danger-soft hover:text-danger-fg`}>
        <LogOut className="size-[16px] shrink-0" aria-hidden />
        تسجيل الخروج
      </button>
      {signOut.dialog}
    </div>
  );
}

/** Avatar button → who is signed in, profile, admin panel (staff), sign out. */
function AccountMenu() {
  const { user, isAdmin } = useAuth();
  const signOut = useLogoutConfirm();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const avatar = useAvatarUrl("/profile/avatar", user?.avatar_version);
  const fullName = [user?.first_name, user?.second_name].filter(Boolean).join(" ");

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const item =
    "flex w-full items-center gap-10 rounded-[8px] px-12 py-10 text-start text-body-sm transition";
  const plain = `${item} text-charcoal hover:bg-purple-haze hover:text-strong`;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="حسابي"
        className={`${barBtn} h-[40px] gap-8 ps-4 pe-4 lg:pe-10`}
      >
        <Avatar src={avatar} name={user?.first_name} size={32} />
        <span className="hidden max-w-[9rem] truncate text-body-sm font-semibold lg:inline">{user?.first_name}</span>
        <ChevronDown className={`hidden size-[16px] transition lg:block ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute end-0 top-[calc(100%+8px)] z-40 w-[16rem] rounded-cards border border-fog bg-pure-white p-6 text-start shadow-pop animate-fade-in-up"
        >
          <div className="flex items-center gap-10 border-b border-fog px-10 pb-12 pt-8">
            <Avatar src={avatar} name={user?.first_name} size={40} />
            <div className="min-w-0">
              <p className="truncate text-body-sm font-semibold text-strong">{fullName}</p>
              <bdi dir="ltr" className="block truncate text-caption text-mid-gray">
                {user?.email}
              </bdi>
            </div>
          </div>
          <div className="flex flex-col gap-[2px] py-6">
            <Link role="menuitem" to="/user/profile" className={plain}>
              <User className="size-[16px] text-brand" aria-hidden />
              الملف الشخصي
            </Link>
            {isAdmin && (
              <Link role="menuitem" to="/admin" className={plain}>
                <LayoutDashboard className="size-[16px] text-brand" aria-hidden />
                لوحة التحكم
              </Link>
            )}
          </div>
          <div className="border-t border-fog pt-6">
            <button
              role="menuitem"
              type="button"
              onClick={() => {
                setOpen(false);
                signOut.ask();
              }}
              className={`${item} text-danger-fg hover:bg-danger-soft`}
            >
              <LogOut className="size-[16px]" aria-hidden />
              تسجيل الخروج
            </button>
          </div>
        </div>
      )}
      {signOut.dialog}
    </div>
  );
}
