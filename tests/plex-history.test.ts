import test from 'node:test';
import assert from 'node:assert/strict';
import { plexHistoryPath } from '../src/lib/plex-history';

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
