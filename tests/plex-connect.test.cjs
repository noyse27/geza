const { test } = require('node:test');
const assert = require('node:assert/strict');
require('tsx/cjs');
const { NextRequest } = require('next/server');
process.env.SESSION_SECRET = 'test'.repeat(12);
process.env.PUBLIC_URL = 'https://example.test';
const { decrypt, encrypt } = require('../src/lib/security.ts');
const { localAccount, historyAccount } = require('../src/lib/plex-connection.ts');
const accounts = [
  { id: 1, name: 'Owner' },
  { id: 23, name: 'Other' },
];
const user = { id: 42, username: 'owner' };
test('Plex resolves the owner without mapping unknown accounts to them', () => {
  assert.equal(localAccount(accounts, '1'), '1');
  assert.equal(localAccount(accounts, '23', user), '23');
  assert.equal(localAccount(accounts, '42', user), '1');
  assert.throws(() => localAccount(accounts, '99', user));
  assert.throws(() => localAccount(accounts, '42', { ...user, username: 'Other' }));
});
test('Plex PIN, owned server selection, encrypted settings, legacy mapping and disconnect', async (t) => {
  const db = new Map();
  t.mock.method(require('next/headers'), 'cookies', async () => ({ get: () => ({ value: 'session' }) }));
  t.mock.method(require('../src/lib/db.ts').pool, 'query', async (sql, [key, value] = []) => {
    if (sql.includes('FROM sessions')) return { rows: [{}] };
    if (sql.includes('FROM settings')) return { rows: db.has(key) ? [{ value: db.get(key) }] : [] };
    if (sql.includes('INSERT INTO settings')) {
      if (Array.isArray(key)) key.forEach((k, i) => db.set(k, value[i]));
      else db.set(key, value);
    }
    return { rows: [{}] };
  });
  let authorized = false;
  const resource = {
    name: 'Server',
    owned: true,
    provides: 'server',
    clientIdentifier: 'uuid',
    connections: [{ uri: 'https://test.plex.direct' }],
  };
  t.mock.method(global, 'fetch', async (url) => {
    const result = {
      '/api/v2/pins': { id: 7, code: 'pin' },
      '/api/v2/pins/7': { authToken: authorized ? 'private-token' : null },
      '/api/v2/resources': [resource, { ...resource, owned: false, clientIdentifier: 'other' }],
      '/api/v2/user': user,
      '/identity': { MediaContainer: { machineIdentifier: 'uuid' } },
      '/': { MediaContainer: { machineIdentifier: 'uuid', friendlyName: 'Server' } },
      '/accounts': { MediaContainer: { Account: accounts } },
    }[new URL(url).pathname];
    assert.ok(result);
    return Response.json(result);
  });
  const { POST } = require('../src/app/api/admin/plex-connect/route.ts');
  let cookie = '';
  async function call(action, id, status = 200) {
    const origin = process.env.PUBLIC_URL;
    const res = await POST(
      new NextRequest(origin + '/api/admin/plex-connect', {
        method: 'POST',
        headers: { origin, cookie },
        body: JSON.stringify({ action, id }),
      }),
    );
    cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    const data = await res.json();
    assert.equal(res.status, status, JSON.stringify(data));
    assert.ok(!JSON.stringify(data).includes('private-token'));
    return data;
  }
  assert.match((await call('start')).url, /code=pin/);
  assert.equal((await call('poll')).pending, true);
  authorized = true;
  assert.deepEqual((await call('poll')).servers, [{ name: 'Server', id: 'uuid' }]);
  await call('connect', 'other', 400);
  assert.equal(db.size, 0);
  await call('connect', 'uuid');
  assert.equal(decrypt(db.get('PLEX_TOKEN')), 'private-token');
  assert.equal(decrypt(db.get('PLEX_ACCOUNT_ID')), '42');
  assert.equal((await call('test')).local, '1');
  assert.equal(await historyAccount(), '1');
  assert.equal(await historyAccount(), '1');
  db.set('PLEX_ACCOUNT_ID', encrypt('23'));
  assert.equal(await historyAccount(), '23');
  await call('disconnect');
  assert.equal(decrypt(db.get('PLEX_TOKEN')), '');
  assert.equal(await historyAccount(), '');
});
