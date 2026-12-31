import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Link, Outlet } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import { BrandMark } from "@/components/Brand";
import { useCenters } from "@/modules/public/landing/centersApi";
import { Footer } from "@/modules/public/landing/Footer";
import { usePublicOverview } from "@/modules/public/landing/overview";
import { WRAP } from "@/modules/public/landing/shared";
import { useTeam } from "@/modules/public/landing/teamApi";
import { useTopStudents } from "@/modules/public/landing/topStudentsApi";
import { useMyRequest } from "@/modules/auth/myRequest";
import { ThemeToggle } from "@/components/ThemeToggle";
import { LogIn, Menu, X } from "@/components/icons";

const LINKS = [
  { href: "#stages", label: "الصفوف" },
  { href: "#latest", label: "آخر المحاضرات" },
  { href: "#inside", label: "داخل المنصة" },
  { href: "#top-students", label: "الأوائل" },
  { href: "#schedule", label: "المواعيد" },
  { href: "#centers", label: "السناتر" },
  { href: "#team", label: "فريق العمل" },
];

/** Section links glide there; the address keeps the hash like a normal link. */
function glide(e: MouseEvent<HTMLAnchorElement>) {
  const hash = e.currentTarget.hash;
  const target = document.getElementById(hash.slice(1));
  if (!target) return;
  e.preventDefault();
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
  window.history.replaceState(window.history.state, "", hash);
}

/** Public/marketing shell: ink header that continues the hero, and the footer. */
export function PublicLayout() {
  const { user, isAdmin, loading, restoreError } = useAuth();
  // A saved session still being checked, or that could not be: not a visitor, so
  // no «إنشاء حساب» that turns into «حسابي» a moment later.
  const signedIn = !!user || loading || !!restoreError;
  // Their signup request waits for an answer: they are taken to it, not to a new form.
  const request = useMyRequest();
  // «آخر المحاضرات» is left out of the page when there is nothing to show.
  const overview = usePublicOverview();
  const hasLatest = overview.isPending || !!overview.data?.grades.some((g) => g.latest.length > 0);
  const centers = useCenters().data ?? [];
  // Parts of the page that are not there have no link.
  const missing = new Set([
    !hasLatest && "#latest",
    !useTopStudents().data?.length && "#top-students",
    !centers.some((c) => c.times.length > 0) && "#schedule",
    !centers.length && "#centers",
    !useTeam().data?.length && "#team",
  ]);
  const links = LINKS.filter((l) => !missing.has(l.href));
  const [scrolled, setScrolled] = useState(false);
  // Phones: the same section links, behind a button.
  const [menu, setMenu] = useState(false);
  const header = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: PointerEvent) => !header.current?.contains(e.target as Node) && setMenu(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div data-landing className="min-h-screen bg-canvas">
      <header
        ref={header}
        className={`sticky top-0 z-40 bg-ink transition-shadow duration-300 ${
          scrolled ? "shadow-[0_8px_28px_-10px_rgba(29,28,29,0.6)]" : ""
        }`}
      >
        <div className={`${WRAP} flex h-[64px] items-center justify-between gap-8 px-16 max-[374px]:gap-4 max-[374px]:px-8 sm:gap-16 sm:px-24`}>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setMenu((o) => !o)}
              aria-expanded={menu}
              aria-controls="sections-menu"
              aria-label={menu ? "إغلاق القائمة" : "أقسام الصفحة"}
              className="-ms-8 flex size-[40px] shrink-0 items-center justify-center rounded-buttons text-on-ink transition hover:bg-nav-hover hover:text-nav-hover-fg max-[374px]:ms-0 md:hidden"
            >
              {menu ? <X className="size-[22px]" /> : <Menu className="size-[22px]" />}
            </button>
            <BrandMark to="/" />
          </div>
          <nav className="hidden items-center md:flex lg:gap-4" aria-label="أقسام الصفحة">
            {links.map((l) => (
              <a
                key={l.href}
                href={l.href}
                onClick={glide}
                className="whitespace-nowrap rounded-pills px-8 py-10 text-body-sm font-semibold text-on-ink transition hover:bg-nav-hover hover:text-nav-hover-fg max-[860px]:px-4 max-[860px]:text-caption lg:px-16"
              >
                {l.label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-4">
            <ThemeToggle className="flex size-[36px] shrink-0 items-center justify-center rounded-buttons text-lavender-mist/80 transition hover:bg-nav-hover hover:text-nav-hover-fg" />
            {signedIn ? (
              <Link
                to={isAdmin ? "/admin" : "/user"}
                className="inline-flex items-center gap-8 whitespace-nowrap rounded-buttons bg-gold px-12 py-10 text-body-sm font-semibold text-ink max-[374px]:px-8 max-[374px]:text-eyebrow transition hover:bg-gold-deep hover:text-white sm:px-16"
              >
                {isAdmin ? "لوحة التحكم" : "حسابي"}
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-6 whitespace-nowrap rounded-buttons px-8 py-10 text-body-sm font-semibold text-white max-[374px]:px-4 max-[374px]:text-eyebrow transition sm:px-12 hover:bg-nav-hover hover:text-nav-hover-fg"
                >
                  <LogIn className="hidden size-[16px] sm:block" />
                  تسجيل الدخول
                </Link>
                <Link
                  to="/signup"
                  className="inline-flex items-center gap-8 whitespace-nowrap rounded-buttons bg-gold px-12 py-10 text-body-sm font-semibold text-ink max-[374px]:px-8 max-[374px]:text-eyebrow transition hover:bg-gold-deep hover:text-white sm:px-16"
                >
                  {request ? "حالة طلبك" : "إنشاء حساب"}
                </Link>
              </>
            )}
          </div>
        </div>
        {menu && (
          <nav
            id="sections-menu"
            aria-label="أقسام الصفحة"
            className="absolute inset-x-0 top-full border-t border-ink-line bg-ink px-16 pb-12 shadow-[0_16px_28px_-10px_rgba(29,28,29,0.6)] animate-fade-in md:hidden"
          >
            {links.map((l) => (
              <a
                key={l.href}
                href={l.href}
                onClick={(e) => {
                  setMenu(false);
                  glide(e);
                }}
                className="flex min-h-[52px] items-center border-b border-ink-line text-body font-bold text-on-ink last:border-0 hover:text-gold"
              >
                {l.label}
              </a>
            ))}
          </nav>
        )}
      </header>

      <Outlet />

      <Footer />
    </div>
  );
}
