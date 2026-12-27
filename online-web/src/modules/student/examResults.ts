import type { QuizResultRow } from "./examApi";

/** Where the student stands in one exam, judged by their best shown attempt. */
export type ExamStanding = "passed" | "failed" | "pending";

export type ExamGroup = {
  exam_item_id: string;
  exam_name: string;
  lecture_id: string;
  lecture_name: string | null;
  /** The pass mark the best shown attempt was judged by (else the latest's). */
  pass_percentage: number | null;
  /** Newest first. */
  attempts: QuizResultRow[];
  latest: QuizResultRow;
  /** Highest shown score, or null while every result is still hidden. */
  best: QuizResultRow | null;
  standing: ExamStanding;
};

const finished = (r: QuizResultRow) => r.status !== "in_progress";
export const shown = (r: QuizResultRow) => finished(r) && r.result_visible && r.score_pct != null;

/** One entry per exam, the most recently taken exam first. */
export function groupByExam(rows: QuizResultRow[]): ExamGroup[] {
  const byExam = new Map<string, QuizResultRow[]>();
  for (const r of rows) {
    if (!finished(r)) continue;
    const list = byExam.get(r.exam_item_id);
    if (list) list.push(r);
    else byExam.set(r.exam_item_id, [r]);
  }
  const groups: ExamGroup[] = [];
  for (const list of byExam.values()) {
    list.sort((a, b) => b.attempt_no - a.attempt_no);
    const latest = list[0];
    const best = list.filter(shown).reduce<QuizResultRow | null>((top, r) => (!top || r.score_pct! > top.score_pct! ? r : top), null);
    const standing: ExamStanding = !best ? "pending" : list.some((r) => shown(r) && r.passed) ? "passed" : "failed";
    groups.push({
      exam_item_id: latest.exam_item_id,
      exam_name: latest.exam_name,
      lecture_id: latest.lecture_id,
      lecture_name: latest.lecture_name,
      pass_percentage: (best ?? latest).pass_percentage,
      attempts: list,
      latest,
      best,
      standing,
    });
  }
  return groups.sort((a, b) => (b.latest.submitted_at ?? "").localeCompare(a.latest.submitted_at ?? ""));
}

export function standingCounts(groups: ExamGroup[]) {
  const c = { all: groups.length, passed: 0, failed: 0, pending: 0 };
  for (const g of groups) c[g.standing]++;
  return c;
}

/** Shown attempts, oldest first (for the score trend). */
export function scoreTimeline(rows: QuizResultRow[]): QuizResultRow[] {
  return rows.filter(shown).sort((a, b) => (a.submitted_at ?? "").localeCompare(b.submitted_at ?? ""));
}
