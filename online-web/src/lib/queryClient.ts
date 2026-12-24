import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "./api";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (failureCount, error) => {
        // Never retry auth/permission/not-found; a couple of times otherwise.
        if (error instanceof ApiError && [401, 403, 404].includes(error.status)) return false;
        return failureCount < 2;
      },
      refetchOnWindowFocus: false,
    },
  },
});

// Picture queries (AuthedImage, Avatar) hold blob object URLs, one per query,
// shared by every mounted image of it. So a URL is revoked when the cache lets
// go of its query (no image left on it past gcTime, or cleared on sign-out),
// and when a refetch replaces it (its images move on to the new one).
const OBJECT_URL_KEYS = new Set(["authed-image", "avatar"]);
const objectUrls = new Map<string, string>();
queryClient.getQueryCache().subscribe((event) => {
  if (!OBJECT_URL_KEYS.has(event.query.queryKey[0] as string)) return;
  const hash = event.query.queryHash;
  const held = objectUrls.get(hash);
  if (event.type === "removed") {
    if (held) URL.revokeObjectURL(held);
    objectUrls.delete(hash);
  } else if (event.type === "updated") {
    const url = event.query.state.data;
    if (typeof url !== "string" || url === held) return;
    if (held) URL.revokeObjectURL(held);
    objectUrls.set(hash, url);
  }
});
