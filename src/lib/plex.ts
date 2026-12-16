import { isDemo } from './demo-mode';
import { loggedFetch, logEvent } from './logging';
import { query } from './db';
import { getSetting } from './settings';
import { watchedTime } from './security';
import { recordFeedEntrySafely } from './feed';
import type { PoolClient } from 'pg';
import { saveJobResult } from './job-history';
import { decidedPlexMedia, plexServerScope } from './plex-decisions';
import { diagnosticState } from './diagnostics';
type PlexMetadata = Record<string, any>;
const PLEX_DEFAULT_CONTAINER_SIZE = 2000;
export function selectPlexMatch(matches: PlexMetadata[], ids: Record<string, string>) {
  const consistent = matches.filter((r) =>
    Object.entries(ids).every(
      ([key, value]) => key === 'plex' || r.ids?.[key] == null || String(r.ids[key]) === value,
    ),
  );
  const strong = consistent.filter((r) =>
    Object.entries(ids).some(([key, value]) => key !== 'plex' && String(r.ids?.[key]) === value),
  );
  // A shared legacy Plex GUID alone must not outweigh a unique matching TMDB/TVDB/IMDb identity.
  const candidates = strong.length ? strong : consistent;
  if (matches.length && candidates.length !== 1)
    throw Error('Mehrdeutige oder widersprüchliche Provider-IDs: manuelle Zuordnung erforderlich');
  return candidates[0];
}
export function plexIds(m: PlexMetadata) {
  return Object.fromEntries(
    Object.entries(plexIdValues(m)).map(([key, values]) => [key, values[values.length - 1]]),
  );
}
export function plexIdValues(m: PlexMetadata) {
  const ids: Record<string, string[]> = {};
  const guids = [m.guid, ...(m.Guid || []).map((g: { id: string }) => g.id)].filter(Boolean);
  for (const guid of guids) {
    const normalized = String(guid)
      .replace(
        /^com\.plexapp\.agents\.(imdb|themoviedb|thetvdb):\/\//,
        (_, agent) =>
          `${({ imdb: 'imdb', themoviedb: 'tmdb', thetvdb: 'tvdb' } as Record<string, string>)[agent]}://`,
      )
      .replace(/^tv\.plex\.agents\.nfo\.(?:movie|tv):\/\/(?:movie|show)\/(imdb|tmdb|tvdb)_/, '$1://');
    const match = normalized.match(
      /^(imdb|tmdb|tvdb|plex):\/\/(?:movie\/|show\/|episode\/|season\/)?([^?]+)/,
    );
    if (match) ids[match[1]] = [...new Set([...(ids[match[1]] || []), match[2]])];
  }
  return ids;
}
export async function plexRequest(
  path: string,
  options: {
    emptyResponse?: boolean;
    connection?: { url: string; token: string };
    purpose?: string;
    clientId?: string;
  } = {},
) {
  if (isDemo()) throw Error('Externe Anfragen sind im Demomodus deaktiviert.');
  const base = options.connection?.url ?? (await getSetting('PLEX_URL')),
    token = options.connection?.token ?? (await getSetting('PLEX_TOKEN'));
  if (!base || !token) return null;
  const url = new URL(path, base);
  if (url.origin !== new URL(base).origin) throw Error('Ungültiger Plex-Pfad');
  // Plex warns that requests without X-Plex-Container-Size will be rejected with HTTP 400.
  // Paged callers pass start/size as query parameters; mirror them, otherwise use a generous cap.
  const explicitSize = url.searchParams.get('X-Plex-Container-Size');
  const containerSize = explicitSize || String(PLEX_DEFAULT_CONTAINER_SIZE);
  const containerStart = url.searchParams.get('X-Plex-Container-Start') || '0';
  const diagnostics = await diagnosticState();
  const r = await loggedFetch(
    'Plex',
    url.toString(),
    {
      cache: 'no-store',
      headers: {
        'X-Plex-Token': token,
        Accept: 'application/json',
        'X-Plex-Container-Start': containerStart,
        'X-Plex-Container-Size': containerSize,
      },
      signal: AbortSignal.timeout(12000),
      redirect: 'error',
    },
    diagnostics.enabled
      ? {
          diagnostic: true,
          purpose: options.purpose || 'unspecified',
          ...(options.clientId ? { clientId: options.clientId } : {}),
        }
      : {},
  );
  if (!r.ok) throw Error(`Plex HTTP ${r.status}`);
  if (options.emptyResponse) {
    await r.text();
    return true;
  }
  const data = await r.json();
  const container = data?.MediaContainer;
  const total = Number(container?.totalSize);
  const received = (container?.Metadata?.length || 0) + (container?.Directory?.length || 0);
  // Without explicit paging the default cap must never silently truncate a list.
  if (!explicitSize && Number.isFinite(total) && total > received && received >= PLEX_DEFAULT_CONTAINER_SIZE)
    throw Error(`Plex-Antwort unvollständig: ${received} von ${total} Einträgen`);
  return data;
}
export async function findPlex(ids: Record<string, unknown>, kind: string, purpose = 'media-lookup') {
  if (!ids.plex) return null;
  const data = await plexRequest(`/library/all?guid=${encodeURIComponent(`plex://${kind}/${ids.plex}`)}`, {
    purpose,
  });
  return data?.MediaContainer?.Metadata?.[0] || null;
}
/**
 * Manually created titles carry IMDb/TMDB/TVDB IDs but no Plex GUID. Look the title up in the
 * Plex libraries by those provider IDs and store the Plex GUID once it is unambiguous.
 */
export async function ensurePlexId(
  mediaId: string,
  ids: Record<string, string> | null | undefined,
  kind: string,
  purpose = 'plex-link',
): Promise<Record<string, string>> {
  const current = ids || {};
  if (current.plex) return current;
  if (!['movie', 'show'].includes(kind)) throw Error('Kein Plex-Verweis für diesen Titel vorhanden.');
  const keys = ['imdb', 'tmdb', 'tvdb'].filter((key) => current[key]);
  if (!keys.length)
    throw Error('Kein Plex-Verweis für diesen Titel vorhanden und keine IMDb-/TMDB-/TVDB-ID zum Nachschlagen.');
  const sections = (await plexRequest('/library/sections', { purpose }))?.MediaContainer?.Directory;
  if (!Array.isArray(sections)) throw Error('Plex-Bibliotheken konnten nicht gelesen werden.');
  const found = new Set<string>();
  const collect = (items: PlexMetadata[]) => {
    for (const item of items) {
      const values = plexIdValues(item);
      const has = (key: string) => (values[key] || []).includes(String(current[key]));
      if (keys.some(has) && keys.every((key) => !values[key] || has(key)))
        for (const plex of values.plex || []) found.add(plex);
    }
  };
  const libraries = sections.filter((s: PlexMetadata) => s.type === kind);
  const base = (key: string) =>
    `/library/sections/${encodeURIComponent(key)}/all?includeGuids=1&type=${kind === 'movie' ? 1 : 2}`;
  // Fast path: Plex's title filter keeps the response small even for large libraries.
  const [row] = await query<{ title: string; original_title: string }>(
    'SELECT title,original_title FROM media WHERE id=$1',
    [mediaId],
  );
  const titles = [...new Set([row?.title, row?.original_title].map((t) => t?.trim()).filter(Boolean))];
  for (const section of libraries)
    for (const title of titles as string[])
      collect(
        (await plexRequest(`${base(section.key)}&title=${encodeURIComponent(title)}`, { purpose }))
          ?.MediaContainer?.Metadata || [],
      );
  // Fallback for titles named differently in Plex: read the library page by page, since a
  // single request with GUIDs for the whole library can exceed the request timeout.
  const pageSize = 200;
  if (!found.size)
    for (const section of libraries)
      for (let offset = 0; ; offset += pageSize) {
        const container = (
          await plexRequest(
            `${base(section.key)}&X-Plex-Container-Start=${offset}&X-Plex-Container-Size=${pageSize}`,
            { purpose },
          )
        )?.MediaContainer;
        const items: PlexMetadata[] = container?.Metadata || [];
        collect(items);
        const total = Number(container?.totalSize);
        if (items.length < pageSize || (Number.isFinite(total) && offset + items.length >= total)) break;
      }
  if (!found.size) throw Error('Titel mit diesen IMDb-/TMDB-/TVDB-IDs in Plex nicht gefunden.');
  if (found.size > 1) throw Error('Mehrere Plex-Titel passen zu diesen IDs: manuelle Zuordnung erforderlich.');
  const [plex] = found;
  const [other] = await query<{ id: string; title: string }>(
    "SELECT id,title FROM media WHERE kind=$1 AND ids->>'plex'=$2 AND id<>$3 LIMIT 1",
    [kind, plex, mediaId],
  );
  if (other)
    throw Error(
      `Der passende Plex-Titel ist bereits mit „${other.title}“ (ID ${other.id}) verknüpft. Bitte die Dubletten zusammenführen.`,
    );
  const [updated] = await query<{ ids: Record<string, string> }>(
    "UPDATE media SET ids=ids||jsonb_build_object('plex',$2::text) WHERE id=$1 RETURNING ids",
    [mediaId, plex],
  );
  await logEvent('info', 'plex', 'Plex-Verweis über Provider-IDs ergänzt', { mediaId, plex, keys });
  return updated?.ids || { ...current, plex };
}
const reviewQuery = `query GetReview($metadataID: ID!) {
  metadataReviewV2(metadata: { id: $metadataID }) {
    ... on ActivityReview { rating hasSpoilers message status }
    ... on ActivityWatchReview { rating hasSpoilers message status }
  }
}`;
export async function fetchPlexReview(metadataID: string) {
  const token = await getSetting('PLEX_TOKEN');
  if (!token) return null;
  const diagnostics = await diagnosticState();
  const r = await loggedFetch(
    'Plex Community',
    'https://community.plex.tv/api',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Plex-Token': token },
      body: JSON.stringify({ operationName: 'GetReview', query: reviewQuery, variables: { metadataID } }),
      signal: AbortSignal.timeout(12000),
    },
    diagnostics.enabled ? { diagnostic: true, purpose: 'review-sync' } : {},
  );
  if (!r.ok) throw Error(`Plex Community HTTP ${r.status}`);
  const data = await r.json();
  if (data.errors) throw Error(data.errors[0]?.message || 'Plex Community GraphQL-Fehler');
  return data.data?.metadataReviewV2 || null;
}
export async function syncPlexReview(mediaId: string, plexId: string | undefined) {
  if (!plexId) return;
  const review = await fetchPlexReview(plexId);
  if (review?.message)
    await query(
      `INSERT INTO reviews(media_id,source,source_id,body,spoiler,updated_at)
       SELECT $1,'plex',$2,$3,$4,now()
       WHERE NOT EXISTS(SELECT 1 FROM reviews WHERE media_id=$1 AND NOT(source='plex' AND source_id=$2))
       ON CONFLICT(source,source_id) DO UPDATE SET body=excluded.body,spoiler=excluded.spoiler,updated_at=now()`,
      [mediaId, plexId, review.message, !!review.hasSpoilers],
    );
  else await query(`DELETE FROM reviews WHERE source='plex' AND source_id=$1`, [plexId]);
}
export async function processPlexReviewSync(payload: { mediaId: string }) {
  const [media] = await query<{ ids: Record<string, string> }>('SELECT ids FROM media WHERE id=$1', [
    payload.mediaId,
  ]);
  await syncPlexReview(payload.mediaId, media?.ids?.plex);
}
export async function ensurePlexMedia(
  m: PlexMetadata,
  parentId?: string,
  client?: PoolClient,
  serverScope?: string,
): Promise<string> {
  const run = client
    ? async (sql: string, values: unknown[] = []) => (await client.query(sql, values)).rows
    : query;
  const kind = m.type;
  if (!['movie', 'show', 'season', 'episode'].includes(kind)) throw Error('Nicht unterstützter Medientyp');
  const rawValues = plexIdValues(m);
  // Plex season payloads often repeat show-level IMDb/TMDB/TVDB GUIDs. Those
  // identify the parent show, not the season. The season is canonicalized by
  // parent + number; only its own Plex GUID may be attached to it.
  const values =
    kind === 'season' && parentId ? { ...(rawValues.plex ? { plex: rawValues.plex } : {}) } : rawValues;
  const ids = Object.fromEntries(Object.entries(values).map(([key, list]) => [key, list[list.length - 1]]));
  const decision = await decidedPlexMedia(m, client, serverScope);
  if (decision) {
    // Explicit selection keeps the canonical provider IDs, including intentionally absent IDs.
    if (parentId && decision.parent_id && String(decision.parent_id) !== String(parentId)) {
      const ancestor = await run("SELECT 1 FROM media WHERE id=$1 AND kind='season' AND parent_id=$2", [
        decision.parent_id,
        parentId,
      ]);
      if (!ancestor.length)
        throw Object.assign(Error('Gespeicherte Plex-Zuordnung gehört zu einem anderen Elterntitel.'), {
          matchDetails: {
            title: m.title,
            providerIds: ids,
            matches: [decision],
            ratingKey: m.ratingKey,
            guid: m.guid,
            serverId: serverScope ?? (await plexServerScope()),
            type: kind,
          },
        });
    }
    return String(decision.id);
  }
  const structural = parentId && ['season', 'episode'].includes(kind);
  const season = kind === 'season' ? m.index : m.parentIndex;
  if (!Object.keys(ids).length && !structural)
    throw Object.assign(Error('Keine verlässliche Medien-ID im Plex-Ereignis'), {
      matchDetails: {
        title: m.title,
        providerIds: ids,
        matches: [],
        ratingKey: m.ratingKey,
        guid: m.guid,
        serverId: serverScope ?? (await plexServerScope()),
        type: kind,
        missingIds: true,
      },
    });
  if (structural && (!Number.isInteger(season) || season < 0)) throw Error('Ungültige Staffelnummer');
  const providerKeys = ['plex', 'imdb', 'tmdb', 'tvdb'].filter((key) => ids[key]);
  let matches = providerKeys.length
    ? await run(
        `SELECT id,title,year,kind,ids,parent_id,season,episode FROM media WHERE kind=$1 AND (${providerKeys.map((key, i) => `(ids ? '${key}' AND ids->>'${key}'=ANY($${i + 2}::text[]))`).join(' OR ')}) ORDER BY id`,
        [kind, ...providerKeys.map((key) => values[key])],
      )
    : [];
  if (structural) {
    const siblings = await run(
      `SELECT id,ids FROM media WHERE kind=$1 AND
      (parent_id=$2 OR ($1='episode' AND parent_id IN (SELECT id FROM media WHERE kind='season' AND parent_id=$2))) AND season=$3
      AND ($1='season' OR episode=$4)`,
      [kind, parentId, season, m.index ?? null],
    );
    for (const sibling of siblings) if (!matches.some((r) => r.id === sibling.id)) matches.push(sibling);
  }
  try {
    if (Object.values(values).some((v) => v.length > 1)) throw Error('Mehrere IDs desselben Anbieters');
    const selected = selectPlexMatch(matches, ids);
    matches = selected ? [selected] : [];
  } catch {
    await logEvent('error', 'plex', 'Medienzuordnung wegen widersprüchlicher Provider-IDs abgebrochen', {
      type: kind,
      title: m.title,
      providerIds: ids,
      providerIdValues: values,
      ratingKey: m.ratingKey,
      guid: m.guid,
      serverId: serverScope ?? (await plexServerScope()),
      parentId,
      season: m.parentIndex,
      episode: m.index,
      matchCount: matches.length,
      matches,
    });
    throw Object.assign(Error('Mehrdeutige Provider-IDs: manuelle Zuordnung erforderlich'), {
      matchDetails: {
        title: m.title,
        providerIds: ids,
        providerIdValues: values,
        matches,
        ratingKey: m.ratingKey,
        guid: m.guid,
        serverId: serverScope ?? (await plexServerScope()),
        type: kind,
      },
    });
  }
  if (matches.length) {
    await run(
      'UPDATE media SET ids=ids||$1::jsonb,parent_id=COALESCE(parent_id,$2) WHERE id=$3 AND (ids IS DISTINCT FROM ids||$1::jsonb OR (parent_id IS NULL AND $2::bigint IS NOT NULL))',
      [JSON.stringify(ids), parentId || null, matches[0].id],
    );
    return matches[0].id;
  }
  return (
    await run(
      `INSERT INTO media(kind,title,year,ids,parent_id,season,episode) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [
        kind,
        m.title || 'Unbekannter Titel',
        m.year || null,
        JSON.stringify(ids),
        parentId || null,
        season ?? null,
        kind === 'episode' ? m.index : null,
      ],
    )
  )[0].id;
}
export async function processPlex(payload: {
  event: string;
  metadata: PlexMetadata;
  receivedAt: string;
  eventId: string;
  playback?: boolean;
}) {
  if (payload.event === 'library.new') {
    const { getPlexRestoreContext } = await import('./plex-watch-restore');
    const sections = (await getSetting('PLEX_SCAN_SECTIONS')).split(',').filter(Boolean);
    if (sections.length === 1 && sections[0] === 'none') return;
    const section = payload.metadata.librarySectionID;
    if (sections.length && section != null && !sections.includes(String(section))) return;
    if ((await getSetting('PLEX_SCAN_ENABLED')) !== '0' || (await getPlexRestoreContext())) {
      const { requestPlexScan } = await import('./plex-jobs');
      await requestPlexScan();
    }
    return;
  }
  if (payload.event === 'media.scrobble' && payload.playback === false) {
    const { isPlexRestoreEcho } = await import('./plex-watch-restore');
    if (await isPlexRestoreEcho(payload.metadata, payload.receivedAt)) return;
  }
  const { id, m, parent } = await resolvePlexMetadata(payload.metadata);

  if (payload.event === 'media.scrobble') {
    const at =
      typeof m.lastViewedAt === 'number' ? watchedTime(new Date(m.lastViewedAt * 1000).toISOString()) : null;
    const inserted = await query(
      `INSERT INTO watches(media_id,source,source_id,watched_at,time_estimated) VALUES($1,'plex',$2,$3,$4) ON CONFLICT(source,source_id) DO NOTHING RETURNING id`,
      [id, payload.eventId, at || payload.receivedAt, !at],
    );
    if (m.type === 'episode' && parent) await query('SELECT refresh_season_completions($1)', [[parent]]);
    if (inserted.length) {
      // Dynamic import: jellyfin-sync itself builds on this module.
      const { queueJellyfinPush } = await import('./jellyfin-sync');
      await queueJellyfinPush(id);
    }
  } else if (payload.event === 'media.rate') {
    await syncPlexUserRating(id, m.userRating, payload.receivedAt, true);
    await syncPlexReview(id, plexIds(m).plex).catch((e) =>
      logEvent('warn', 'plex', 'Bewertung gespeichert, Review konnte nicht synchronisiert werden', {
        mediaId: id,
        error: e,
      }),
    );
    await recordFeedEntrySafely(id);
  }
  await queueEnrich(id);
  await saveJobResult({
    mediaId: id,
    title: m.title || 'Plex-Titel',
    outcome: 'checked',
    reason:
      payload.event === 'media.scrobble'
        ? 'Anschauereignis übernommen oder bereits vorhanden.'
        : payload.event === 'media.rate'
          ? 'Bewertungsereignis verarbeitet.'
          : 'Plex-Ereignis verarbeitet.',
  });
}

export async function queueEnrich(id: string) {
  await query(
    `INSERT INTO jobs(kind,dedupe_key,payload) VALUES('enrich',$1,$2) ON CONFLICT(dedupe_key) DO UPDATE SET status='pending',available_at=now(),attempts=0 WHERE jobs.status IN ('done','failed')`,
    ['enrich:' + id, JSON.stringify({ mediaId: id })],
  );
}

/**
 * Loads current Plex metadata for a webhook or history item, creates or finds the Geza title
 * (including show/season parents) and refreshes Plex-provided metadata and ratings.
 */
export async function resolvePlexMetadata(metadata: PlexMetadata) {
  let m = metadata;
  if (m.ratingKey) {
    const data = await plexRequest(
      `/library/metadata/${encodeURIComponent(String(m.ratingKey))}?includeGuids=1`,
      { purpose: 'webhook-metadata' },
    );
    if (data?.MediaContainer?.Metadata?.[0]) m = { ...m, ...data.MediaContainer.Metadata[0] };
  }
  let parent: string | undefined;
  if (m.type === 'season' && m.parentRatingKey) {
    const p = await plexRequest(
      `/library/metadata/${encodeURIComponent(String(m.parentRatingKey))}?includeGuids=1`,
      { purpose: 'webhook-parent-metadata' },
    );
    const show = p?.MediaContainer?.Metadata?.find(
      (item: PlexMetadata) => item.type === 'show' && String(item.ratingKey) === String(m.parentRatingKey),
    );
    if (!show) throw Error('Plex-Serienmetadaten für die Staffel fehlen.');
    parent = await ensurePlexMedia(show);
  }
  if (m.type === 'episode' && m.grandparentRatingKey) {
    const p = await plexRequest(
      `/library/metadata/${encodeURIComponent(String(m.grandparentRatingKey))}?includeGuids=1`,
      { purpose: 'webhook-parent-metadata' },
    );
    if (p?.MediaContainer?.Metadata?.[0]) parent = await ensurePlexMedia(p.MediaContainer.Metadata[0]);
  }
  const id = await ensurePlexMedia(m, parent);
  if (parent && m.type === 'episode') await query('SELECT ensure_known_seasons($1)', [parent]);
  const { savePlexRatings } = await import('./provider-ratings');
  await savePlexRatings(id, m, plexIds(m));
  const { mergeMetadata, fromPlex } = await import('./providers');
  await mergeMetadata(id, fromPlex(m));
  return { id, m, parent };
}

export async function syncPlexUserRating(
  mediaId: string,
  value: unknown,
  receivedAt: string,
  event = false,
  client?: PoolClient,
) {
  if (value === undefined) {
    if (event) throw Error('Plex liefert keine persönliche Bewertung; Serverzugriff prüfen.');
    return;
  }
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 10) throw Error('Unbekannte Plex-Bewertungsskala');
  const run = client
    ? async (sql: string, values: unknown[]) => client.query(sql, values)
    : async (sql: string, values: unknown[]) => query(sql, values);
  if (n === 0)
    await run(`DELETE FROM ratings WHERE media_id=$1 AND ${event ? '' : "source='plex' AND "}rated_at<=$2`, [
      mediaId,
      receivedAt,
    ]);
  else
    await run(
      `INSERT INTO ratings(media_id,rating,rated_at,source) VALUES($1,$2,$3,'plex')
       ON CONFLICT(media_id) DO UPDATE SET rating=excluded.rating,rated_at=excluded.rated_at,source='plex'
       WHERE ${event ? '' : "ratings.source='plex' AND "}ratings.rated_at<=excluded.rated_at`,
      [mediaId, Math.round(n), receivedAt],
    );
}
