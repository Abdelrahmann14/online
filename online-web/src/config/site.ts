// Site identity: the ONLY place the platform's public facts live. The landing
// page, headers and login read from here, so nothing is hard-coded twice and
// nothing is invented: a field left null simply hides the section that needs it.
//
// Filled from real project facts (PROJECT_PLAN.md + seeded grades). Fill the
// null fields with the teacher's real details when available.

import { asset } from "@/lib/asset";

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
  /** Image in the middle of the landing "المنصة دي لمين؟" hub (a file in public/). null = empty circle. */
  hubImage: string | null;
  /** Teacher photo in the landing hero arch (about 11:10, a crop of the original banner /hero.jpg). */
  heroImage: string;
  /** Teacher cut-out (transparent) standing at the bottom of the login/signup panel. */
  portraitImage: string;
  /** Footer links, one per icon. null = not known yet: the icon says so when pressed. */
  social: { youtube: string | null; facebook: string | null; whatsapp: string | null };
};

export const site: SiteConfig = {
  name: "المنصة",
  initial: "م",
  subject: "اللغة العربية",
  stages: ["الصف الأول الإعدادي", "الصف الثاني الإعدادي", "الصف الثالث الإعدادي", "الصف الأول الثانوي", "الصف الثاني الثانوي", "الصف الثالث الثانوي"],
  stageNames: ["المرحلة الإعدادية", "المرحلة الثانوية"],
  teacher: null,
  // TODO: put the teacher's real links here.
  social: { youtube: null, facebook: null, whatsapp: null },
  hubImage: asset("logo-face.png"),
  heroImage: asset("hero-teacher.jpg"),
  portraitImage: asset("teacher-portrait.webp"),
};
