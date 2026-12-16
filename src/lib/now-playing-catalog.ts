import { plexIds, plexRequest } from './plex';
import { query } from './db';
import { jellyfinItemsById, jellyfinProviderIds, type JellyfinConfig, type JellyfinItem } from './jellyfin';

type Match = { id: string; poster: string | null };
async function find(kind: string, ids: Record<string, string>): Promise<Match[]> {
  if (!Object.keys(ids).length) return [];
  return query<Match>(
    `SELECT m.id,COALESCE(NULLIF(m.poster,''),NULLIF(p.poster,'')) AS poster FROM media m
     LEFT JOIN media p ON p.id=m.parent_id WHERE m.kind=$1 AND
     EXISTS(SELECT 1 FROM jsonb_each_text($2::jsonb) x WHERE m.ids->>x.key=x.value) LIMIT 2`,
    [kind, JSON.stringify(ids)],
  );
}

export async function nowPlayingCatalog(
  raw: Record<string, any>,
  dependencies = { find, request: plexRequest },
): Promise<Match | null> {
  const ids = plexIds(raw);
  let matches = await dependencies.find(raw.type, ids);
  // Session metadata can omit the external IDs used by a Trakt-imported catalog.
  // Only resolve through a numeric library key, never through an arbitrary session URL.
  if (!matches.length && /^\d+$/.test(String(raw.ratingKey ?? ''))) {
    try {
      const data = await dependencies.request(`/library/metadata/${raw.ratingKey}?includeGuids=1`);
      const metadata = data?.MediaContainer?.Metadata?.find(
        (entry: Record<string, any>) =>
          String(entry.ratingKey) === String(raw.ratingKey) && entry.type === raw.type,
      );
      if (metadata) {
        matches = await dependencies.find(raw.type, { ...ids, ...plexIds(metadata) });
      }
    } catch {
      // An optional cover lookup must not hide an otherwise valid playback session.
      return null;
    }
  }
  return matches.length === 1 ? matches[0] : null;
}

type JellyfinMatchDependencies = {
  find: (kind: string, ids: Record<string, string>) => Promise<Match[]>;
  findEpisode: (showIds: Record<string, string>, season: number, episode: number) => Promise<Match[]>;
  load: (id: string) => Promise<JellyfinItem | undefined>;
};

async function findEpisode(showIds: Record<string, string>, season: number, episode: number) {
  if (!Object.keys(showIds).length) return [];
  return query<Match>(
    `SELECT m.id,COALESCE(NULLIF(m.poster,''),NULLIF(p.poster,''),NULLIF(s.poster,'')) AS poster
     FROM media m LEFT JOIN media p ON p.id=m.parent_id
     LEFT JOIN media s ON s.id=CASE WHEN p.kind='show' THEN p.id ELSE p.parent_id END
     WHERE m.kind='episode' AND s.kind='show' AND m.season=$2 AND m.episode=$3 AND
     EXISTS(SELECT 1 FROM jsonb_each_text($1::jsonb) x WHERE s.ids->>x.key=x.value) LIMIT 2`,
    [JSON.stringify(showIds), season, episode],
  );
}

/** Finds the Geza title for a Jellyfin session; the session itself may lack provider IDs. */
export async function jellyfinNowPlayingCatalog(
  item: JellyfinItem,
  dependencies: JellyfinMatchDependencies,
): Promise<Match | null> {
  try {
    const full = Object.keys(jellyfinProviderIds(item.ProviderIds)).length
      ? item
      : (await dependencies.load(item.Id)) || item;
    let matches: Match[] = [];
    if (item.Type === 'Movie')
      matches = await dependencies.find('movie', jellyfinProviderIds(full.ProviderIds));
    else if (
      item.Type === 'Episode' &&
      item.SeriesId &&
      item.ParentIndexNumber != null &&
      item.IndexNumber != null
    ) {
      const series = await dependencies.load(item.SeriesId);
      matches = await dependencies.findEpisode(
        jellyfinProviderIds(series?.ProviderIds),
        item.ParentIndexNumber,
        item.IndexNumber,
      );
    }
    return matches.length === 1 ? matches[0] : null;
  } catch {
    // An optional cover lookup must not hide an otherwise valid playback session.
    return null;
  }
}

export const jellyfinCatalogDependencies = (config: JellyfinConfig): JellyfinMatchDependencies => ({
  find,
  findEpisode,
  load: async (id) => (await jellyfinItemsById(config, [id], 'now-playing-item'))[0],
});
