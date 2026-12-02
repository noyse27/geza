import { randomBytes } from 'node:crypto';
import { query } from './db';
import { digest } from './security';

// Tokens that stay unused this long stop working.
const IDLE_LIMIT = '180 days';

const bearer = (request: Request) =>
  /^Bearer ([A-Za-z0-9_-]{32,128})$/.exec(request.headers.get('authorization') || '')?.[1];

export async function createAppToken(device: string) {
  const token = randomBytes(32).toString('base64url');
  await query(`DELETE FROM app_tokens WHERE last_used_at<now()-interval '${IDLE_LIMIT}'`);
  await query('INSERT INTO app_tokens(token_hash,device) VALUES($1,$2)', [digest(token), device]);
  return token;
}

export async function validAppToken(request: Request) {
  const token = bearer(request);
  if (!token) return false;
  const rows = await query(
    `UPDATE app_tokens SET last_used_at=now() WHERE token_hash=$1 AND last_used_at>now()-interval '${IDLE_LIMIT}' RETURNING 1`,
    [digest(token)],
  );
  return rows.length > 0;
}

export async function revokeAppToken(request: Request) {
  const token = bearer(request);
  if (token) await query('DELETE FROM app_tokens WHERE token_hash=$1', [digest(token)]);
}

export const appJson = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function appRead(request: Request, load: (params: URLSearchParams) => Promise<unknown>) {
  if (!(await validAppToken(request))) return appJson({ error: 'Bitte erneut anmelden.' }, 401);
  return appJson(await load(new URL(request.url).searchParams));
}
