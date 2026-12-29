import { useEffect, useRef, useState, Suspense, type KeyboardEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import { Loader } from "@/components/ui";
import {
  BookOpen,
  CalendarDays,
  FormInput,
  GraduationCap,
  BarChart3,
  LogOut,
  MapPin,
  Menu,
  MessageCircle,
  MessagesSquare,
  ShieldCheck,
  Tag,
  Ticket,
  Trophy,
  UserPlus,
  Users,
  UsersRound,
  X,
} from "@/components/icons";
import { Avatar, useAvatarUrl } from "@/components/Avatar";
import { BrandMark } from "@/components/Brand";
import { InstallAppButton, PushOffer } from "@/components/DeviceSetup";
import { ThemeToggle } from "@/components/ThemeToggle";
import { TOP_STUDENTS } from "@/config/features";
import { useLogoutConfirm } from "@/components/LogoutConfirm";
import { setDeviceBadge } from "@/lib/push";
import { unreadComments } from "@/modules/admin/commentsApi";
import { waitingRequests } from "@/modules/admin/requestsApi";

/** `perm` gates the item; an array means "any of these". */
type NavItem = { to: string; label: string; icon: typeof Users; perm?: string | string[] };

const canSee = (item: NavItem, hasPermission: (code: string) => boolean) =>
  !item.perm || (Array.isArray(item.perm) ? item.perm.some(hasPermission) : hasPermission(item.perm));

// Grouped so the rail reads as sections, not one long list.
const GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: "نظرة عامة",
    items: [
      { to: "/admin/dashboard", label: "الإحصائيات", icon: BarChart3, perm: "read:dashboard" },
      { to: "/admin/comments", label: "أسئلة الطلاب", icon: MessagesSquare, perm: "read:comments" },
    ],
  },
  {
    title: "المحتوى",
    items: [
      {
        to: "/admin/grades",
        label: "الصفوف والمراحل",
        icon: GraduationCap,
        perm: ["create:grades", "update:grades", "delete:grades"],
      },
      { to: "/admin/courses", label: "الكورسات", icon: BookOpen, perm: "read:courses" },
      { to: "/admin/offers", label: "العروض", icon: Tag, perm: "read:offers" },
      { to: "/admin/vouchers", label: "الأكواد", icon: Ticket, perm: "read:vouchers" },
      ...(TOP_STUDENTS ? [{ to: "/admin/top-students", label: "الأوائل", icon: Trophy, perm: "update:top:students" }] : []),
      { to: "/admin/schedule", label: "جدول المواعيد", icon: CalendarDays, perm: "update:schedule" },
      { to: "/admin/centers", label: "السناتر", icon: MapPin, perm: "update:centers" },
      {
        to: "/admin/team",
        label: "فريق العمل",
        icon: UsersRound,
        perm: ["create:team", "update:team", "delete:team"],
      },
    ],
  },
  {
    title: "الحسابات والصلاحيات",
    items: [
      { to: "/admin/requests", label: "طلبات التسجيل", icon: UserPlus, perm: "read:signup:requests" },
      { to: "/admin/members", label: "الطلاب", icon: Users, perm: "read:users" },
      { to: "/admin/signup-form", label: "نموذج التسجيل", icon: FormInput, perm: "read:signup:fields" },
      { to: "/admin/whatsapp", label: "الواتساب", icon: MessageCircle, perm: "update:whatsapp" },
      { to: "/admin/roles", label: "الأدوار والصلاحيات", icon: ShieldCheck, perm: ["read:roles", "read:permissions"] },
    ],
  },
];

/** Where a staff member lands in the back-office: the first page they may see
 *  (the student area when their permissions open none of them). */
export function useAdminHome(): string {
  const { hasPermission } = useAuth();
  for (const group of GROUPS) {
    const item = group.items.find((n) => canSee(n, hasPermission));
    if (item) return item.to;
  }
  return "/user";
}

const itemCls = (isActive: boolean) =>
  `group flex items-center gap-[13px] rounded-[13px] px-[13px] py-[11px] text-[15.5px] transition ${
    isActive ? "bg-nav-active font-bold text-nav-active-fg" : "text-lavender-mist/80 hover:bg-nav-hover hover:text-nav-hover-fg"
  }`;

/** New student questions on videos (the sidebar badge), checked every 30s
 *  while the tab is in view. null until the first answer arrives. */
function useUnreadComments(): number | null {
  const { hasPermission } = useAuth();
  const q = useQuery({
    queryKey: ["comments", "unread"],
    queryFn: unreadComments,
    enabled: hasPermission("read:comments"),
    refetchInterval: 30_000,
  });
  return q.data ? q.data.count : null;
}

/** Signup requests nobody decided on yet, checked as often as the questions. */
function useWaitingRequests(): number | null {
  const { hasPermission } = useAuth();
  const q = useQuery({
    queryKey: ["signup-requests", "waiting"],
    queryFn: waitingRequests,
    enabled: hasPermission("read:signup:requests"),
    refetchInterval: 30_000,
  });
  return q.data ? q.data.count : null;
}

export function AdminLayout() {
  const location = useLocation();
  const [drawer, setDrawer] = useState(false);
  const mainRef = useRef<HTMLElement>(null);

  // Notify when a new student question arrives (not on first load: the first
  // count only sets where it starts).
  const unread = useUnreadComments();
  const lastUnread = useRef<number | null>(null);
  useEffect(() => {
    if (unread == null) return;
    if (lastUnread.current != null && unread > lastUnread.current && !location.pathname.startsWith("/admin/comments")) {
      toast("وصل سؤال جديد من طالب على فيديو", { icon: <MessagesSquare className="size-[18px] text-aubergine" /> });
    }
    lastUnread.current = unread;
  }, [unread, location.pathname]);
  const waiting = useWaitingRequests();
  const lastWaiting = useRef<number | null>(null);
  useEffect(() => {
    if (waiting == null) return;
    if (lastWaiting.current != null && waiting > lastWaiting.current && !location.pathname.startsWith("/admin/requests")) {
      toast("وصل طلب تسجيل جديد", { icon: <UserPlus className="size-[18px] text-aubergine" /> });
    }
    lastWaiting.current = waiting;
  }, [waiting, location.pathname]);

  // The installed app's icon carries the unread-questions count here (for whoever
  // may read them; anyone else keeps what their own bell put there).
  useEffect(() => {
    if (unread != null) setDeviceBadge(unread);
  }, [unread]);

  // Desktop pages scroll inside the panel, not the window: start each page at the top.
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [location.pathname]);

  // Close the mobile drawer whenever the route changes.
  useEffect(() => setDrawer(false), [location.pathname]);
  // Focus moves into the drawer and back to the menu button once it closes.
  const drawerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!drawer) return;
    const menu = menuRef.current;
    drawerRef.current?.focus({ preventScroll: true });
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
      menu?.focus({ preventScroll: true });
    };
  }, [drawer]);
  // React passes keys of a dialog opened from the drawer (signing out) up here
  // too, though it is drawn elsewhere on the page: those are the dialog's own.
  function onDrawerKey(e: KeyboardEvent<HTMLDivElement>) {
    const root = drawerRef.current;
    if (!root?.contains(e.target as Node)) return;
    if (e.key === "Escape") return setDrawer(false);
    if (e.key !== "Tab") return;
    const all = [...root.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")].filter((el) => el.getClientRects().length > 0);
    const edge = e.shiftKey ? all[0] : all[all.length - 1];
    if (e.target === edge || (e.shiftKey && e.target === root)) {
      e.preventDefault();
      (e.shiftKey ? all[all.length - 1] : all[0])?.focus();
    }
  }
  const badges: Badges = {
    "/admin/comments": { count: unread, what: "سؤال جديد" },
    "/admin/requests": { count: waiting, what: "طلب في الانتظار" },
  };

  return (
    // Desktop: Center's frame, at Center's on-screen size. A 12px ink border
    // around everything; inside it the 256px rail and the rounded page panel
    // stand side by side at the same height, the page scrolling on its own.
    // The app runs at zoom 0.9 (index.css) and Center at 1, so the sidebar
    // numbers are Center's divided by 0.9: 256 → 284, 12 → 13.
    <div className="min-h-screen bg-canvas lg:flex lg:h-screen lg:gap-[13px] lg:overflow-hidden lg:bg-ink lg:p-[13px]">
      <aside className="hidden h-full w-[284px] shrink-0 overflow-hidden rounded-e-[20px] bg-ink text-on-ink lg:block">
        <SidebarContent badges={badges} />
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between bg-ink px-16 py-10 text-white shadow-[0_8px_28px_-10px_rgba(29,28,29,0.5)] lg:hidden">
        <BrandMark />
        <div className="flex items-center gap-4">
          <ThemeToggle className="flex size-[40px] items-center justify-center rounded-buttons text-lavender-mist transition hover:bg-nav-hover hover:text-nav-hover-fg" />
          <button
            ref={menuRef}
            type="button"
            onClick={() => setDrawer(true)}
            aria-label="فتح القائمة"
            aria-expanded={drawer}
            className="flex size-[40px] items-center justify-center rounded-buttons text-lavender-mist transition hover:bg-nav-hover hover:text-nav-hover-fg"
          >
            <Menu className="size-[22px]" />
          </button>
        </div>
      </header>

      {/* Mobile drawer: slides in from the start (right) edge. */}
      {drawer && (
        <div
          ref={drawerRef}
          tabIndex={-1}
          onKeyDown={onDrawerKey}
          className="fixed inset-0 z-50 outline-none lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="القائمة"
        >
          <div
            className="absolute inset-0 bg-ink/50 backdrop-blur-sm animate-fade-in"
            onClick={() => setDrawer(false)}
          />
          <aside className="absolute inset-y-0 start-0 w-[17rem] max-w-[85vw] bg-ink text-on-ink shadow-pop animate-slide-in-start">
            <button
              type="button"
              onClick={() => setDrawer(false)}
              aria-label="إغلاق القائمة"
              className="absolute end-12 top-12 z-10 flex size-[36px] items-center justify-center rounded-buttons text-lavender-mist transition hover:bg-nav-hover hover:text-nav-hover-fg"
            >
              <X className="size-[20px]" />
            </button>
            {/* The link of the page already open changes no address: it closes the drawer too. */}
            <SidebarContent badges={badges} onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}

      <main
        ref={mainRef}
        data-scroll-root
        className="page-scroll min-w-0 flex-1 px-16 py-20 sm:px-24 sm:py-24 lg:overflow-y-auto lg:rounded-[20px] lg:bg-canvas lg:px-[32px] lg:py-[28px] lg:shadow-[0_10px_40px_-12px_rgba(0,0,0,0.5)] lg:ring-1 lg:ring-white/[0.06] lg:[scrollbar-gutter:stable]"
      >
        <div key={location.pathname} className="mx-auto max-w-[96rem] animate-fade-in-up">
          <Suspense fallback={<Loader />}>
            <Outlet />
          </Suspense>
        </div>
      </main>
    </div>
  );
}

/** By menu address. Counted once, in the layout: each place that asked had a timer of its own. */
type Badges = Record<string, { count: number | null; what: string }>;

function SidebarContent({ badges, onNavigate }: { badges: Badges; onNavigate?: () => void }) {
  const { user, hasPermission } = useAuth();
  const signOut = useLogoutConfirm();
  const avatar = useAvatarUrl("/profile/avatar", user?.avatar_version);
  return (
    <div className="flex h-full flex-col justify-between">
      <div className="flex flex-col gap-24 overflow-y-auto p-16">
        <div className="flex flex-col items-center gap-16 px-8 pt-8">
          <BrandMark size="lg" />
          <div aria-hidden className="wave-rule w-full text-lavender-mist/35" />
        </div>

        <nav className="flex flex-col gap-20" aria-label="القائمة الرئيسية">
          {GROUPS.map((group) => {
            const items = group.items.filter((n) => canSee(n, hasPermission));
            if (!items.length) return null;
            return (
              <div key={group.title} className="flex flex-col gap-4">
                <span className="px-10 text-eyebrow font-bold tracking-wide text-lavender-mist/60">{group.title}</span>
                {items.map(({ to, label, icon: Icon }) => (
                  <NavLink key={to} to={to} onClick={onNavigate} className={({ isActive }) => itemCls(isActive)}>
                    {({ isActive }) => (
                      <>
                        <Icon
                          className={`size-[22px] ${isActive ? "text-nav-active-fg" : "text-lavender-mist/70 group-hover:text-nav-hover-fg"}`}
                        />
                        {label}
                        {!!badges[to]?.count && (
                          <span
                            aria-label={`${badges[to].count} ${badges[to].what}`}
                            className="ms-auto flex h-[20px] min-w-[20px] items-center justify-center rounded-pills bg-white px-6 font-numeric text-[11px] font-bold text-aubergine ring-2 ring-aubergine/30"
                          >
                            {badges[to].count > 99 ? "99+" : badges[to].count}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>

        <div className="flex flex-col gap-4">
          {hasPermission("read:comments") && <PushOffer tone="dark" className="mb-8" />}
          <InstallAppButton
            label
            className="group flex items-center gap-[13px] rounded-[13px] px-[13px] py-[11px] text-start text-[15.5px] text-lavender-mist/80 transition hover:bg-nav-hover hover:text-nav-hover-fg [&>svg]:size-[22px] [&>svg]:text-lavender-mist/70"
          />
          {/* Every staff member is a student too: a way into the student area. */}
          <NavLink to="/user" className={itemCls(false)}>
            <GraduationCap className="size-[22px] text-lavender-mist/70 group-hover:text-nav-hover-fg" />
            الدخول كطالب
          </NavLink>
          <button
            type="button"
            onClick={signOut.ask}
            className="group flex items-center gap-[13px] rounded-[13px] px-[13px] py-[11px] text-start text-[15.5px] text-lavender-mist/80 transition hover:bg-danger-soft hover:text-danger-fg"
          >
            <LogOut className="size-[22px] text-lavender-mist/70 group-hover:text-danger-fg" />
            تسجيل الخروج
          </button>
        </div>
      </div>

      <div className="flex items-center gap-10 border-t border-ink-line p-16">
        <NavLink
          to="/user/profile"
          title="الملف الشخصي"
          className="flex min-w-0 flex-1 items-center gap-10 rounded-buttons transition hover:opacity-85"
        >
          <Avatar src={avatar} name={user?.first_name} size={36} className="ring-2 ring-white/15" />
          <span className="min-w-0 flex-1 truncate text-caption font-semibold text-white">
            {user?.first_name} {user?.second_name}
          </span>
        </NavLink>
        <ThemeToggle className="flex size-9 shrink-0 items-center justify-center rounded-buttons text-lavender-mist/80 transition hover:bg-nav-hover hover:text-nav-hover-fg" />
        {signOut.dialog}
      </div>
    </div>
  );
}
