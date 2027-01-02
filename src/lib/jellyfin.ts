import { isDemo } from './demo-mode';
import { loggedFetch } from './logging';
import { getSetting } from './settings';
import { diagnosticState } from './diagnostics';
import type { NowPlayingItem } from './now-playing';
import {
  PROVIDERS,
  isJellyfinId,
  jellyfinProviderIds,
  normalizeJellyfinId,
  trimTrailingSlashes,
} from './jellyfin-ids';

export type JellyfinConfig = { url: string; key: string; userId: string };
export type JellyfinItem = {
  Id: string;
  Name?: string;
  Type?: string;
  ProductionYear?: number;
  ProviderIds?: Record<string, string>;
  SeriesId?: string;
  SeriesName?: string;
  ParentIndexNumber?: number;
  IndexNumber?: number;
  RunTimeTicks?: number;
  UserData?: { Played?: boolean; LastPlayedDate?: string };
};
export type JellyfinSession = {
  Id?: string;
  UserId?: string;
  NowPlayingItem?: JellyfinItem;
  PlayState?: { PositionTicks?: number; IsPaused?: boolean };
};
export class JellyfinError extends Error {
  status?: number;
  timedOut = false;
}

export { PROVIDERS, isJellyfinId, jellyfinProviderIds, normalizeJellyfinId };

export async function jellyfinConfig(): Promise<JellyfinConfig | null> {
  if (isDemo()) return null;
  const [url, key, userId] = await Promise.all(
    ['JELLYFIN_URL', 'JELLYFIN_API_KEY', 'JELLYFIN_USER_ID'].map(getSetting),
  );
  const user = normalizeJellyfinId(userId);
  if (!url || !key || !isJellyfinId(user)) return null;
  try {
    // Only plain http(s) servers; no credentials or other schemes in the URL.
    const parsed = new URL(url.trim());
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return null;
  } catch {
    return null;
  }
  return { url: trimTrailingSlashes(url.trim()), key, userId: user };
}

export async function requireJellyfinConfig() {
  const config = await jellyfinConfig();
  if (!config) throw Error('Jellyfin ist nicht eingerichtet: URL, API-Key und Benutzer-ID fehlen.');
  return config;
}

type Params = Record<string, string | number | boolean | undefined>;
type Options = {
  method?: 'GET' | 'POST';
  params?: Params;
  config?: JellyfinConfig;
  /** Bulk operations skip the per-request event log; callers report failures themselves. */
  quiet?: boolean;
  purpose?: string;
  timeoutMs?: number;
};

export async function jellyfinRequest<T = any>(path: string, options: Options = {}): Promise<T> {
  if (isDemo()) throw Error('Externe Anfragen sind im Demomodus deaktiviert.');
  const config = options.config ?? (await requireJellyfinConfig());
  // Jellyfin may live below a path prefix behind a reverse proxy, so do not resolve against the origin.
  const url = new URL(config.url + path);
  if (url.origin !== new URL(config.url).origin) throw Error('Ungültiger Jellyfin-Pfad');
  for (const [name, value] of Object.entries(options.params || {}))
    if (value !== undefined) url.searchParams.set(name, String(value));
  const timeoutMs = options.timeoutMs ?? 20_000;
  const signal = AbortSignal.timeout(timeoutMs);
  const init: RequestInit = {
    method: options.method || 'GET',
    cache: 'no-store',
    headers: {
      Authorization: `MediaBrowser Token="${config.key}"`,
      'X-Emby-Token': config.key,
      Accept: 'application/json',
    },
    signal,
    redirect: 'error',
  };
  try {
    let response: Response;
    if (options.quiet) {
      response = await fetch(url, init);
      if (!response.ok) throw Error(`Jellyfin: HTTP ${response.status} bei ${init.method} ${url.pathname}`);
    } else {
      const diagnostics = await diagnosticState();
      response = await loggedFetch(
        'Jellyfin',
        url.toString(),
        init,
        diagnostics.enabled ? { diagnostic: true, purpose: options.purpose || 'unspecified' } : {},
      );
    }
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  } catch (error) {
    if (signal.aborted || (error as Error)?.name === 'TimeoutError') {
      const page = options.params?.startIndex;
      const detail = page === undefined ? '' : ` ab Index ${page} (Limit ${options.params?.limit})`;
      const failure = new JellyfinError(
        `Jellyfin: Zeitüberschreitung nach ${timeoutMs / 1000} s bei ${init.method} ${path} (${options.purpose || 'Anfrage'})${detail}`,
      );
      failure.timedOut = true;
      throw failure;
    }
    const failure = new JellyfinError((error as Error).message);
    failure.status = Number(/HTTP (\d{3})/.exec(failure.message)?.[1]) || undefined;
    throw failure;
  }
}

const ITEM_PAGE = 200;
async function jellyfinPages(config: JellyfinConfig, params: Params, purpose: string) {
  const items: JellyfinItem[] = [];
  let limit = ITEM_PAGE;
  for (;;) {
    const startIndex = items.length;
    try {
      const data = await jellyfinRequest<{ Items?: JellyfinItem[]; TotalRecordCount?: number }>('/Items', {
        config,
        purpose,
        params: { ...params, userId: config.userId, startIndex, limit },
        quiet: true,
        timeoutMs: 60_000,
      });
      const page = data?.Items || [];
      items.push(...page);
      if (page.length < limit || (data.TotalRecordCount && items.length >= data.TotalRecordCount)) break;
    } catch (error) {
      // Retry the same offset once, retaining earlier pages and the smaller limit for this scan.
      if (!(error instanceof JellyfinError && error.timedOut) || limit !== ITEM_PAGE) throw error;
      limit = 50;
    }
  }
  return items;
}

export async function jellyfinItemsById(config: JellyfinConfig, ids: string[], purpose = 'item-lookup') {
  const wanted = [...new Set(ids.filter(isJellyfinId))];
  if (!wanted.length) return [];
  const data = await jellyfinRequest<{ Items?: JellyfinItem[] }>('/Items', {
    config,
    purpose,
    timeoutMs: purpose === 'push-state' ? 60_000 : undefined,
    params: { ids: wanted.join(','), userId: config.userId, recursive: true, fields: 'ProviderIds' },
  });
  return data?.Items || [];
}

export async function jellyfinEpisodes(config: JellyfinConfig, seriesId: string, season?: number) {
  const data = await jellyfinRequest<{ Items?: JellyfinItem[] }>(`/Shows/${seriesId}/Episodes`, {
    config,
    purpose: 'episode-lookup',
    quiet: true,
    timeoutMs: 60_000,
    params: { userId: config.userId, isMissing: false, season, enableImages: false },
  });
  return data?.Items || [];
}

export async function jellyfinSessions(config: JellyfinConfig) {
  const data = await jellyfinRequest<JellyfinSession[]>('/Sessions', {
    config,
    purpose: 'now-playing',
    params: { activeWithinSeconds: 960 },
  });
  return Array.isArray(data) ? data : [];
}

/**
 * Marks an item as watched for the configured user. The `datePlayed` parameter keeps the real
 * viewing date; the legacy route is used for servers that do not know the newer one.
 */
export async function markJellyfinPlayed(config: JellyfinConfig, itemId: string, playedAt?: string) {
  if (!isJellyfinId(itemId)) throw Error('Ungültige Jellyfin-Item-ID');
  const date =
    playedAt && Number.isFinite(Date.parse(playedAt)) ? new Date(playedAt).toISOString() : undefined;
  const attempt = async (path: string, params: Params) =>
    jellyfinRequest(path, {
      config,
      method: 'POST',
      quiet: true,
      params,
      purpose: 'mark-played',
      timeoutMs: 60_000,
    });
  const modern = (datePlayed?: string) =>
    attempt(`/UserPlayedItems/${itemId}`, { userId: config.userId, datePlayed });
  const legacy = (datePlayed?: string) =>
    attempt(`/Users/${config.userId}/PlayedItems/${itemId}`, { datePlayed });
  const run = async (datePlayed?: string) => {
    try {
      await modern(datePlayed);
    } catch (error) {
      if (![404, 405].includes((error as JellyfinError).status ?? 0)) throw error;
      await legacy(datePlayed);
    }
  };
  try {
    await run(date);
  } catch (error) {
    // A server that rejects the date format must not block the watched state itself.
    if (date && (error as JellyfinError).status === 400) await run(undefined);
    else throw error;
  }
}

export type LibraryEntry = {
  id: string;
  title: string;
  ids: Record<string, string>;
  played: boolean;
};
export type LibraryIndex = {
  loadedAt: number;
  movie: Map<string, LibraryEntry[]>;
  series: Map<string, LibraryEntry[]>;
};

export function buildLibraryIndex(items: JellyfinItem[], loadedAt = Date.now()): LibraryIndex {
  const index: LibraryIndex = { loadedAt, movie: new Map(), series: new Map() };
  for (const item of items) {
    const bucket = item.Type === 'Movie' ? index.movie : item.Type === 'Series' ? index.series : null;
    if (!bucket || !isJellyfinId(item.Id)) continue;
    const ids = jellyfinProviderIds(item.ProviderIds);
    const entry: LibraryEntry = {
      id: item.Id,
      title: item.Name || '',
      ids,
      played: !!item.UserData?.Played,
    };
    for (const [provider, value] of Object.entries(ids)) {
      const key = `${provider}:${value}`;
      bucket.set(key, [...(bucket.get(key) || []), entry]);
    }
  }
  return index;
}

/**
 * All Jellyfin items that share a provider ID with the title and contradict none of them.
 * Several results are possible when the same film exists twice in the library.
 */
export function matchLibrary(index: LibraryIndex, kind: 'movie' | 'series', ids: Record<string, string>) {
  const found = new Map<string, LibraryEntry>();
  for (const [provider, value] of Object.entries(ids))
    for (const entry of index[kind].get(`${provider}:${value}`) || []) found.set(entry.id, entry);
  return [...found.values()].filter((entry) =>
    Object.entries(ids).every(
      ([provider, value]) => entry.ids[provider] == null || entry.ids[provider] === value,
    ),
  );
}

let cached: { key: string; index: LibraryIndex } | null = null;
const INDEX_TTL = 5 * 60 * 1000;
const INDEX_MIN_AGE = 30 * 1000;
/** Forces the next lookup to read the library again (start of a full comparison). */
export const invalidateJellyfinLibrary = () => {
  cached = null;
};
export async function jellyfinLibrary(config: JellyfinConfig, options: { refresh?: boolean } = {}) {
  const key = `${config.url}|${config.userId}`;
  const age = cached && cached.key === key ? Date.now() - cached.index.loadedAt : Infinity;
  if (cached && cached.key === key && age < (options.refresh ? INDEX_MIN_AGE : INDEX_TTL))
    return cached.index;
  const items = await jellyfinPages(
    config,
    { recursive: true, includeItemTypes: 'Movie,Series', fields: 'ProviderIds', enableImages: false },
    'library-index',
  );
  const index = buildLibraryIndex(items);
  cached = { key, index };
  return index;
}

/** Index lookup that reloads the library once when an item may have been added recently. */
export async function findJellyfin(
  config: JellyfinConfig,
  kind: 'movie' | 'series',
  ids: Record<string, string>,
) {
  if (!Object.keys(ids).length) return [];
  let found = matchLibrary(await jellyfinLibrary(config), kind, ids);
  if (!found.length) found = matchLibrary(await jellyfinLibrary(config, { refresh: true }), kind, ids);
  return found;
}

const ticksToMs = (ticks: unknown) => {
  const value = Number(ticks);
  return Number.isFinite(value) && value > 0 ? Math.round(value / 10000) : 0;
};

/** Display data only: session responses also contain device names, addresses and tokens. */
export function jellyfinPlaybackItem(session: JellyfinSession, userId: string): NowPlayingItem | null {
  const item = session.NowPlayingItem;
  if (!item || normalizeJellyfinId(session.UserId) !== normalizeJellyfinId(userId)) return null;
  if (!['Movie', 'Episode'].includes(item.Type || '')) return null;
  const duration = ticksToMs(item.RunTimeTicks);
  const position = ticksToMs(session.PlayState?.PositionTicks);
  const episode = item.Type === 'Episode';
  return {
    id: `jellyfin-${session.Id ?? item.Id}`,
    source: 'jellyfin',
    title: String((episode ? item.SeriesName || item.Name : item.Name) || 'Unbekannter Titel'),
    subtitle: episode
      ? `Staffel ${item.ParentIndexNumber ?? '?'} · Episode ${item.IndexNumber ?? '?'} · ${item.Name || ''}`
      : String(item.ProductionYear || 'Film'),
    state: session.PlayState?.IsPaused ? 'paused' : 'playing',
    duration,
    position: Math.min(position, duration),
  };
}

export function jellyfinCoverFallback(item: JellyfinItem) {
  const id = item.Type === 'Episode' && isJellyfinId(item.SeriesId) ? item.SeriesId : item.Id;
  return isJellyfinId(id)
    ? `/api/admin/now-playing/cover?source=jellyfin&id=${encodeURIComponent(id)}`
    : undefined;
}

/**
 * Presents a Jellyfin item in the shape Geza already understands from Plex, so title matching,
 * conflict detection and creation of new titles stay in one place (`ensurePlexMedia`).
 * Episodes deliberately carry no IDs of their own: Jellyfin and Plex often use different
 * episode IDs, and show + season + episode number identifies the episode reliably.
 */
export function jellyfinAsPlexMetadata(item: JellyfinItem, kind: 'movie' | 'show' | 'episode') {
  const ids = jellyfinProviderIds(item.ProviderIds);
  const base: Record<string, any> = {
    type: kind,
    title: item.Name,
    year: item.ProductionYear,
  };
  if (kind !== 'episode')
    base.Guid = Object.entries(ids).map(([provider, value]) => ({ id: `${provider}://${value}` }));
  else {
    base.parentIndex = item.ParentIndexNumber;
    base.index = item.IndexNumber;
  }
  return base;
}
