import { useEffect, useState } from "react";

/** Value that settles `delay` ms after the last change — keeps search boxes
 *  from firing one request per keystroke. */
export function useDebounced<T>(value: T, delay = 300): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return settled;
}

/** Paging for lists already fully in memory (short lists: no server round-trip). */
export function useClientPaging<T>(rows: T[], initialSize = 10) {
  const [page, setPage] = useState(0);
  const [size, setSizeRaw] = useState(initialSize);
  const totalPages = Math.max(1, Math.ceil(rows.length / size));
  // Filters can shrink the list under the current page: stay on the last one.
  const current = Math.min(page, totalPages - 1);
  return {
    pageRows: rows.slice(current * size, current * size + size),
    page: current,
    setPage,
    size,
    setSize: (s: number) => {
      setSizeRaw(s);
      setPage(0);
    },
    totalPages,
    total: rows.length,
  };
}
