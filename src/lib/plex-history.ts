/**
 * Path of the Plex play history for one local server account, optionally limited to views at or
 * after `since` (Unix seconds).
 *
 * Plex expects the comparison operator in the parameter name (`viewedAt>=123`). Passing it as a
 * value (`viewedAt=>=123`) is rejected with HTTP 400. `accountID` must be the local server account
 * (see `historyAccount`), not the global plex.tv user ID.
 */
export function plexHistoryPath(accountId: string, since?: number) {
  const params = new URLSearchParams({
    ...(accountId ? { accountID: accountId } : {}),
    sort: 'viewedAt:asc',
    ...(since !== undefined && Number.isSafeInteger(since) && since > 0
      ? { 'viewedAt>': String(since) }
      : {}),
  });
  return `/status/sessions/history/all?${params}`;
}

// Only pass internal SQL expressions. Match record_view.
export function nearbyWatch(media: string, at: string) {
  return `other.media_id=${media}
    AND other.watched_at BETWEEN (${at})::timestamptz-interval '10 minutes'
                             AND (${at})::timestamptz+interval '10 minutes'
    AND (other.watched_at AT TIME ZONE 'Europe/Berlin')::date=((${at})::timestamptz AT TIME ZONE 'Europe/Berlin')::date`;
}

// A direct entry wins over imported history, then the library's lastViewedAt fallback.
// Apply before pagination and month aggregation, including for previously imported rows.
export const visibleWatch = `(w.source NOT IN ('plex-scan','plex-history') OR NOT EXISTS (
  SELECT 1 FROM watches other WHERE ${nearbyWatch('w.media_id', 'w.watched_at')}
    AND other.source <> 'plex-scan'
    AND (w.source='plex-scan' OR other.source <> 'plex-history')
))`;
