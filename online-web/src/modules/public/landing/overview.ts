import { useQuery } from "@tanstack/react-query";
import { site } from "@/config/site";
import { api } from "@/lib/api";
import { groupByStage, type StageGroup } from "@/lib/grades";

type PublicCourse = { name: string; lecture_count: number };
type PublicOverview = {
  grades: { label: string; stage: string | null; courses: PublicCourse[] }[];
};

export type StageRow = { label: string; courses: PublicCourse[] };

export function usePublicOverview() {
  return useQuery({
    queryKey: ["public-overview"],
    queryFn: () => api.get<PublicOverview>("/public/overview"),
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

/** Live grades (grouped by the super admin's stages) + published courses; the
 *  static list in site config is the fallback while loading or on failure. */
export function useStages(): StageGroup<StageRow>[] {
  const q = usePublicOverview();
  if (!q.data)
    return [
      {
        stage: null,
        items: site.stages.map((label) => ({ label, courses: [] })),
      },
    ];
  return groupByStage(q.data.grades, (g) => g.stage).map((grp) => ({
    stage: grp.stage,
    items: grp.items.map((g) => ({ label: g.label, courses: g.courses })),
  }));
}

/** The real stages as one phrase: "للمرحلة الإعدادية والمرحلة الثانوية". */
export function useAudience(): string | null {
  const q = usePublicOverview();
  // Until the live grades arrive the site config stands in with the same
  // wording, so the hero keeps its size when they do.
  const stages = q.data
    ? [...new Set(q.data.grades.map((g) => g.stage?.trim()).filter(Boolean))]
    : site.stageNames;
  if (!stages.length) return null;
  // لـ + ال → لل
  return `لـ${stages.join(" و")}`.replace(/^لـال/, "لل");
}
