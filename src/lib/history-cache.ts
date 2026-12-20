type Page = { items: { watch_id?: string }[]; cursor: string | null };
type SavedHistory = { result: Page; scroll: number; savedAt: number };

/**
 * The History page keeps its list in sessionStorage so Back restores the scroll position. A copy
 * must not replace fresh server data once the diary changed elsewhere (e.g. a new viewing from a
 * webhook): then the newest entry of the server response is missing from the copy.
 */
export function usableHistoryCache(
  saved: Partial<SavedHistory> | null | undefined,
  invalidatedAt: number,
  fresh: Page,
  now = Date.now(),
  maxAgeMs = 30 * 60 * 1000,
): boolean {
  if (!saved?.result?.items || !saved.savedAt) return false;
  if (saved.savedAt < invalidatedAt || now - saved.savedAt > maxAgeMs) return false;
  const newest = fresh.items[0]?.watch_id;
  return newest === saved.result.items[0]?.watch_id;
}
