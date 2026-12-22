import { digest } from './security';
import { getSetting, setSetting } from './settings';

export const clientId = () => digest('geza-plex:' + process.env.SESSION_SECRET).slice(0, 32);

export async function cloud(path: string, token?: string, method = 'GET') {
  const res = await fetch('https://plex.tv/api/v2/' + path, {
    method,
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
    headers: {
      Accept: 'application/json',
      'X-Plex-Product': 'Geza',
      'X-Plex-Version': '1.0',
      'X-Plex-Client-Identifier': clientId(),
      ...(token ? { 'X-Plex-Token': token } : {}),
    },
  });
  if (!res.ok) throw Error('Plex.tv HTTP ' + res.status);
  return res.json();
}

export async function server(url: string, path: string, token?: string) {
  const res = await fetch(new URL(path, url), {
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(6000),
    headers: {
      Accept: 'application/json',
      'X-Plex-Container-Size': '10000',
      ...(token ? { 'X-Plex-Token': token } : {}),
    },
  });
  if (!res.ok) throw Error('Plex-Server HTTP ' + res.status);
  return (await res.json()).MediaContainer;
}

type Account = { id: number; name: string };
export function localAccount(accounts: Account[], account: string, user?: { id: number; username: string }) {
  const direct = accounts.find((x) => String(x.id) === account);
  if (direct && Number(account) > 0) return String(direct.id);
  const owner = accounts.find((x) => x.id === 1);
  if (
    user &&
    String(user.id) === account &&
    owner?.name &&
    owner.name.toLowerCase() === user.username?.toLowerCase()
  )
    return '1';
  throw Error('Plex-Konto konnte dem Server nicht eindeutig zugeordnet werden.');
}

export async function inspectPlex(url: string, token: string, uuid: string, account: string) {
  const [root, list, user] = await Promise.all([
    server(url, '/', token),
    server(url, '/accounts', token),
    cloud('user', token),
  ]);
  if (!root.machineIdentifier || (uuid && root.machineIdentifier !== uuid))
    throw Error('Falscher Plex-Server');
  const local = localAccount(list.Account, account || String(user.id), user);
  const name = list.Account.find((x: Account) => String(x.id) === local).name;
  const same =
    String(user.id) === local || (local === '1' && name.toLowerCase() === user.username?.toLowerCase());
  return {
    local,
    name,
    global: same ? String(user.id) : account,
    uuid: root.machineIdentifier,
    title: root.friendlyName,
    thumb:
      same &&
      /^https:\/\/(?:[\w-]+\.)*plex\.tv\//.test(user.thumb) &&
      (!user.thumb.includes('?') || /\?c=\d+$/.test(user.thumb))
        ? user.thumb
        : '',
  };
}

// Cache only the verified mapping, scoped to the complete connection.
export async function historyAccount() {
  const [url, token, uuid, account, cache] = await Promise.all(
    ['PLEX_URL', 'PLEX_TOKEN', 'PLEX_SERVER_ID', 'PLEX_ACCOUNT_ID', 'PLEX_LOCAL_MAPPING'].map(getSetting),
  );
  if (!account) return '';
  const key = digest(JSON.stringify([url, token, uuid, account]));
  if (cache.startsWith(key + ':')) return cache.slice(key.length + 1);
  const list = await server(url, '/accounts', token);
  const direct = list.Account.some((x: Account) => String(x.id) === account);
  const local = localAccount(list.Account, account, direct ? undefined : await cloud('user', token));
  await setSetting('PLEX_LOCAL_MAPPING', key + ':' + local);
  return local;
}
