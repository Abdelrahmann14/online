// Site identity: the ONLY place the platform's public facts live. The landing
// page, headers and login read from here, so nothing is hard-coded twice and
// nothing is invented: a field left null simply hides the section that needs it.
//
// Filled from real project facts (PROJECT_PLAN.md + seeded grades). Fill the
// null fields with the teacher's real details when available.

export type SiteConfig = {
  /** Platform name shown in every header. */
  name: string;
  /** One-letter mark inside the gold brand square. */
  initial: string;
  /** The single subject this teacher teaches. */
  subject: string;
  /** Fallback grade list for the landing page while the live grades load. */
  stages: string[];
  /** Fallback stage names for the hero line while the live grades load. */
  stageNames: string[];
  /** Teacher profile. null = the "about the teacher" section is hidden. */
  teacher: { name: string; title?: string; bio?: string; photoUrl?: string } | null;
  /** Image in the middle of the landing "لمن هذه المنصة؟" hub (e.g. "/logo-face.png" in public/). null = empty circle. */
  hubImage: string | null;
  /** Teacher photo in the landing hero arch (about 11:10, a crop of the original banner /hero.jpg). */
  heroImage: string;
  /** Optional contact line shown in the FAQ (help with accounts, codes, payments). */
  contact: { phone?: string; whatsapp?: string; note?: string } | null;
  /** Footer social links. "#" = placeholder until the real link is set; "" hides the icon. */
  social: { facebook: string; whatsapp: string; telegram: string; youtube: string; instagram: string };
};

export const site: SiteConfig = {
  name: "المنصة",
  initial: "م",
  subject: "اللغة العربية",
  stages: ["الصف الأول الإعدادي", "الصف الثاني الإعدادي", "الصف الثالث الإعدادي", "الصف الأول الثانوي", "الصف الثاني الثانوي", "الصف الثالث الثانوي"],
  stageNames: ["المرحلة الإعدادية", "المرحلة الثانوية"],
  teacher: null,
  contact: null,
  // TODO: put the teacher's real links here (whatsapp → https://wa.me/20XXXXXXXXXX).
  social: { facebook: "#", whatsapp: "#", telegram: "#", youtube: "#", instagram: "#" },
  hubImage: "/logo-face.png",
  heroImage: "/hero-teacher.jpg",
};
