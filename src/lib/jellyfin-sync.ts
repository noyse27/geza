import { pool, query } from './db';
import { logEvent } from './logging';
import { getSetting } from './settings';
import { saveJobResult, reportProgress } from './job-history';
import { ensurePlexId, ensurePlexMedia, findPlex, plexRequest, queueEnrich } from './plex';
import { getPlexRestoreContext, queuePlexRestore } from './plex-watch-restore';
import {
  PROVIDERS,
  findJellyfin,
  invalidateJellyfinLibrary,
  jellyfinAsPlexMetadata,
  jellyfinConfig,
  jellyfinEpisodes,
  jellyfinItemsById,
  jellyfinLibrary,
  markJellyfinPlayed,
  matchLibrary,
  requireJellyfinConfig,
  type JellyfinConfig,
  type JellyfinItem,
  type LibraryIndex,
} from './jellyfin';

/** A Jellyfin view that is already in Geza (e.g. from Plex) within this window is not added again. */
const SAME_VIEW_WINDOW = '15 minutes';

export type JellyfinJobPayload = {
  event: 'PlaybackStop' | 'UserDataSaved';
  itemId: string;
  manual: boolean;
  receivedAt: string;
  eventId: string;
};

const providerSubset = (ids: Record<string, unknown> | null | undefined) =>
  Object.fromEntries(
    PROVIDERS.filter((provider) => ids?.[provider]).map((provider) => [provider, String(ids![provider])]),
  );

/** Finds or creates the Geza title for a Jellyfin movie or episode. */
async function resolveJellyfinMedia(config: JellyfinConfig, item: JellyfinItem) {
  if (item.Type === 'Movie') {
    const id = await ensurePlexMedia(jellyfinAsPlexMetadata(item, 'movie'));
    return { id, kind: 'movie' as const };
  }
  if (!item.SeriesId) throw Error('Die Jellyfin-Episode gehört zu keiner Serie.');
  if (!Number.isInteger(item.ParentIndexNumber) || !Number.isInteger(item.IndexNumber))
    throw Error('Die Jellyfin-Episode hat keine Staffel- oder Episodennummer.');
  const [series] = await jellyfinItemsById(config, [item.SeriesId], 'webhook-series');
  if (!series) throw Error('Die Jellyfin-Serie konnte nicht geladen werden.');
  const parent = await ensurePlexMedia(jellyfinAsPlexMetadata(series, 'show'));
  const id = await ensurePlexMedia(jellyfinAsPlexMetadata(item, 'episode'), parent);
  await query('SELECT ensure_known_seasons($1)', [parent]);
  return { id, kind: 'episode' as const, parent };
}

/** Webhook job: a viewing in Jellyfin becomes a diary entry and, if enabled, a watched mark in Plex. */
export async function processJellyfin(payload: JellyfinJobPayload) {
  const config = await requireJellyfinConfig();
  const [item] = await jellyfinItemsById(config, [payload.itemId], 'webhook-item');
  if (!item) throw Error('Der Jellyfin-Titel wurde nicht gefunden (inzwischen gelöscht?).');
  if (item.Type !== 'Movie' && item.Type !== 'Episode') return;
  let title = item.Name || 'Jellyfin-Titel';
  try {
    const media = await resolveJellyfinMedia(config, item);
    title = item.Type === 'Episode' ? `${item.SeriesName || title}: ${title}` : title;
    // A manual mark only counts when Geza does not know the title as seen yet. This also stops the
    // echo of a watched mark that Geza itself pushed to Jellyfin from becoming a second viewing.
    const inserted = await query(
      `INSERT INTO watches(media_id,source,source_id,watched_at,time_estimated)
       SELECT $1,'jellyfin',$2,$3,false
       WHERE NOT EXISTS(SELECT 1 FROM watches WHERE media_id=$1 AND (
           $4::boolean OR watched_at BETWEEN $3::timestamptz-interval '${SAME_VIEW_WINDOW}'
                                         AND $3::timestamptz+interval '${SAME_VIEW_WINDOW}'))
       ON CONFLICT(source,source_id) DO NOTHING RETURNING id`,
      [media.id, `${config.userId}:${payload.itemId}:${payload.eventId}`, payload.receivedAt, payload.manual],
    );
    if (media.kind === 'episode' && media.parent)
      await query('SELECT refresh_season_completions($1)', [[media.parent]]);
    await queueEnrich(media.id);
    if (!inserted.length) {
      await saveJobResult({
        mediaId: media.id,
        title,
        outcome: 'checked',
        reason: payload.manual
          ? 'Titel ist in Geza bereits als gesehen bekannt; keine neue Sichtung angelegt.'
          : 'Sichtung ist in Geza bereits vorhanden.',
      });
      return;
    }
    await saveJobResult({
      mediaId: media.id,
      title,
      outcome: 'new',
      reason: payload.manual
        ? 'Als gesehen markierter Titel aus Jellyfin übernommen.'
        : 'Sichtung aus Jellyfin übernommen.',
    });
    // The viewing is saved; a failing Plex update must not undo it or repeat the job.
    await forwardWatchedToPlex(media.id).catch((error) =>
      logEvent('warn', 'jellyfin', 'Gesehen-Status konnte nicht an Plex weitergegeben werden', {
        mediaId: media.id,
        error,
      }),
    );
  } catch (error) {
    if (!(error as { matchDetails?: unknown }).matchDetails)
      await saveJobResult({
        title,
        outcome: 'failed',
        reason: `Jellyfin-Sichtung konnte nicht übernommen werden: ${(error as Error).message}`,
      });
    throw error;
  }
}

type Target = {
  id: string;
  kind: 'movie' | 'episode';
  title: string;
  ids: Record<string, string> | null;
  season: number | null;
  episode: number | null;
  show_id: string | null;
  show_title: string | null;
  show_ids: Record<string, string> | null;
  watched_at: string | null;
};

/** Movies and episodes Geza regards as seen: diary entries, but also Trakt/Plex "watched" flags. */
async function seenTargets(mediaId?: string) {
  return query<Target>(
    `SELECT m.id,m.kind,m.title,m.ids,m.season,m.episode,
            s.id AS show_id,s.title AS show_title,s.ids AS show_ids,
            (SELECT max(w.watched_at) FROM watches w WHERE w.media_id=m.id) AS watched_at
     FROM media m
     LEFT JOIN media p ON p.id=m.parent_id
     LEFT JOIN media s ON s.id=CASE WHEN p.kind='show' THEN p.id ELSE p.parent_id END
     WHERE m.kind IN ('movie','episode')
       AND (EXISTS(SELECT 1 FROM watches w WHERE w.media_id=m.id)
            OR cardinality(m.seen_sources)>0 OR m.plex_watched IS TRUE)
       AND ($1::bigint IS NULL OR m.id=$1)
     ORDER BY s.id NULLS FIRST,m.season,m.episode,m.id`,
    [mediaId ?? null],
  );
}

type Located = { id: string; played: boolean };
type Context = { index?: LibraryIndex; episodes: Map<string, Map<string, Located[]>> };

/** All Jellyfin items that correspond to a Geza movie or episode. */
async function locate(config: JellyfinConfig, target: Target, context: Context): Promise<Located[]> {
  if (target.kind === 'movie') {
    const ids = providerSubset(target.ids);
    return context.index
      ? matchLibrary(context.index, 'movie', ids)
      : await findJellyfin(config, 'movie', ids);
  }
  if (!target.show_id || target.season == null || target.episode == null) return [];
  const ids = providerSubset(target.show_ids);
  const series = context.index
    ? matchLibrary(context.index, 'series', ids)
    : await findJellyfin(config, 'series', ids);
  const found: Located[] = [];
  for (const entry of series) {
    let episodes = context.episodes.get(entry.id);
    if (!episodes) {
      episodes = new Map();
      for (const item of await jellyfinEpisodes(config, entry.id)) {
        if (!Number.isInteger(item.ParentIndexNumber) || !Number.isInteger(item.IndexNumber)) continue;
        const key = `${item.ParentIndexNumber}:${item.IndexNumber}`;
        episodes.set(key, [...(episodes.get(key) || []), { id: item.Id, played: !!item.UserData?.Played }]);
      }
      context.episodes.set(entry.id, episodes);
    }
    found.push(...(episodes.get(`${target.season}:${target.episode}`) || []));
  }
  return found;
}

export async function jellyfinPushEnabled() {
  return (await getSetting('JELLYFIN_PUSH_WATCHED')) === '1' && !!(await jellyfinConfig());
}

/** Plex → Jellyfin: queues a watched mark for a title that has just been seen in Geza. */
export async function queueJellyfinPush(mediaId: string) {
  try {
    if (!(await jellyfinPushEnabled())) return;
    await query(
      `INSERT INTO jobs(kind,dedupe_key,payload) VALUES('jellyfin-push',$1,$2)
       ON CONFLICT(dedupe_key) DO UPDATE SET status='pending',payload=excluded.payload,available_at=now(),attempts=0,error=NULL
       WHERE jobs.status IN ('done','failed')`,
      [`jellyfin-push:${mediaId}`, JSON.stringify({ mediaId })],
    );
  } catch (error) {
    // The viewing itself is already saved; the nightly comparison can catch up.
    await logEvent('warn', 'jellyfin', 'Weitergabe an Jellyfin konnte nicht eingeplant werden', {
      mediaId,
      error,
    });
  }
}

export async function processJellyfinPush(payload: { mediaId: string }) {
  if (!(await jellyfinPushEnabled())) return;
  const config = await requireJellyfinConfig();
  const [target] = await seenTargets(payload.mediaId);
  if (!target) return;
  const located = await locate(config, target, { episodes: new Map() });
  if (!located.length) {
    await logEvent('info', 'jellyfin', 'Titel in Jellyfin nicht gefunden; nichts zu übertragen', {
      mediaId: target.id,
      title: target.title,
    });
    return;
  }
  // The cached library knows the watched state only as of its last load; ask the server again.
  const fresh = new Map(
    (
      await jellyfinItemsById(
        config,
        located.map((entry) => entry.id),
        'push-state',
      )
    ).map((item) => [item.Id, !!item.UserData?.Played]),
  );
  for (const entry of located) {
    if (fresh.get(entry.id) ?? entry.played) continue;
    await markJellyfinPlayed(config, entry.id, target.watched_at ?? undefined);
    await logEvent('info', 'jellyfin', 'Gesehen-Status an Jellyfin übertragen', {
      mediaId: target.id,
      title: target.title,
    });
  }
}

/** Brings Jellyfin to Geza's state: everything Geza knows as seen is marked as watched there. */
export async function processJellyfinSync() {
  const config = await requireJellyfinConfig();
  invalidateJellyfinLibrary();
  await reportProgress('Jellyfin-Bibliothek lesen', 0, undefined, true);
  const context: Context = { index: await jellyfinLibrary(config), episodes: new Map() };
  const targets = await seenTargets();
  const stats = { checked: 0, marked: 0, alreadyWatched: 0, notInJellyfin: 0, failed: 0 };
  let consecutiveFailures = 0;
  const samples = { failed: 0, missing: 0 };
  for (const target of targets) {
    const label =
      target.kind === 'episode'
        ? `${target.show_title || 'Serie'} S${target.season ?? '?'}E${target.episode ?? '?'}`
        : target.title;
    try {
      const located = await locate(config, target, context);
      if (!located.length) {
        stats.notInJellyfin++;
        if (samples.missing++ < 50)
          await saveJobResult({
            mediaId: target.id,
            title: label,
            outcome: 'skipped',
            reason: 'In Jellyfin nicht gefunden (Provider-IDs oder Staffel/Episode passen nicht).',
          });
      }
      for (const entry of located) {
        if (entry.played) {
          stats.alreadyWatched++;
          continue;
        }
        await markJellyfinPlayed(config, entry.id, target.watched_at ?? undefined);
        entry.played = true;
        stats.marked++;
      }
      consecutiveFailures = 0;
    } catch (error) {
      stats.failed++;
      consecutiveFailures++;
      if (samples.failed++ < 50)
        await saveJobResult({
          mediaId: target.id,
          title: label,
          outcome: 'failed',
          reason: `Gesehen-Status konnte nicht übertragen werden: ${(error as Error).message}`,
        });
      // A dead connection would otherwise run through every remaining title.
      if (consecutiveFailures >= 10)
        throw Error(
          `Jellyfin-Abgleich abgebrochen: zehn Fehler in Folge. Letzter Fehler: ${(error as Error).message}`,
        );
    }
    stats.checked++;
    await reportProgress('Titel abgleichen', stats.checked, targets.length);
  }
  await saveJobResult({
    title: 'Jellyfin-Abgleich',
    outcome: 'checked',
    reason: `${stats.marked} als gesehen markiert, ${stats.alreadyWatched} waren schon gesehen, ${stats.notInJellyfin} nicht in Jellyfin gefunden, ${stats.failed} Fehler.`,
  });
  await logEvent('info', 'jellyfin', 'Jellyfin-Abgleich abgeschlossen', { ...stats, total: targets.length });
}

export async function requestJellyfinSync() {
  await requireJellyfinConfig();
  await query(
    `INSERT INTO jobs(kind,dedupe_key,payload) VALUES('jellyfin-sync','jellyfin-sync','{}')
     ON CONFLICT(dedupe_key) DO UPDATE SET status='pending',available_at=now(),attempts=0,error=NULL
     WHERE jobs.status<>'running'`,
  );
}

/**
 * Jellyfin → Plex: queues the existing watched-restore job for the Plex item behind a Geza title.
 * Needs "Gesehen-Status aus Geza in Plex wiederherstellen"; without it nothing is sent to Plex.
 */
export async function forwardWatchedToPlex(mediaId: string) {
  const context = await getPlexRestoreContext();
  if (!context) return false;
  const [media] = await query<Target>(
    `SELECT m.id,m.kind,m.title,m.ids,m.season,m.episode,s.id AS show_id,s.title AS show_title,s.ids AS show_ids,
            NULL AS watched_at
     FROM media m LEFT JOIN media p ON p.id=m.parent_id
     LEFT JOIN media s ON s.id=CASE WHEN p.kind='show' THEN p.id ELSE p.parent_id END
     WHERE m.id=$1 AND m.kind IN ('movie','episode')`,
    [mediaId],
  );
  if (!media) return false;
  const purpose = 'jellyfin-forward';
  let item: Record<string, any> | null = null;
  if (media.kind === 'movie') {
    const ids = await ensurePlexId(media.id, media.ids, 'movie', purpose);
    item = await findPlex(ids, 'movie', purpose);
  } else {
    if (media.ids?.plex) item = await findPlex(media.ids, 'episode', purpose);
    if (!item && media.show_id && media.season != null && media.episode != null) {
      const showIds = await ensurePlexId(media.show_id, media.show_ids, 'show', purpose);
      const show = await findPlex(showIds, 'show', purpose);
      if (show?.ratingKey) {
        const leaves = await plexRequest(
          `/library/metadata/${encodeURIComponent(String(show.ratingKey))}/allLeaves?includeGuids=1`,
          { purpose },
        );
        item =
          (leaves?.MediaContainer?.Metadata || []).find(
            (leaf: Record<string, any>) =>
              leaf.type === 'episode' && leaf.parentIndex === media.season && leaf.index === media.episode,
          ) || null;
      }
    }
  }
  if (!item) {
    await logEvent('info', 'jellyfin', 'Titel in Plex nicht gefunden; Gesehen-Status nicht weitergegeben', {
      mediaId,
    });
    return false;
  }
  const client = await pool.connect();
  try {
    return await queuePlexRestore(client, context, mediaId, item);
  } finally {
    client.release();
  }
}
