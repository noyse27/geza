export type Watch = {
  id: string;
  media_id: string;
  title: string;
  day: string;
  local: string;
  source: string;
  time_estimated: boolean;
  micros: string;
  created: string;
};
export type Duplicate = { keep: Watch; remove: Watch };

export const candidates = `
  SELECT w.id,w.media_id,m.title,w.source,w.time_estimated,
    to_char(w.watched_at AT TIME ZONE 'Europe/Berlin','YYYY-MM-DD') AS day,
    to_char(w.watched_at AT TIME ZONE 'Europe/Berlin','DD.MM.YYYY HH24:MI:SS') AS local,
    (extract(epoch FROM w.watched_at)*1000000)::bigint AS micros,
    (extract(epoch FROM w.created_at)*1000000)::bigint AS created
  FROM watches w JOIN media m ON m.id=w.media_id
  WHERE m.kind IN ('movie','episode') AND w.watched_at IS NOT NULL AND EXISTS (
    SELECT FROM watches o WHERE o.media_id=w.media_id AND o.id<>w.id
      AND o.watched_at BETWEEN w.watched_at-interval '10 minutes' AND w.watched_at+interval '10 minutes'
  ) ORDER BY w.media_id,w.watched_at,w.id`;

// Input is chronological per title. Never let a discarded event bridge two separate views.
export function planDuplicates(rows: Watch[]) {
  const result: Duplicate[] = [];
  let group: Watch[] = [];
  const flush = () => {
    if (group.length < 2) return;
    const keep = group.reduce((a, b) => {
      if ((a.source === 'geza') !== (b.source === 'geza')) return a.source === 'geza' ? b : a;
      if (a.source !== b.source && a.time_estimated !== b.time_estimated) return a.time_estimated ? b : a;
      return BigInt(a.created) < BigInt(b.created) || (a.created === b.created && BigInt(a.id) < BigInt(b.id))
        ? a
        : b;
    });
    for (const remove of group) if (remove !== keep) result.push({ keep, remove });
  };
  for (const row of rows) {
    const first = group[0];
    if (
      first &&
      (first.media_id !== row.media_id ||
        first.day !== row.day ||
        BigInt(row.micros) - BigInt(first.micros) > 600000000n)
    ) {
      flush();
      group = [];
    }
    group.push(row);
  }
  flush();
  return result;
}
