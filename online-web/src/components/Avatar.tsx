import { useQuery } from "@tanstack/react-query";
import { fetchObjectUrl } from "@/lib/api";

/** A member's picture (auth-only bytes → object URL), keyed by version so a
 *  new upload shows at once (the cache revokes old URLs, see queryClient). `path` is the API path, e.g. "/profile/avatar". */
export function useAvatarUrl(path: string | null, version: number | null | undefined) {
  const q = useQuery({
    queryKey: ["avatar", path, version],
    queryFn: ({ signal }) => fetchObjectUrl(`${path}?v=${version}`, signal),
    enabled: !!path && version != null,
    staleTime: Infinity,
    gcTime: 10 * 60 * 1000,
  });
  return version != null ? q.data ?? null : null;
}

/** Round picture with the first letter as fallback. */
export function Avatar({
  src,
  name,
  size = 32,
  className = "",
}: {
  src: string | null;
  name: string | undefined;
  size?: number;
  className?: string;
}) {
  const initial = name?.trim()?.[0] ?? "؟";
  const box = { width: size, height: size };
  return src ? (
    <img src={src} alt="" style={box} className={`shrink-0 rounded-pills object-cover ${className}`} />
  ) : (
    <span
      aria-hidden
      style={{ ...box, fontSize: Math.max(12, Math.round(size * 0.42)) }}
      className={`flex shrink-0 items-center justify-center rounded-pills bg-soft-fill font-semibold text-ink ${className}`}
    >
      {initial}
    </span>
  );
}
