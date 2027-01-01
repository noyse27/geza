import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { calendar, summarize, comparison } from '../src/lib/recap';
import { renderRecap } from '../src/lib/recap-image';

test('Januarhinweis nach Berliner Ortszeit', () => {
  for (const [date, expected] of [
    ['2026-12-31T22:59Z', null],
    ['2026-12-31T23:00Z', 2026],
    ['2027-01-07T22:59Z', 2026],
    ['2027-01-07T23:00Z', null],
  ] as const)
    assert.equal(calendar(new Date(date)).banner, expected);
});

const movie = {
  year: 2026,
  id: '1',
  kind: 'movie',
  series: null,
  genres: ['Drama'],
  poster: null,
  minutes: 240,
  views: 2,
};
const episode = { ...movie, kind: 'episode', series: '4', minutes: 90, id: '3' };
test('Titel, Wiedergaben und Vorjahreszeit', () => {
  const recap = summarize(2026, [
    movie,
    { ...movie, id: '2', genres: ['Documentary'], minutes: 60, views: 1 },
    episode,
    { ...episode, id: '5' },
    { ...movie, year: 2025 },
  ])!;
  assert.deepEqual([recap.films, recap.docs, recap.shows, recap.episodes, recap.hours], [1, 1, 1, 4, 8]);
  assert.equal(comparison(recap), '4 Stunden mehr als 2025');
  assert.equal(comparison({ ...recap, delta: -1 }), '1 Stunde weniger als 2025');
  assert.equal(summarize(2026, [movie])?.delta, null);
  assert.equal(summarize(2026, [{ ...movie, minutes: 0 }])?.hours, null);
  assert.equal(summarize(2025, [movie]), null);
});
test('Cover mischen Filme, Serien und Dokus unabhängig von der Reihenfolge der Sichtungen', () => {
  const shows = Array.from({ length: 15 }, (_, i) => ({
    ...episode,
    series: String(i),
    poster: 'Serie' + i,
  }));
  const films = shows.map((_, i) => ({ ...movie, poster: 'Film' + i }));
  const docs = films.map((m, i) => ({ ...m, genres: ['Doku'], poster: 'Doku' + i }));
  const covers = summarize(2026, [...shows, ...films, ...docs])!.covers;
  assert.deepEqual(covers.slice(0, 4), ['Film0', 'Serie0', 'Doku0', 'Film1']);
  assert.equal(covers.length, 12);
  for (const [prefix, count] of [
    ['Film', 6],
    ['Serie', 3],
    ['Doku', 3],
  ] as const)
    assert.equal(covers.filter((c) => c.startsWith(prefix)).length, count);
  assert.equal(summarize(2026, films)!.covers.length, 12);
  assert.deepEqual(
    summarize(2026, [
      episode,
      { ...episode, poster: 'Staffel1' },
      { ...episode, poster: 'Staffel2' },
      { ...movie, poster: 'Film' },
      { ...movie, poster: 'Film' },
    ])!.covers,
    ['Film', 'Staffel1'],
  );
});

test('PNG für Feed und Story mit und ohne Cover', async () => {
  const art = await sharp('assets/demo/covers/1.jpg').resize(310, 465).jpeg().toBuffer();
  for (const story of [false, true]) {
    const response = await renderRecap(summarize(2026, [movie])!, story, story ? [art] : []);
    const meta = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
    assert.deepEqual([meta.format, meta.width, meta.height], ['png', 1080, story ? 1920 : 1350]);
  }
});
