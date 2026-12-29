import { useQuery } from "@tanstack/react-query";
import { teamPhotoFile } from "@/config/teamPhotos";
import { API_BASE_URL, api } from "@/lib/api";
import { asset } from "@/lib/asset";

/** Someone on the teacher's team, as staff wrote them in the dashboard. */
export type TeamMember = { id: string; name: string; job: string | null; bio: string; photo_version: number };

/** The arch every photo of the team stands in: a half circle on straight sides
 *  (photos are 4:5, so half the width is 40% of the height). */
export const TEAM_ARCH = "50% 50% 0 0 / 40% 40% 0 0";

/** Visible people who have a photo, in the order staff chose. */
export function useTeam() {
  return useQuery({
    queryKey: ["public-team"],
    queryFn: () => api.get<TeamMember[]>("/public/team"),
    staleTime: 60_000,
    retry: 1,
  });
}

export function teamPhotoUrl(id: string, version: number): string {
  const file = teamPhotoFile(id, version);
  return file ? asset(file) : `${API_BASE_URL}/public/team/${id}/photo?v=${version}`;
}
