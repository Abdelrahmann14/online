import { useQuery } from "@tanstack/react-query";
import { TOP_STUDENTS } from "@/config/features";
import { API_BASE_URL, api } from "@/lib/api";

/** One of the teacher's top students, as staff wrote them in the dashboard. */
export type TopStudent = { id: string; name: string; photo_version: number };

/** Nobody while staff keep the part hidden, and nothing is asked for while the
 *  whole part is set aside (config/features.ts). */
export function useTopStudents() {
  return useQuery({
    queryKey: ["public-top-students"],
    queryFn: () => api.get<TopStudent[]>("/public/top-students"),
    enabled: TOP_STUDENTS,
    staleTime: 60_000,
    retry: 1,
  });
}

export const topStudentPhotoUrl = (s: TopStudent) =>
  `${API_BASE_URL}/public/top-students/${s.id}/photo?v=${s.photo_version}`;

/** The globe repeats the photos to cover itself: with fewer students than this
 *  the same face would stand beside itself, so they get a plain row instead. */
export const GLOBE_FROM = 8;
