import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import { readFile, readdir } from 'node:fs/promises';

// End-to-end check of the Jellyfin integration against a temporary database and fake
// Jellyfin/Plex servers. Needs DATABASE_URL and permission to create a database.
// Settings are stored encrypted, so the check needs a key even when CI provides none.
process.env.SESSION_SECRET ||= 'jellyfin-check-'.padEnd(40, 'x');
const source = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const name = `geza_jellyfin_${Date.now()}`;
const url = new URL(process.env.DATABASE_URL!);
url.pathname = '/' + name;
let target: pg.Pool | undefined;
let appPool: pg.Pool | undefined;
const servers: ReturnType<typeof createServer>[] = [];
const listen = async (handler: (req: IncomingMessage, res: ServerResponse) => void) => {
  const server = createServer(handler);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};
const guid = (n: number) => n.toString(16).padStart(32, '0');
try {
  await source.query(`CREATE DATABASE ${name}`);
  target = new pg.Pool({ connectionString: url.toString() });
  for (const file of (await readdir('migrations')).filter((f) => f.endsWith('.sql')).sort())
    await target.query(await readFile('migrations/' + file, 'utf8'));
  process.env.DATABASE_URL = url.toString();
  const { query, pool } = await import('../src/lib/db');
  appPool = pool;
  const { setSetting } = await import('../src/lib/settings');
  const jf = await import('../src/lib/jellyfin-sync');

  // --- fake Jellyfin -------------------------------------------------------------------------
  const USER = guid(1);
  const MOVIE = guid(100);
  const OLD_MOVIE = guid(101);
  const GONE_MOVIE = guid(102);
  const SERIES = guid(200);
  const EP1 = guid(201);
  const EP2 = guid(202);
  const items: Record<string, any> = {
    [MOVIE]: {
      Id: MOVIE,
      Type: 'Movie',
      Name: 'Neuer Film',
      ProductionYear: 2020,
      ProviderIds: { Tmdb: '5000', Imdb: 'tt5000' },
      UserData: { Played: false },
    },
    [OLD_MOVIE]: {
      Id: OLD_MOVIE,
      Type: 'Movie',
      Name: 'Alter Film',
      ProductionYear: 1990,
      ProviderIds: { Tmdb: '1990' },
      UserData: { Played: false },
    },
    [GONE_MOVIE]: {
      Id: GONE_MOVIE,
      Type: 'Movie',
      Name: 'Schon gesehen',
      ProviderIds: { Tmdb: '777' },
      UserData: { Played: true },
    },
    [SERIES]: {
      Id: SERIES,
      Type: 'Series',
      Name: 'Meine Serie',
      ProductionYear: 2018,
      ProviderIds: { Tvdb: '81189' },
    },
    [EP1]: {
      Id: EP1,
      Type: 'Episode',
      Name: 'Pilot',
      SeriesId: SERIES,
      SeriesName: 'Meine Serie',
      ParentIndexNumber: 1,
      IndexNumber: 1,
      UserData: { Played: false },
    },
    [EP2]: {
      Id: EP2,
      Type: 'Episode',
      Name: 'Zweite',
      SeriesId: SERIES,
      SeriesName: 'Meine Serie',
      ParentIndexNumber: 1,
      IndexNumber: 2,
      UserData: { Played: false },
    },
  };
  const posts: string[] = [];
  let sessions: unknown[] = [];
  const jellyfinUrl = await listen((req, res) => {
    const u = new URL(req.url!, 'http://x');
    assert.match(req.headers.authorization || '', /^MediaBrowser Token="jf-key"$/);
    const send = (body: unknown, status = 200) => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(body));
    };
    if (req.method === 'POST' && u.pathname.startsWith('/UserPlayedItems/')) {
      const id = u.pathname.split('/').pop()!;
      assert.equal(u.searchParams.get('userId'), USER);
      posts.push(`${id}${u.searchParams.get('datePlayed') ? '@date' : ''}`);
      items[id].UserData.Played = true;
      return send({});
    }
    if (u.pathname === '/Items') {
      const ids = u.searchParams.get('ids');
      if (ids)
        return send({
          Items: ids
            .split(',')
            .map((id) => items[id])
            .filter(Boolean),
        });
      const types = (u.searchParams.get('includeItemTypes') || '').split(',');
      const list = Object.values(items).filter((item) => types.includes(item.Type));
      return send({ Items: list, TotalRecordCount: list.length });
    }
    if (u.pathname === `/Shows/${SERIES}/Episodes`)
      return send({ Items: Object.values(items).filter((item) => item.Type === 'Episode') });
    if (u.pathname === '/Sessions') return send(sessions);
    send({}, 404);
  });
  await setSetting('JELLYFIN_URL', jellyfinUrl);
  await setSetting('JELLYFIN_API_KEY', 'jf-key');
  await setSetting('JELLYFIN_USER_ID', USER);
  await setSetting('JELLYFIN_PUSH_WATCHED', '1');

  const watches = async (title: string) =>
    query(
      'SELECT w.source,w.watched_at FROM watches w JOIN media m ON m.id=w.media_id WHERE m.title=$1 ORDER BY w.id',
      [title],
    );
  const event = (itemId: string, extra: Record<string, unknown> = {}) => ({
    event: 'PlaybackStop' as const,
    itemId,
    manual: false,
    receivedAt: new Date().toISOString(),
    eventId: crypto.randomUUID(),
    ...extra,
  });

  // --- Jellyfin → Geza ------------------------------------------------------------------------
  await jf.processJellyfin(event(MOVIE));
  assert.equal((await watches('Neuer Film')).length, 1, 'new title and viewing are created');
  const [movie] = await query("SELECT * FROM media WHERE title='Neuer Film'");
  assert.equal(movie.kind, 'movie');
  assert.deepEqual({ tmdb: movie.ids.tmdb, imdb: movie.ids.imdb }, { tmdb: '5000', imdb: 'tt5000' });
  assert.equal((await watches('Neuer Film'))[0].source, 'jellyfin');
  await jf.processJellyfin(event(MOVIE));
  assert.equal((await watches('Neuer Film')).length, 1, 'a second event for the same viewing is not added');
  await jf.processJellyfin(event(MOVIE, { manual: true, event: 'UserDataSaved' }));
  assert.equal((await watches('Neuer Film')).length, 1, 'echo of a manual mark does not create a viewing');
  await jf.processJellyfin(event(MOVIE, { receivedAt: new Date(Date.now() + 3 * 3600_000).toISOString() }));
  assert.equal((await watches('Neuer Film')).length, 2, 'a real rewatch hours later is a new viewing');
  assert.equal(
    (await query("SELECT count(*) FROM jobs WHERE kind='jellyfin-push'"))[0].count,
    '0',
    'Jellyfin viewings are not pushed back to Jellyfin',
  );

  // A title Geza already knows from Plex is matched by provider ID, not duplicated.
  const [known] = await query(
    "INSERT INTO media(kind,title,year,ids) VALUES('movie','Alter Film',1990,$1) RETURNING id",
    [JSON.stringify({ plex: 'abc', tmdb: '1990' })],
  );
  await jf.processJellyfin(event(OLD_MOVIE, { manual: true, event: 'UserDataSaved' }));
  assert.equal((await query("SELECT count(*) FROM media WHERE title='Alter Film'"))[0].count, '1');
  assert.equal((await watches('Alter Film')).length, 1, 'manual mark of an unseen title becomes a viewing');
  await query('DELETE FROM watches WHERE media_id=$1', [known.id]);

  // Episodes: show and episode are created with the right structure.
  await jf.processJellyfin(event(EP1));
  const [show] = await query("SELECT * FROM media WHERE kind='show' AND title='Meine Serie'");
  assert.equal(show.ids.tvdb, '81189');
  const [episode] = await query("SELECT * FROM media WHERE kind='episode' AND title='Pilot'");
  assert.deepEqual([episode.season, episode.episode], [1, 1]);
  assert.equal((await watches('Pilot')).length, 1);
  await jf.processJellyfin(event(EP1, { eventId: crypto.randomUUID() }));
  assert.equal(
    (await query("SELECT count(*) FROM media WHERE kind='episode' AND title='Pilot'"))[0].count,
    '1',
  );
  assert.equal((await watches('Pilot')).length, 1);

  // Items without provider IDs fail visibly instead of creating a nameless duplicate.
  items[guid(103)] = { Id: guid(103), Type: 'Movie', Name: 'Ohne IDs', ProviderIds: {} };
  await assert.rejects(jf.processJellyfin(event(guid(103))), /verlässliche Medien-ID/);

  // --- Plex → Jellyfin ------------------------------------------------------------------------
  posts.length = 0;
  await jf.queueJellyfinPush(String(known.id));
  assert.equal((await query("SELECT count(*) FROM jobs WHERE kind='jellyfin-push'"))[0].count, '1');
  await query(
    "INSERT INTO watches(media_id,source,source_id,watched_at) VALUES($1,'plex','p1','2024-05-01T20:15:00Z')",
    [known.id],
  );
  await jf.processJellyfinPush({ mediaId: String(known.id) });
  assert.deepEqual(posts, [`${OLD_MOVIE}@date`], 'unplayed Jellyfin item is marked with the Geza date');
  await jf.processJellyfinPush({ mediaId: String(known.id) });
  assert.equal(posts.length, 1, 'already played items are left alone');
  await setSetting('JELLYFIN_PUSH_WATCHED', '0');
  await query("DELETE FROM jobs WHERE kind='jellyfin-push'");
  await jf.queueJellyfinPush(String(known.id));
  assert.equal(
    (await query("SELECT count(*) FROM jobs WHERE kind='jellyfin-push'"))[0].count,
    '0',
    'disabled option queues nothing',
  );
  await setSetting('JELLYFIN_PUSH_WATCHED', '1');

  // --- initial comparison -----------------------------------------------------------------------
  items[OLD_MOVIE].UserData.Played = false;
  items[EP1].UserData.Played = false;
  posts.length = 0;
  const [seenMovie] = await query(
    "INSERT INTO media(kind,title,ids,seen_sources) VALUES('movie','Schon gesehen',$1,'{trakt}') RETURNING id",
    [JSON.stringify({ tmdb: '777' })],
  );
  const [ep2] = await query(
    "INSERT INTO media(kind,title,parent_id,season,episode) VALUES('episode','Zweite',$1,1,2) RETURNING id",
    [show.id],
  );
  const { createManualWatch } = await import('../src/lib/manual-watches');
  await createManualWatch(String(known.id), '2025-01-02T18:00', false);
  await createManualWatch(String(show.id), '2025-01-03T18:00', true, undefined, true);
  const queued = await query("SELECT payload FROM jobs WHERE kind='jellyfin-push'");
  assert.deepEqual(
    queued.map((row) => row.payload.mediaId).sort(),
    [String(known.id), String(ep2.id)].sort(),
  );
  for (const row of queued) await jf.processJellyfinPush(row.payload);
  assert.deepEqual(posts.sort(), [`${OLD_MOVIE}@date`, `${EP2}@date`].sort());
  posts.length = 0;
  items[OLD_MOVIE].UserData.Played = false;
  items[EP2].UserData.Played = false;
  await query("INSERT INTO media(kind,title,ids) VALUES('movie','Nur in Geza',$1)", [
    JSON.stringify({ tmdb: '424242' }),
  ]);
  const [unseen] = await query(
    "INSERT INTO media(kind,title,ids) VALUES('movie','Ungesehen',$1) RETURNING id",
    [JSON.stringify({ tmdb: '9999' })],
  );
  assert.ok(unseen);
  await jf.processJellyfinSync();
  assert.deepEqual(
    [...posts].sort(),
    [`${MOVIE}@date`, `${OLD_MOVIE}@date`, `${EP1}@date`, `${EP2}@date`].sort(),
    'seen movies and episodes are marked; already played and unseen titles are untouched',
  );
  assert.ok(seenMovie);
  const [log] = await query(
    "SELECT context FROM event_logs WHERE message='Jellyfin-Abgleich abgeschlossen' ORDER BY id DESC LIMIT 1",
  );
  assert.equal(log.context.marked, 4);
  assert.equal(log.context.failed, 0);
  posts.length = 0;
  await jf.processJellyfinSync();
  assert.equal(posts.length, 0, 'a second comparison changes nothing');
  await jf.requestJellyfinSync();
  await jf.requestJellyfinSync();
  assert.equal((await query("SELECT count(*) FROM jobs WHERE kind='jellyfin-sync'"))[0].count, '1');

  // --- Jellyfin → Plex (existing restore job) ---------------------------------------------------
  const plexUrl = await listen((req, res) => {
    const u = new URL(req.url!, 'http://x');
    res.setHeader('Content-Type', 'application/json');
    if (u.pathname === '/library/all' && u.searchParams.get('guid') === 'plex://movie/abc')
      return void res.end(
        JSON.stringify({
          MediaContainer: {
            Metadata: [{ ratingKey: '55', guid: 'plex://movie/abc', type: 'movie', viewCount: 0 }],
          },
        }),
      );
    if (u.pathname === '/library/all' && u.searchParams.get('guid') === 'plex://show/xyz')
      return void res.end(
        JSON.stringify({
          MediaContainer: { Metadata: [{ ratingKey: '70', guid: 'plex://show/xyz', type: 'show' }] },
        }),
      );
    if (u.pathname === '/library/metadata/70/allLeaves')
      return void res.end(
        JSON.stringify({
          MediaContainer: {
            Metadata: [
              {
                ratingKey: '71',
                guid: 'plex://episode/e1',
                type: 'episode',
                parentIndex: 1,
                index: 1,
                viewCount: 1,
              },
              { ratingKey: '72', guid: 'plex://episode/e2', type: 'episode', parentIndex: 1, index: 2 },
            ],
          },
        }),
      );
    res.statusCode = 404;
    res.end('{}');
  });
  assert.equal(await jf.forwardWatchedToPlex(String(known.id)), false, 'off by default');
  for (const [key, value] of [
    ['PLEX_URL', plexUrl],
    ['PLEX_TOKEN', 't'],
    ['PLEX_SERVER_ID', 's'],
    ['PLEX_ACCOUNT_ID', '1'],
    ['PLEX_RESTORE_WATCHED', '1'],
  ])
    await setSetting(key, value);
  assert.equal(
    await jf.forwardWatchedToPlex(String(known.id)),
    true,
    'unwatched Plex movie gets a restore job',
  );
  const restore = await query("SELECT payload FROM jobs WHERE kind='plex-watch-restore'");
  assert.equal(restore.length, 1);
  assert.equal(restore[0].payload.ratingKey, '55');
  await query('UPDATE media SET ids=ids||\'{"plex":"xyz"}\' WHERE id=$1', [show.id]);
  assert.equal(
    await jf.forwardWatchedToPlex(String(ep2.id)),
    true,
    'unwatched episode is found via its show',
  );
  assert.ok(
    (await query("SELECT payload FROM jobs WHERE kind='plex-watch-restore'")).some(
      (r) => r.payload.ratingKey === '72',
    ),
  );
  assert.equal(
    await jf.forwardWatchedToPlex(String(episode.id)),
    false,
    'an episode Plex already shows as watched is skipped',
  );

  console.log(
    'Jellyfin checks passed: webhook viewings, matching, duplicate/echo protection, Plex→Jellyfin push, initial comparison, Jellyfin→Plex restore.',
  );
} finally {
  for (const server of servers) server.close();
  await appPool?.end();
  await target?.end();
  await source.query(`DROP DATABASE IF EXISTS ${name}`);
  await source.end();
}
