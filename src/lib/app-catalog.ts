// Read-only queries for the Android companion app. The app is always the admin,
// so watch history and private reviews are included.
import { query } from './db';
import { decodeMentions } from './mentions';

const PAGE = 20;
const summaryColumns = `m.id,m.kind,m.title,m.original_title,m.year,m.season,m.poster,m.bucketlist,m.rumpel,p.title AS parent_title,r.rating`;
const summaryJoins = `LEFT JOIN media p ON p.id=m.parent_id LEFT JOIN ratings r ON r.media_id=m.id`;
// A card covers the title itself plus, for series and seasons, the episodes below it.
const scope = `WITH scope AS (
  SELECT c.id AS card_id,c.id AS media_id FROM media c WHERE c.id=ANY($1::bigint[])
  UNION ALL SELECT c.id,x.id FROM media c JOIN media x ON x.parent_id=c.id WHERE c.id=ANY($1::bigint[]) AND c.kind='show'
  UNION ALL SELECT c.id,x.id FROM media c JOIN media x ON x.parent_id=c.parent_id AND x.kind='episode' AND x.season=c.season WHERE c.id=ANY($1::bigint[]) AND c.kind='season'
)`;

const escapeLike = (value: string) => '%' + value.replace(/[\\%_]/g, '\\$&') + '%';
const normalize = (value: string | null) => (value || '').trim().slice(0, 160).toLowerCase();
const pageNumber = (value: string | null) => Math.max(0, Math.min(10000, Math.trunc(Number(value) || 0)));

// Every word has to appear in the title, original title, year or IMDb id ("dune 2021").
function titleFilter(q: string) {
  const values: unknown[] = [];
  const filters = ["m.kind IN ('movie','show')"];
  for (const word of q.split(/\s+/).slice(0, 8)) {
    values.push(escapeLike(word));
    filters.push(
      `lower(m.title||' '||m.original_title||' '||COALESCE(m.year::text,'')||' '||COALESCE(m.ids->>'imdb','')) LIKE $${values.length}`,
    );
  }
  const where = filters.join(' AND ');
  const exact = `$${values.length + 1}`;
  return {
    where,
    values,
    exact: q,
    order: `(lower(m.title)=${exact}) DESC,starts_with(lower(m.title),${exact}) DESC,m.year DESC NULLS LAST,m.title,m.id`,
  };
}

export async function appSearch(params: URLSearchParams) {
  const q = normalize(params.get('q'));
  if (q.length < 2) return { persons: [], titles: [], hasMore: false };
  const title = titleFilter(q);
  const [titles, persons] = await Promise.all([
    query(
      `SELECT ${summaryColumns},EXISTS(SELECT 1 FROM watches w WHERE w.media_id=m.id OR w.media_id IN (SELECT e.id FROM media e WHERE e.parent_id=m.id)) AS watched
       FROM media m ${summaryJoins} WHERE ${title.where} ORDER BY ${title.order} LIMIT 41`,
      [...title.values, title.exact],
    ),
    query(
      `SELECT n.name,count(DISTINCT m.id)::integer AS count,bool_or(n.role='actor') AS actor,bool_or(n.role='director') AS director
       FROM media m CROSS JOIN LATERAL (
         SELECT unnest(m.actors) AS name,'actor' AS role UNION ALL SELECT unnest(m.directors),'director'
       ) n
       WHERE m.kind IN ('movie','show') AND m.search_text LIKE $1 AND lower(n.name) LIKE $1
       GROUP BY n.name ORDER BY (lower(n.name)=$2) DESC,count(DISTINCT m.id) DESC,n.name LIMIT 12`,
      [escapeLike(q), q],
    ),
  ]);
  return { persons, titles: titles.slice(0, 40), hasMore: titles.length > 40 };
}

export async function appCards(params: URLSearchParams) {
  const id = params.get('id'),
    person = (params.get('person') || '').trim().slice(0, 200),
    q = normalize(params.get('q')),
    page = pageNumber(params.get('page'));
  if (id !== null) return { items: /^[1-9]\d{0,17}$/.test(id) ? await loadCards([id]) : [], hasMore: false };
  let rows: { id: string }[] = [];
  if (person)
    rows = await query<{ id: string }>(
      `SELECT m.id FROM media m WHERE m.kind IN ('movie','show') AND (m.actors @> ARRAY[$1]::text[] OR m.directors @> ARRAY[$1]::text[])
       ORDER BY m.year DESC NULLS LAST,m.title,m.id LIMIT ${PAGE + 1} OFFSET $2`,
      [person, page * PAGE],
    );
  else if (q.length >= 2) {
    const title = titleFilter(q);
    rows = await query<{ id: string }>(
      `SELECT m.id FROM media m WHERE ${title.where} ORDER BY ${title.order} LIMIT ${PAGE + 1} OFFSET $${title.values.length + 2}`,
      [...title.values, title.exact, page * PAGE],
    );
  }
  return { items: await loadCards(rows.slice(0, PAGE).map((r) => r.id)), hasMore: rows.length > PAGE };
}

type CardRow = { id: string; bucketlist: boolean; rumpel: boolean };
type ReviewRow = {
  card_id: string;
  id: string;
  body: string;
  comments: unknown[];
  reactions: Record<string, number>;
};

async function loadCards(ids: string[]) {
  if (!ids.length) return [];
  const [media, watches, reviews, seasons] = await Promise.all([
    query<CardRow>(
      `SELECT ${summaryColumns},m.runtime,m.genres,m.directors,m.actors[1:8] AS actors,m.summary
       FROM media m ${summaryJoins} WHERE m.id=ANY($1::bigint[])`,
      [ids],
    ),
    query(
      `${scope} SELECT card_id,watched_at,kind,season,episode,title,total FROM (
         SELECT s.card_id,w.watched_at,x.kind,x.season,x.episode,x.title,
           count(*) OVER (PARTITION BY s.card_id)::integer AS total,
           row_number() OVER (PARTITION BY s.card_id ORDER BY w.watched_at DESC NULLS LAST,w.id DESC) AS position
         FROM scope s JOIN watches w ON w.media_id=s.media_id JOIN media x ON x.id=s.media_id
       ) ranked WHERE position<=5 ORDER BY card_id,position`,
      [ids],
    ),
    query<ReviewRow>(
      `${scope} SELECT s.card_id,rv.id,rv.body,rv.spoiler,rv.is_public,rv.created_at,x.id AS media_id,x.kind,x.season,x.episode,
         COALESCE((SELECT json_object_agg(t.reaction,t.total) FROM (SELECT reaction,count(*) AS total FROM review_reactions WHERE review_id=rv.id GROUP BY reaction) t),'{}') AS reactions,
         COALESCE((SELECT json_agg(json_build_object('id',c.id::text,'name',a.name,'body',c.body,'status',c.status,'at',c.created_at) ORDER BY c.created_at,c.id)
           FROM review_comments c JOIN review_commenters a ON a.id=c.commenter_id WHERE c.review_id=rv.id AND c.status IN ('published','pending')),'[]') AS comments
       FROM scope s JOIN reviews rv ON rv.media_id=s.media_id JOIN media x ON x.id=s.media_id
       ORDER BY s.card_id,x.season NULLS FIRST,x.episode NULLS FIRST,rv.created_at DESC,rv.id DESC`,
      [ids],
    ),
    query(
      `SELECT m.parent_id AS card_id,m.season,r.rating FROM media m JOIN ratings r ON r.media_id=m.id
       WHERE m.kind='season' AND m.parent_id=ANY($1::bigint[]) ORDER BY m.season`,
      [ids],
    ),
  ]);
  const byId = new Map(media.map((m) => [m.id, m]));
  return ids.flatMap((id) => {
    const item = byId.get(id);
    if (!item) return [];
    const own = watches.filter((w) => w.card_id === id);
    return [
      {
        ...item,
        watch_count: own[0]?.total ?? 0,
        watches: own.map(({ watched_at, kind, season, episode, title }) => ({
          watched_at,
          kind,
          season,
          episode,
          title,
        })),
        reviews: reviews
          .filter((r) => r.card_id === id)
          .map(({ card_id: _, body, ...review }) => ({ ...review, body: decodeMentions(body).text })),
        season_ratings: seasons
          .filter((s) => s.card_id === id)
          .map(({ season, rating }) => ({ season, rating })),
      },
    ];
  });
}

// Comments and reactions that visitors left on reviews, newest first.
export async function appInteractions() {
  const items = await query(
    `SELECT i.type,i.key,i.at,i.name,i.body,i.status,i.reaction,rv.id AS review_id,m.id AS media_id,m.kind,m.title,m.season,m.episode,m.year,m.poster,p.title AS parent_title
     FROM (
       SELECT 'comment' AS type,'c'||c.id AS key,c.review_id,c.created_at AS at,a.name,left(c.body,400) AS body,c.status,NULL AS reaction
       FROM review_comments c JOIN review_commenters a ON a.id=c.commenter_id WHERE c.status IN ('published','pending')
       UNION ALL
       SELECT 'reaction','r'||review_id||'-'||(extract(epoch FROM updated_at)*1000000)::bigint,review_id,updated_at,NULL,NULL,NULL,reaction
       FROM review_reactions
     ) i JOIN reviews rv ON rv.id=i.review_id JOIN media m ON m.id=rv.media_id LEFT JOIN media p ON p.id=m.parent_id
     ORDER BY i.at DESC,i.key DESC LIMIT 60`,
  );
  return { items };
}
