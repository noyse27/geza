import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { query, pool } from '../src/lib/db';
import { createAppToken, revokeAppToken, validAppToken } from '../src/lib/app-auth';
import { appCards, appInteractions, appSearch } from '../src/lib/app-catalog';

after(() => pool.end());

const request = (token: string) =>
  new Request('http://geza.test/api/app/search', { headers: { authorization: `Bearer ${token}` } });

test('app tokens work until they are revoked', async () => {
  const token = await createAppToken('Test');
  assert.equal(await validAppToken(request(token)), true);
  assert.equal(await validAppToken(request('x'.repeat(43))), false);
  assert.equal(await validAppToken(new Request('http://geza.test/')), false);
  await revokeAppToken(request(token));
  assert.equal(await validAppToken(request(token)), false);
});

test('search, cards and interactions describe a series with its episodes', async () => {
  const suffix = crypto.randomUUID().replaceAll('-', '');
  const actor = 'Actor ' + suffix;
  const ids: string[] = [];
  const add = async (sql: string, values: unknown[]) => {
    const id = (await query(sql + ' RETURNING id', values))[0].id as string;
    ids.push(id);
    return id;
  };
  let commenter: string | undefined;
  try {
    const show = await add("INSERT INTO media(kind,title,year,actors) VALUES('show',$1,2020,$2)", [
      'Show ' + suffix,
      [actor],
    ]);
    const season = await add("INSERT INTO media(kind,title,parent_id,season) VALUES('season','S1',$1,1)", [
      show,
    ]);
    const episode = await add(
      "INSERT INTO media(kind,title,parent_id,season,episode) VALUES('episode','E1',$1,1,1)",
      [show],
    );
    const wish = await add(
      "INSERT INTO media(kind,title,year,actors,bucketlist) VALUES('movie',$1,2021,$2,true)",
      ['Wish ' + suffix, [actor]],
    );
    await query("INSERT INTO ratings(media_id,rating,rated_at,source) VALUES($1,7,now(),'test')", [season]);
    await query(
      "INSERT INTO watches(media_id,source,source_id,watched_at) VALUES($1,'test',$2,'2024-05-01T20:00:00Z')",
      [episode, suffix],
    );
    const review = (
      await query(
        "INSERT INTO reviews(media_id,source,source_id,body,is_public) VALUES($1,'test',$2,$3,true) RETURNING id",
        [season, suffix, `Mit [[geza:a:${encodeURIComponent(actor)}:Jemand]]`],
      )
    )[0].id;
    commenter = (
      await query(
        "INSERT INTO review_commenters(email_hash,email_encrypted,name) VALUES($1,'x','Gast') RETURNING id",
        [suffix],
      )
    )[0].id;
    for (const [status, body] of [
      ['published', 'sichtbar'],
      ['spam', 'muell'],
    ])
      await query(
        "INSERT INTO review_comments(review_id,commenter_id,body,status,browser_hash,network_hash,created_at) VALUES($1,$2,$3,$4,'b','n','2199-01-01')",
        [review, commenter, body, status],
      );
    await query(
      "INSERT INTO review_reactions(review_id,browser_hash,reaction,network_hash,updated_at) VALUES($1,'b','love','n','2199-01-02')",
      [review],
    );

    const found = await appSearch(new URLSearchParams({ q: actor }));
    assert.deepEqual(found.persons, [{ name: actor, count: 2, actor: true, director: false }]);
    assert.equal(found.titles.length, 0);
    const byTitle = await appSearch(new URLSearchParams({ q: `${suffix} 2020` }));
    assert.equal(byTitle.titles.length, 1);
    assert.equal(byTitle.titles[0].watched, true);
    assert.equal((await appCards(new URLSearchParams({ q: suffix }))).items.length, 2);

    const cards = (await appCards(new URLSearchParams({ person: actor }))).items;
    assert.deepEqual(
      cards.map((c) => c.id),
      [wish, show],
    );
    assert.equal(cards[0].bucketlist, true);
    assert.equal(cards[0].watch_count, 0);
    assert.equal(cards[1].watch_count, 1);
    assert.deepEqual(cards[1].season_ratings, [{ season: 1, rating: 7 }]);
    assert.equal(cards[1].reviews[0].body, 'Mit Jemand');
    assert.equal(cards[1].reviews[0].comments.length, 1);
    assert.deepEqual(cards[1].reviews[0].reactions, { love: 1 });

    const single = (await appCards(new URLSearchParams({ id: season }))).items[0];
    assert.equal(single.watch_count, 1);

    const mine = (await appInteractions()).items.filter((i) => i.review_id === review);
    assert.deepEqual(
      mine.map((i) => i.type),
      ['reaction', 'comment'],
    );
  } finally {
    await query('DELETE FROM reviews WHERE media_id=ANY($1::bigint[])', [ids]);
    if (commenter) await query('DELETE FROM review_commenters WHERE id=$1', [commenter]);
    await query('DELETE FROM watches WHERE media_id=ANY($1::bigint[])', [ids]);
    await query('DELETE FROM ratings WHERE media_id=ANY($1::bigint[])', [ids]);
    for (const id of ids.reverse()) await query('DELETE FROM media WHERE id=$1', [id]);
  }
});
