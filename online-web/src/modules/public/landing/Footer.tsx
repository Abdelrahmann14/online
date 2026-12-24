import { useRef, type MouseEventHandler } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import { LayoutDashboard, UserPlus } from "@/components/icons";
import { SocialLinks } from "@/components/SocialLinks";
import { site } from "@/config/site";
import { appear, draw, gsap, MOTION_OK, penTimeline, PenMark, useGSAP, Words, write } from "../motion";

/** The last page of the notebook: a short ruled sheet torn from its binding,
 *  with the closing call written on it. Every row is one ruled line (48px)
 *  high, so the text always sits between two lines. */
export function Footer({
  links,
  onLink,
}: {
  links: { href: string; label: string }[];
  onLink: MouseEventHandler<HTMLAnchorElement>;
}) {
  const { user, isAdmin } = useAuth();
  const ref = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const q = gsap.utils.selector(ref);
        const tl = penTimeline({ scrollTrigger: { trigger: ref.current, start: "top 92%" } });
        write(tl, q("[data-word]"), 0);
        draw(tl, q("[data-pen]"), ">-0.1");
        appear(tl, q("[data-actions]"), 0.5);
      });
    },
    { scope: ref },
  );

  const Icon = user ? LayoutDashboard : UserPlus;
  return (
    <footer ref={ref} className="notebook-page text-strong">
      <div className="relative mx-auto max-w-[80rem] px-16 pt-48 sm:px-24 lg:pb-24">
        <div className="notebook-margin ps-20 sm:ps-32">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between">
            <h2 className="text-[1.6rem] font-extrabold leading-[48px] sm:text-[1.9rem]">
              <span className="block sm:inline">
                <Words text="جاهز للمذاكرة؟" />
              </span>{" "}
              <PenMark kind="highlight">
                <Words text="اختر صفّك وابدأ" className="text-brand" />
              </PenMark>
            </h2>
            <div data-actions className="flex h-48 items-center gap-12 sm:gap-20">
              <Link
                to={user ? (isAdmin ? "/admin" : "/user") : "/signup"}
                className="inline-flex h-[44px] items-center whitespace-nowrap gap-10 rounded-buttons bg-aubergine px-16 text-body font-bold text-white sm:px-20 hover:bg-plum-shadow"
              >
                <Icon className="size-[20px]" />
                {user ? "افتح حسابك" : "أنشئ حسابك"}
              </Link>
              {!user && (
                <Link to="/login" className="whitespace-nowrap py-10 text-body-sm font-bold sm:text-body text-strong underline-offset-8 hover:underline">
                  تسجيل الدخول
                </Link>
              )}
            </div>
          </div>

          <div className="mt-48 flex flex-col text-body-sm text-charcoal lg:flex-row lg:items-center lg:justify-between">
            <p className="order-3 leading-[48px] lg:order-none">
              منصة {site.subject} © <span className="font-numeric">{new Date().getFullYear()}</span>
            </p>
            <nav className="hidden h-48 items-center lg:flex" aria-label="روابط أسفل الصفحة">
              {links.map((l) => (
                <a
                  key={l.href}
                  href={l.href}
                  onClick={onLink}
                  className="whitespace-nowrap px-12 py-10 font-semibold hover:text-brand"
                >
                  {l.label}
                </a>
              ))}
            </nav>
            <SocialLinks className="h-48" />
          </div>
        </div>
      </div>
    </footer>
  );
}
