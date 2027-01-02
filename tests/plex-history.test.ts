import test from 'node:test';
import assert from 'node:assert/strict';
import { plexHistoryPath } from '../src/lib/plex-history';
import { planDuplicates, type Watch } from '../src/lib/watch-duplicates';

function view(id: number, seconds: number, source = 'plex', extra: Partial<Watch> = {}): Watch {
  return {
    id: String(id),
    created: String(id),
    media_id: '1',
    title: 'Film',
    day: '2026-12-19',
    local: '',
    micros: String(seconds * 1000000),
    source,
    time_estimated: false,
    ...extra,
  };
}

test('duplicate preview prefers automatic events, then precise sources and older records', () => {
  const manual = view(1, 0, 'geza');
  const estimated = view(2, 1, 'plex', { time_estimated: true });
  const exact = view(3, 600, 'jellyfin');
  assert.deepEqual(planDuplicates([manual, estimated]), [{ keep: estimated, remove: manual }]);
  assert.deepEqual(planDuplicates([manual, estimated, exact]), [
    { keep: exact, remove: manual },
    { keep: exact, remove: estimated },
  ]);
  assert.equal(planDuplicates([view(5, 0), view(4, 1)])[0].keep.id, '4');
});

test('ten minutes inclusive, never across days, titles or a chain of nearby events', () => {
  assert.equal(planDuplicates([view(1, 0), view(2, 600), view(3, 601)]).length, 1);
  assert.deepEqual(planDuplicates([view(1, 0), view(2, 601)]), []);
  assert.deepEqual(planDuplicates([view(1, 0), view(2, 1, 'plex', { day: '2026-12-20' })]), []);
  assert.deepEqual(planDuplicates([view(1, 0), view(2, 0, 'plex', { media_id: '2' })]), []);
});

const query = (path: string) => decodeURIComponent(path.split('?')[1]);

test('Plex history filters with the operator in the parameter name (HTTP 400 regression)', () => {
  const path = plexHistoryPath('1', 1797335553);
  assert.ok(path.startsWith('/status/sessions/history/all?'));
  assert.equal(path, '/status/sessions/history/all?accountID=1&sort=viewedAt%3Aasc&viewedAt%3E=1797335553');
  assert.ok(query(path).split('&').includes('viewedAt>=1797335553'));
  // The rejected form was viewedAt=>=<timestamp>.
  assert.ok(!path.includes('viewedAt=%3E'));
  assert.ok(!query(path).includes('viewedAt=>'));
});

test('Plex history without a cursor sends no time filter and no account when none is known', () => {
  assert.equal(plexHistoryPath('23'), '/status/sessions/history/all?accountID=23&sort=viewedAt%3Aasc');
  assert.equal(plexHistoryPath('', 0), '/status/sessions/history/all?sort=viewedAt%3Aasc');
  assert.ok(!plexHistoryPath('1', Number.NaN).includes('viewedAt%3E'));
});
