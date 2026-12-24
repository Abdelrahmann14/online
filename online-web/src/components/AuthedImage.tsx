import { useQuery } from "@tanstack/react-query";
import { fetchObjectUrl } from "@/lib/api";
import { ImageOff } from "@/components/icons";

/** Query behind an auth-only picture (e.g. a question image): the bytes need
 *  the Bearer token, so they come as a blob → object URL. Keyed by version so
 *  a replaced image shows at once. `path` is the API path, e.g.
 *  "/questions/{id}/image"; null = nothing to load. Mounted images share the
 *  URL through the cache, which revokes it once the query is dropped
 *  (queryClient). */
export function useAuthedImageQuery(path: string | null | undefined, version?: number | null) {
  return useQuery({
    queryKey: ["authed-image", path, version ?? null],
    queryFn: ({ signal }) => fetchObjectUrl(version != null ? `${path}?v=${version}` : path!, signal),
    enabled: !!path,
    staleTime: Infinity,
    gcTime: 10 * 60 * 1000,
    retry: 1,
  });
}

/** Object URL of an auth-only image, or null while loading / on failure. */
export function useAuthedImage(path: string | null | undefined, version?: number | null): string | null {
  return useAuthedImageQuery(path, version).data ?? null;
}

/** <img> for an auth-only image, with a skeleton while it loads and a quiet
 *  placeholder if it fails. Renders nothing when `path` is null. */
export function AuthedImage({
  path,
  version,
  className = "",
  alt = "",
  onClick,
}: {
  path: string | null | undefined;
  version?: number | null;
  className?: string;
  alt?: string;
  onClick?: () => void;
}) {
  const q = useAuthedImageQuery(path, version);
  if (!path) return null;
  if (q.data) return <img src={q.data} alt={alt} className={className} onClick={onClick} draggable={false} />;
  if (q.isError)
    return (
      <span role="img" aria-label={alt || "تعذّر تحميل الصورة"} className={`flex min-h-[80px] items-center justify-center bg-canvas text-mid-gray ${className}`}>
        <ImageOff className="size-[22px]" aria-hidden />
      </span>
    );
  return <span aria-busy="true" className={`skeleton block min-h-[80px] ${className}`} />;
}
