import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { isAdmin, validOrigin } from '@/lib/auth';
import { isDemo, demoBlocked } from '@/lib/demo-mode';
import { encrypt, decrypt } from '@/lib/security';
import { getSetting } from '@/lib/settings';
import { query } from '@/lib/db';
import { cloud, server, clientId, inspectPlex } from '@/lib/plex-connection';
import { requestPlexScan } from '@/lib/plex-jobs';

const path = '/api/admin/plex-connect';
const cookie = 'geza-plex-login';
type Resource = {
  owned: boolean;
  provides: string;
  name: string;
  clientIdentifier: string;
  connections: { uri: string }[];
};
async function resources(token: string): Promise<Resource[]> {
  return (await cloud('resources?includeHttps=1', token)).filter(
    (r: Resource) => r.owned && r.provides.split(',').includes('server'),
  );
}
async function save(values: Record<string, string>) {
  await query(
    'INSERT INTO settings(key,value) SELECT * FROM unnest($1::text[],$2::text[]) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
    [Object.keys(values), Object.values(values).map(encrypt)],
  );
}
export async function POST(req: NextRequest) {
  if (!(await isAdmin()) || !validOrigin(req))
    return Response.json({ error: 'Anmeldung erforderlich' }, { status: 403 });
  if (isDemo()) return demoBlocked();
  const fail = (error: string) => Response.json({ error }, { status: 400 });
  function reply(data: object, state?: object) {
    const res = NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });
    res.cookies.set(
      cookie,
      state ? encrypt(JSON.stringify({ ...state, expires: Date.now() + 300000 })) : '',
      {
        httpOnly: true,
        sameSite: 'strict',
        secure: req.nextUrl.protocol === 'https:',
        path,
        maxAge: state ? 300 : 0,
      },
    );
    return res;
  }
  try {
    const { action, id } = await req.json();
    if (action === 'cancel') return reply({});
    const [url, token, uuid, account] = await Promise.all(
      ['PLEX_URL', 'PLEX_TOKEN', 'PLEX_SERVER_ID', 'PLEX_ACCOUNT_ID'].map(getSetting),
    );
    if (action === 'test') return Response.json(await inspectPlex(url, token, uuid, account));
    if (action === 'disconnect') {
      await save({
        PLEX_URL: '',
        PLEX_TOKEN: '',
        PLEX_ACCOUNT_ID: '',
        PLEX_SERVER_ID: '',
        PLEX_LOCAL_MAPPING: '',
        PLEX_RESTORE_WATCHED: '0',
      });
      return reply({});
    }
    if (action === 'start') {
      const pin = await cloud('pins?strong=true', undefined, 'POST');
      const params = new URLSearchParams({
        clientID: clientId(),
        code: pin.code,
        'context[device][product]': 'Geza',
      });
      return reply({ url: 'https://app.plex.tv/auth#?' + params }, { pin: pin.id, code: pin.code });
    }
    const state = JSON.parse(decrypt(req.cookies.get(cookie)?.value || ''));
    if (!(state.expires > Date.now())) return fail('Anmeldung abgelaufen. Bitte erneut verbinden.');
    if (action === 'poll' && state.pin) {
      const pin = await cloud('pins/' + state.pin + '?code=' + encodeURIComponent(state.code));
      if (!pin.authToken) return Response.json({ pending: true });
      const servers = await resources(pin.authToken);
      if (!servers.length)
        return fail('Keine eigenen Plex-Server gefunden. Für den Verlauf sind Besitzerrechte erforderlich.');
      return reply(
        { servers: servers.map((r) => ({ name: r.name, id: r.clientIdentifier })) },
        { token: pin.authToken },
      );
    }
    if (action !== 'connect' || !state.token) return fail('Bitte erneut anmelden.');
    const selected = (await resources(state.token)).find((r) => r.clientIdentifier === id);
    if (!selected) return fail('Server nicht gefunden.');
    const candidates = selected.connections
      .map((c) => new URL(c.uri))
      .filter((u) => u.protocol === 'https:' && !u.username && !u.password)
      .map((u) => u.origin);
    if (uuid === id && url.startsWith('https://')) candidates.unshift(url);
    const address = await Promise.any(
      [...new Set(candidates)].map(async (u) => {
        if ((await server(u, '/identity')).machineIdentifier !== id) throw Error();
        return u;
      }),
    ).catch(() => null);
    if (!address)
      return fail('Keine sichere Verbindung möglich. Bitte die Serveradresse manuell konfigurieren.');
    const info = await inspectPlex(address, state.token, id, '');
    if (info.local !== '1') return fail('Serverbesitzer konnte nicht bestätigt werden.');
    const secret = await getSetting('PLEX_WEBHOOK_SECRET');
    await save({
      PLEX_URL: address,
      PLEX_TOKEN: state.token,
      PLEX_SERVER_ID: id,
      PLEX_ACCOUNT_ID: info.global,
      ...(!secret ? { PLEX_WEBHOOK_SECRET: randomBytes(32).toString('hex') } : {}),
      ...(uuid !== id || (account !== info.global && account !== info.local)
        ? { PLEX_HISTORY_SYNCED_AT: '', PLEX_SYNC_AT: '', PLEX_SCAN_SECTIONS: '', PLEX_RESTORE_WATCHED: '0' }
        : {}),
    });
    try {
      await query('UPDATE media SET plex_checked_at=NULL');
      await requestPlexScan();
    } catch {
      return reply({ warning: 'Verbunden. Bitte den Bibliotheks-Scan manuell starten.' });
    }
    return reply({ ok: true });
  } catch {
    return fail(
      'Plex-Anfrage fehlgeschlagen. Prüfe Verbindung, Konto und Server-ID oder starte die Anmeldung erneut.',
    );
  }
}
