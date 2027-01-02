import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  buildLibraryIndex,
  jellyfinAsPlexMetadata,
  jellyfinCoverFallback,
  jellyfinPlaybackItem,
  jellyfinProviderIds,
  markJellyfinPlayed,
  matchLibrary,
  type JellyfinConfig,
} from '../src/lib/jellyfin';
import { JELLYFIN_WEBHOOK_TEMPLATE, parseJellyfinWebhook } from '../src/lib/jellyfin-webhook';
import { jellyfinNowPlayingCatalog } from '../src/lib/now-playing-catalog';
import { plexIdValues } from '../src/lib/plex';
import { redact } from '../src/lib/logging';

const USER = '0123456789abcdef0123456789abcdef';
const ITEM = 'fedcba9876543210fedcba9876543210';
const dashed = (id: string) => id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');

test('provider IDs are reduced to imdb/tmdb/tvdb and placeholders are dropped', () => {
  assert.deepEqual(
    jellyfinProviderIds({ Tmdb: '603', Imdb: 'tt0133093', Tvdb: '0', Zap2It: 'x', TmdbCollection: '2344' }),
    { tmdb: '603', imdb: 'tt0133093' },
  );
  assert.deepEqual(jellyfinProviderIds(undefined), {});
});

test('webhook: finished playback and manual "played" count, everything else is ignored', () => {
  const base = { UserId: dashed(USER), ItemId: dashed(ITEM), ItemType: 'Movie' };
  const stop = parseJellyfinWebhook({
    ...base,
    NotificationType: 'PlaybackStop',
    PlayedToCompletion: 'True',
  });
  assert.deepEqual(stop, {
    action: 'process',
    event: { event: 'PlaybackStop', userId: USER, itemId: ITEM, itemType: 'Movie', manual: false },
  });
  assert.equal(
    parseJellyfinWebhook({ ...base, NotificationType: 'PlaybackStop', PlayedToCompletion: true }).action,
    'process',
  );
  assert.equal(
    parseJellyfinWebhook({ ...base, NotificationType: 'PlaybackStop', PlayedToCompletion: 'False' }).action,
    'ignore',
  );
  const toggled = parseJellyfinWebhook({
    ...base,
    ItemType: 'Episode',
    NotificationType: 'UserDataSaved',
    SaveReason: 'TogglePlayed',
    Played: 'True',
  });
  assert.equal(toggled.action, 'process');
  if (toggled.action === 'process') assert.equal(toggled.event.manual, true);
  // UserDataSaved is also sent while a film is merely being watched.
  for (const SaveReason of ['PlaybackProgress', 'PlaybackFinished', 'UpdateUserRating', 'Import', ''])
    assert.equal(
      parseJellyfinWebhook({ ...base, NotificationType: 'UserDataSaved', SaveReason, Played: 'True' }).action,
      'ignore',
    );
  assert.equal(
    parseJellyfinWebhook({
      ...base,
      NotificationType: 'UserDataSaved',
      SaveReason: 'TogglePlayed',
      Played: 'False',
    }).action,
    'ignore',
  );
  assert.equal(parseJellyfinWebhook({ ...base, NotificationType: 'ItemAdded' }).action, 'ignore');
  assert.equal(
    parseJellyfinWebhook({
      ...base,
      ItemType: 'Audio',
      NotificationType: 'PlaybackStop',
      PlayedToCompletion: 'True',
    }).action,
    'ignore',
  );
  assert.equal(
    parseJellyfinWebhook({
      ...base,
      UserId: '',
      NotificationType: 'PlaybackStop',
      PlayedToCompletion: 'True',
    }).action,
    'ignore',
  );
  assert.equal(parseJellyfinWebhook(null).action, 'ignore');
  assert.equal(parseJellyfinWebhook('text').action, 'ignore');
});

test('the documented template is valid JSON once the placeholders are filled in', () => {
  const filled = JELLYFIN_WEBHOOK_TEMPLATE.replace(/\{\{(\w+)\}\}/g, (_, name) => `value-of-${name}`);
  assert.equal(JSON.parse(filled).NotificationType, 'value-of-NotificationType');
});

test('library matching uses shared IDs, rejects contradictions and reports duplicates', () => {
  const index = buildLibraryIndex([
    { Id: 'a'.repeat(32), Type: 'Movie', Name: 'Matrix', ProviderIds: { Tmdb: '603', Imdb: 'tt0133093' } },
    {
      Id: 'b'.repeat(32),
      Type: 'Movie',
      Name: 'Matrix (4K)',
      ProviderIds: { Tmdb: '603' },
      UserData: { Played: true },
    },
    { Id: 'c'.repeat(32), Type: 'Movie', Name: 'Remake', ProviderIds: { Tmdb: '999', Imdb: 'tt0133093' } },
    { Id: 'd'.repeat(32), Type: 'Series', Name: 'Serie', ProviderIds: { Tvdb: '81189' } },
    { Id: 'not-a-guid', Type: 'Movie', Name: 'Broken', ProviderIds: { Tmdb: '603' } },
  ]);
  // Two copies of the same film are both returned; the one contradicting on tmdb is not.
  assert.deepEqual(
    matchLibrary(index, 'movie', { tmdb: '603', imdb: 'tt0133093' })
      .map((entry) => entry.title)
      .sort(),
    ['Matrix', 'Matrix (4K)'],
  );
  assert.equal(
    matchLibrary(index, 'movie', { tmdb: '603' }).find((entry) => entry.title === 'Matrix (4K)')?.played,
    true,
  );
  assert.deepEqual(matchLibrary(index, 'movie', { tmdb: '1' }), []);
  assert.deepEqual(matchLibrary(index, 'movie', {}), []);
  assert.equal(matchLibrary(index, 'series', { tvdb: '81189' }).length, 1);
  // A series ID must never match a movie.
  assert.deepEqual(matchLibrary(index, 'movie', { tvdb: '81189' }), []);
});

test('Jellyfin items are presented to the Plex matcher with IDs for titles, without them for episodes', () => {
  const movie = jellyfinAsPlexMetadata(
    { Id: ITEM, Name: 'Matrix', ProductionYear: 1999, ProviderIds: { Tmdb: '603', Imdb: 'tt0133093' } },
    'movie',
  );
  assert.deepEqual(plexIdValues(movie), { tmdb: ['603'], imdb: ['tt0133093'] });
  assert.equal(movie.type, 'movie');
  assert.equal(movie.year, 1999);
  const episode = jellyfinAsPlexMetadata(
    { Id: ITEM, Name: 'Pilot', ParentIndexNumber: 1, IndexNumber: 2, ProviderIds: { Tvdb: '5' } },
    'episode',
  );
  assert.deepEqual(plexIdValues(episode), {});
  assert.equal(episode.parentIndex, 1);
  assert.equal(episode.index, 2);
});

test('now playing: only the configured user, display data only, own source label', () => {
  const session = {
    Id: 'session-1',
    UserId: dashed(USER),
    DeviceName: 'Wohnzimmer-TV',
    RemoteEndPoint: '10.0.0.5',
    NowPlayingItem: {
      Id: ITEM,
      Type: 'Episode',
      Name: 'Pilot',
      SeriesName: 'Serie',
      SeriesId: 'e'.repeat(32),
      ParentIndexNumber: 2,
      IndexNumber: 3,
      RunTimeTicks: 36000000000,
    },
    PlayState: { PositionTicks: 18000000000, IsPaused: true },
  };
  const item = jellyfinPlaybackItem(session, USER);
  assert.deepEqual(item, {
    id: 'jellyfin-session-1',
    source: 'jellyfin',
    title: 'Serie',
    subtitle: 'Staffel 2 · Episode 3 · Pilot',
    state: 'paused',
    duration: 3600000,
    position: 1800000,
  });
  assert.equal(jellyfinPlaybackItem({ ...session, UserId: 'f'.repeat(32) }, USER), null);
  assert.equal(jellyfinPlaybackItem({ ...session, NowPlayingItem: undefined }, USER), null);
  assert.equal(
    jellyfinPlaybackItem({ ...session, NowPlayingItem: { ...session.NowPlayingItem, Type: 'Audio' } }, USER),
    null,
  );
  const movie = jellyfinPlaybackItem(
    {
      ...session,
      NowPlayingItem: { Id: ITEM, Type: 'Movie', Name: 'Matrix', ProductionYear: 1999, RunTimeTicks: 10000 },
      PlayState: { PositionTicks: 999999999 },
    },
    USER,
  );
  assert.equal(movie?.subtitle, '1999');
  assert.equal(movie?.state, 'playing');
  assert.equal(movie?.position, movie?.duration, 'position never exceeds the duration');
  // Episodes show the series cover, and only well-formed IDs reach the cover proxy.
  assert.equal(
    jellyfinCoverFallback(session.NowPlayingItem),
    `/api/admin/now-playing/cover?source=jellyfin&id=${'e'.repeat(32)}`,
  );
  assert.equal(jellyfinCoverFallback({ Id: '../x', Type: 'Movie' }), undefined);
});

test('now playing catalog finds movies by ID and episodes by series + numbers', async () => {
  const match = { id: '7', poster: '/api/posters/7' };
  const calls: unknown[][] = [];
  const dependencies = {
    find: async (kind: string, ids: Record<string, string>) => {
      calls.push(['find', kind, ids]);
      return [match];
    },
    findEpisode: async (ids: Record<string, string>, season: number, episode: number) => {
      calls.push(['episode', ids, season, episode]);
      return [match];
    },
    load: async (id: string) => {
      calls.push(['load', id]);
      return { Id: id, ProviderIds: { Tvdb: '81189' } };
    },
  };
  // Session without provider IDs: they are loaded from the server.
  assert.deepEqual(await jellyfinNowPlayingCatalog({ Id: ITEM, Type: 'Movie' }, dependencies), match);
  assert.deepEqual(calls, [
    ['load', ITEM],
    ['find', 'movie', { tvdb: '81189' }],
  ]);
  calls.length = 0;
  assert.deepEqual(
    await jellyfinNowPlayingCatalog(
      {
        Id: ITEM,
        Type: 'Episode',
        SeriesId: 'e'.repeat(32),
        ParentIndexNumber: 1,
        IndexNumber: 2,
        ProviderIds: { Tvdb: '1' },
      },
      dependencies,
    ),
    match,
  );
  assert.deepEqual(calls, [
    ['load', 'e'.repeat(32)],
    ['episode', { tvdb: '81189' }, 1, 2],
  ]);
  // Ambiguous or failing lookups only drop the cover, never the session.
  assert.equal(
    await jellyfinNowPlayingCatalog(
      { Id: ITEM, Type: 'Movie', ProviderIds: { Tmdb: '1' } },
      { ...dependencies, find: async () => [match, match] },
    ),
    null,
  );
  assert.equal(
    await jellyfinNowPlayingCatalog(
      { Id: ITEM, Type: 'Movie', ProviderIds: { Tmdb: '1' } },
      {
        ...dependencies,
        find: async () => {
          throw Error('db');
        },
      },
    ),
    null,
  );
});

test('marking as played sends the date, falls back to the legacy route and survives a rejected date', async () => {
  const requests: string[] = [];
  let behaviour: (req: IncomingMessage) => number = () => 204;
  const server = createServer((req, res) => {
    requests.push(`${req.method} ${req.url}`);
    assert.match(req.headers.authorization || '', /^MediaBrowser Token="secret-key"$/);
    res.statusCode = behaviour(req);
    res.end('{}');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const config: JellyfinConfig = {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/jf`,
    key: 'secret-key',
    userId: USER,
  };
  try {
    await markJellyfinPlayed(config, ITEM, '2024-05-01T20:15:00Z');
    assert.deepEqual(requests, [
      `POST /jf/UserPlayedItems/${ITEM}?userId=${USER}&datePlayed=2024-05-01T20%3A15%3A00.000Z`,
    ]);

    requests.length = 0;
    behaviour = (req) => (req.url?.includes('/UserPlayedItems/') ? 404 : 204);
    await markJellyfinPlayed(config, ITEM);
    assert.deepEqual(requests, [
      `POST /jf/UserPlayedItems/${ITEM}?userId=${USER}`,
      `POST /jf/Users/${USER}/PlayedItems/${ITEM}`,
    ]);

    requests.length = 0;
    behaviour = (req) => (req.url?.includes('datePlayed') ? 400 : 204);
    await markJellyfinPlayed(config, ITEM, '2024-05-01T20:15:00Z');
    assert.equal(requests.length, 2);
    assert.ok(!requests[1].includes('datePlayed'));

    behaviour = () => 500;
    await assert.rejects(markJellyfinPlayed(config, ITEM), /HTTP 500/);
    await assert.rejects(markJellyfinPlayed(config, 'not-an-id'), /Ungültige Jellyfin-Item-ID/);
  } finally {
    server.close();
  }
});

test('webhook secrets are redacted from logs', () => {
  assert.equal(redact('POST /api/jellyfin/abc123_-XYZ failed'), 'POST /api/jellyfin/[REDACTED] failed');
  assert.equal(redact('/api/plex/abc'), '/api/plex/[REDACTED]');
});

test('library timeout retries the failed offset with smaller pages and never retries a played POST', async (t) => {
  const { jellyfinLibrary, invalidateJellyfinLibrary } = await import('../src/lib/jellyfin');
  const config = { url: 'http://example.invalid', key: 'secret-key', userId: USER };
  const pages: number[][] = [];
  let writes = 0;
  t.after(invalidateJellyfinLibrary);
  t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    if (init.method === 'POST') {
      writes++;
      throw new DOMException('timeout', 'TimeoutError');
    }
    const start = Number(url.searchParams.get('startIndex'));
    const limit = Number(url.searchParams.get('limit'));
    pages.push([start, limit]);
    if (start === 200 && limit === 200) throw new DOMException('timeout', 'TimeoutError');
    return Response.json({
      TotalRecordCount: 251,
      Items: Array.from({ length: Math.min(limit, 251 - start) }, (_, i) => ({
        Id: (start + i).toString(16).padStart(32, '0'),
        Type: 'Movie',
        ProviderIds: { Tmdb: String(start + i + 1) },
      })),
    });
  });
  const index = await jellyfinLibrary(config);
  assert.equal(index.movie.size, 251);
  assert.deepEqual(pages, [
    [0, 200],
    [200, 200],
    [200, 50],
    [250, 50],
  ]);
  await assert.rejects(
    markJellyfinPlayed(config, ITEM),
    /Zeitüberschreitung nach 60 s bei POST .*mark-played/,
  );
  assert.equal(writes, 1);
});
