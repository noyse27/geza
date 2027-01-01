import { cache } from 'react';
import { query } from './db';
import { visibleWatch } from './plex-history';
import { normalizeGenreToken } from './genres';

export function calendar(now = new Date()) {
  const [year, month, day] = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' })
    .format(now)
    .split('-')
    .map(Number);
  return { year, banner: month === 1 && day <= 7 ? year - 1 : null };
}

const eligible = `FROM watches w JOIN media m ON m.id=w.media_id
 LEFT JOIN media p ON p.id=m.parent_id
 LEFT JOIN media s ON s.id=p.parent_id AND p.kind='season'
 WHERE m.kind IN ('movie','episode') AND NOT m.rumpel AND NOT m.bucketlist
 AND NOT coalesce(p.rumpel OR p.bucketlist,false) AND NOT coalesce(s.rumpel OR s.bucketlist,false)
 AND w.watched_at IS NOT NULL AND ${visibleWatch}`;
const localYear = "extract(year from w.watched_at at time zone 'Europe/Berlin')::int";
const start = (param: string) => `make_timestamptz(${param},1,1,0,0,0,'Europe/Berlin')`;

export async function recapYears() {
  const rows = await query<{ year: number }>(
    `SELECT DISTINCT ${localYear} AS year ${eligible}
 AND w.watched_at < ${start('$1')} ORDER BY year DESC`,
    [calendar().year],
  );
  return rows.map((r) => r.year);
}

type Entry = {
  year: number;
  id: string;
  kind: string;
  series: string | null;
  genres: string[];
  poster: string | null;
  minutes: number;
  views: number;
};
export function summarize(year: number, rows: Entry[]) {
  const current = rows.filter((r) => r.year === year);
  if (!current.length) return null;
  const movies = current.filter((r) => r.kind === 'movie');
  const docs = movies.filter((r) => r.genres?.some((g) => normalizeGenreToken(g) === 'Dokumentation')).length;
  const episodes = current.filter((r) => r.kind === 'episode');
  const total = (y: number) => rows.reduce((n, r) => n + (r.year === y ? r.minutes : 0), 0);
  const minutes = total(year),
    previous = total(year - 1);
  const covers = [...new Set(current.flatMap((r) => (r.poster ? [r.poster] : [])))].slice(0, 12);
  return {
    year,
    films: movies.length - docs,
    docs,
    shows: new Set(episodes.map((r) => r.series).filter(Boolean)).size,
    episodes: episodes.reduce((n, r) => n + r.views, 0),
    covers,
    minutes,
    hours: minutes ? Math.round(minutes / 60) : null,
    delta: previous && minutes ? Math.round(minutes / 60) - Math.round(previous / 60) : null,
  };
}
export type Recap = NonNullable<ReturnType<typeof summarize>>;
export const getRecap = cache(async (value: string) => {
  if (!/^[1-9]\d{3}$/.test(value) || Number(value) >= calendar().year) return null;
  const year = Number(value);
  const rows = await query<Entry>(
    `SELECT ${localYear} AS year,m.id,m.kind,m.genres,
 CASE WHEN p.kind='show' THEN p.id ELSE s.id END AS series,
 coalesce(s.poster,p.poster,m.poster) AS poster,count(*)::int AS views,
 (count(*)*coalesce(m.runtime,0))::int AS minutes
 ${eligible} AND w.watched_at >= ${start('$1')} AND w.watched_at < ${start('$2')}
 GROUP BY 1,m.id,p.id,s.id ORDER BY views DESC,m.id`,
    [year - 1, year + 1],
  );
  return summarize(year, rows);
});

export function comparison(r: Recap) {
  if (r.delta === null) return '';
  return r.delta === 0
    ? `Genauso viele Stunden wie ${r.year - 1}`
    : `${Math.abs(r.delta)} ${Math.abs(r.delta) === 1 ? 'Stunde' : 'Stunden'} ${r.delta > 0 ? 'mehr' : 'weniger'} als ${r.year - 1}`;
}
export function facts(r: Recap) {
  return [
    [r.films, 'Spielfilme'],
    [r.docs, 'Dokus'],
    [r.shows, 'Serien'],
    [r.episodes, 'Episoden'],
  ] as const;
}
export function description(r: Recap) {
  return (
    facts(r)
      .map(([v, k]) => v + ' ' + k)
      .join(' · ') + (r.hours === null ? '' : ` · ${r.hours} Stunden. ${comparison(r)}`)
  );
}
