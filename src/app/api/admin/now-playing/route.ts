import { isDemo } from '@/lib/demo-mode';
import { isAdmin } from '@/lib/auth';
import { plexRequest } from '@/lib/plex';
import {
  jellyfinCatalogDependencies,
  jellyfinNowPlayingCatalog,
  nowPlayingCatalog,
} from '@/lib/now-playing-catalog';
import { playbackItem, type NowPlayingItem } from '@/lib/now-playing';
import { getSetting } from '@/lib/settings';
import {
  jellyfinConfig,
  jellyfinCoverFallback,
  jellyfinPlaybackItem,
  jellyfinSessions,
  type JellyfinConfig,
} from '@/lib/jellyfin';
import { plexCoverFallback } from '@/lib/plex-cover';
import { query } from '@/lib/db';
import { demoPlaybackItems, type DemoPlaybackMedia } from '@/lib/demo-now-playing';

export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  if (!(await isAdmin())) return Response.json({ error: 'Anmeldung erforderlich' }, { status: 401, headers });
  if (isDemo()) {
    const media = await query<DemoPlaybackMedia>(
      `SELECT * FROM (
        SELECT DISTINCT ON (m.kind) m.id,m.kind,m.title,m.year,m.runtime,m.poster,
          p.title AS parent_title,m.season,m.episode
        FROM media m LEFT JOIN media p ON p.id=m.parent_id
        WHERE m.kind IN ('movie','episode') ORDER BY m.kind,m.id
      ) samples ORDER BY kind DESC`,
    );
    return Response.json({ items: demoPlaybackItems(media) }, { headers });
  }
  const rawClientId = req.headers.get('x-geza-diagnostic-client') || '';
  const clientId = /^[a-zA-Z0-9-]{1,64}$/.test(rawClientId) ? rawClientId : undefined;
  const plexConfigured = !!((await getSetting('PLEX_URL')) && (await getSetting('PLEX_TOKEN')));
  const jellyfin = await jellyfinConfig();
  // Each service is asked on its own: one being offline must not hide the other's sessions.
  const [plex, jelly] = await Promise.allSettled([
    plexConfigured ? plexItems(clientId) : Promise.resolve<NowPlayingItem[]>([]),
    jellyfin ? jellyfinItems(jellyfin) : Promise.resolve<NowPlayingItem[]>([]),
  ]);
  const configured = Number(plexConfigured) + Number(!!jellyfin);
  const failed = [plex, jelly].filter((result) => result.status === 'rejected').length;
  if (configured > 0 && failed === configured)
    return Response.json(
      {
        error: `${[plex.status === 'rejected' && 'Plex', jelly.status === 'rejected' && 'Jellyfin']
          .filter(Boolean)
          .join(' und ')} ${failed > 1 ? 'sind' : 'ist'} momentan nicht erreichbar.`,
      },
      { status: 502, headers },
    );
  return Response.json(
    {
      items: [
        ...(plex.status === 'fulfilled' ? plex.value : []),
        ...(jelly.status === 'fulfilled' ? jelly.value : []),
      ],
    },
    { headers },
  );
}

async function plexItems(clientId: string | undefined) {
  const data = await plexRequest('/status/sessions', { purpose: 'now-playing', clientId });
  const items: NowPlayingItem[] = [];
  for (const raw of data?.MediaContainer?.Metadata || []) {
    const item = playbackItem(raw);
    if (!item) continue;
    const match = await nowPlayingCatalog(raw);
    if (match) {
      item.mediaId = match.id;
      item.poster = match.poster || undefined;
    }
    item.poster ||= plexCoverFallback(raw);
    items.push(item);
  }
  return items;
}

async function jellyfinItems(config: JellyfinConfig) {
  const items: NowPlayingItem[] = [];
  for (const session of await jellyfinSessions(config)) {
    const item = jellyfinPlaybackItem(session, config.userId);
    if (!item || !session.NowPlayingItem) continue;
    const match = await jellyfinNowPlayingCatalog(
      session.NowPlayingItem,
      jellyfinCatalogDependencies(config),
    );
    if (match) {
      item.mediaId = match.id;
      item.poster = match.poster || undefined;
    }
    item.poster ||= jellyfinCoverFallback(session.NowPlayingItem);
    items.push(item);
  }
  return items;
}
