// Grades are defined freely by the super admin: a label plus an optional
// free-text stage used as a group heading. Order = the admin's sort order.

export type StageGroup<T> = { stage: string | null; items: T[] };

/** Groups consecutive-or-not items by stage, keeping first-appearance order. */
export function groupByStage<T>(items: T[], stageOf: (t: T) => string | null | undefined): StageGroup<T>[] {
  const groups: StageGroup<T>[] = [];
  const index = new Map<string, StageGroup<T>>();
  for (const it of items) {
    const stage = stageOf(it)?.trim() || null;
    const key = stage ?? "";
    let g = index.get(key);
    if (!g) {
      g = { stage, items: [] };
      index.set(key, g);
      groups.push(g);
    }
    g.items.push(it);
  }
  return groups;
}
