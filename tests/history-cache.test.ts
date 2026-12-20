import test from 'node:test';
import assert from 'node:assert/strict';
import { usableHistoryCache } from '../src/lib/history-cache';

const page = (...ids: string[]) => ({ items: ids.map((watch_id) => ({ watch_id })), cursor: null });
const saved = (result = page('3', '2', '1'), savedAt = 1000) => ({ result, scroll: 400, savedAt });

test('history cache is reused for the unchanged list (Back restores scroll position)', () => {
  assert.equal(usableHistoryCache(saved(), 0, page('3', '2', '1'), 2000), true);
  // Deeper pages loaded by scrolling do not matter, only the newest entry does.
  assert.equal(usableHistoryCache(saved(page('3', '2', '1', '0')), 0, page('3', '2'), 2000), true);
});

test('history cache is dropped when a newer viewing exists on the server', () => {
  assert.equal(usableHistoryCache(saved(), 0, page('4', '3', '2'), 2000), false);
  assert.equal(usableHistoryCache(saved(page()), 0, page('1'), 2000), false);
});

test('history cache is dropped after local edits, when too old or malformed', () => {
  assert.equal(usableHistoryCache(saved(undefined, 1000), 1500, page('3'), 2000), false);
  assert.equal(usableHistoryCache(saved(undefined, 1000), 0, page('3'), 1000 + 31 * 60 * 1000), false);
  assert.equal(usableHistoryCache(null, 0, page('3')), false);
  assert.equal(usableHistoryCache({ scroll: 1 }, 0, page('3')), false);
});
