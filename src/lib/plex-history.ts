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
