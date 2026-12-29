import { useQuery } from "@tanstack/react-query";
import { API_BASE_URL, api } from "@/lib/api";

/** One group's weekly time in a center: the same hours on one day or more
 *  (see lib/schedule for the days and minutes). */
export type CenterTime = {
  id: string;
  grade: string;
  /** Place of the grade on the platform. */
  grade_order: number;
  days: number[];
  start: number;
  end: number;
  note: string | null;
};

/** A place the teacher teaches in. `photo_version` null = no photo. */
export type Center = {
  id: string;
  name: string;
  address: string;
  /** Always a Google Maps link (the server accepts nothing else). */
  map_url: string;
  photo_version: number | null;
  times: CenterTime[];
};

/** Visible centers in the order staff chose, with their times. */
export function useCenters() {
  return useQuery({
    queryKey: ["public-centers"],
    queryFn: () => api.get<Center[]>("/public/centers"),
    staleTime: 60_000,
    retry: 1,
  });
}

export const centerPhotoUrl = (id: string, version: number) => `${API_BASE_URL}/public/centers/${id}/photo?v=${version}`;
