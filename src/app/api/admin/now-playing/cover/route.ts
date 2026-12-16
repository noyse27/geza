import { isDemo, demoBlocked } from '@/lib/demo-mode';
import { isAdmin } from '@/lib/auth';
import { getSetting } from '@/lib/settings';
import { validPlexCoverPath } from '@/lib/plex-cover';
import { isJellyfinId, jellyfinConfig } from '@/lib/jellyfin';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
async function jellyfinCover(id: string | null, headers: Record<string, string>) {
  const config = await jellyfinConfig();
  if (!config) return new Response(null, { status: 404, headers });
  if (!isJellyfinId(id)) return new Response(null, { status: 400, headers });
  const response = await fetch(`${config.url}/Items/${id}/Images/Primary?maxHeight=600`, {
    headers: { Authorization: `MediaBrowser Token="${config.key}"`, Accept: 'image/*' },
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() || '';
  if (!response.ok || !IMAGE_TYPES.includes(type)) {
    await response.body?.cancel();
    return new Response(null, { status: 502, headers });
  }
  return new Response(response.body, { headers: { ...headers, 'Content-Type': type } });
}

export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  if (isDemo()) return demoBlocked();
  const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
  if (!(await isAdmin())) return new Response(null, { status: 401, headers });
  const params = new URL(req.url).searchParams;
  if (params.get('source') === 'jellyfin')
    return jellyfinCover(params.get('id'), headers).catch(() => new Response(null, { status: 502, headers }));
  const path = params.get('path');
  if (!validPlexCoverPath(path)) return new Response(null, { status: 400, headers });
  try {
    const [base, token] = await Promise.all([getSetting('PLEX_URL'), getSetting('PLEX_TOKEN')]);
    if (!base || !token) return new Response(null, { status: 404, headers });
    const response = await fetch(new URL(path, base), {
      headers: { 'X-Plex-Token': token, Accept: 'image/*' },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() || '';
    if (!response.ok || !IMAGE_TYPES.includes(type)) {
      await response.body?.cancel();
      return new Response(null, { status: 502, headers });
    }
    return new Response(response.body, { headers: { ...headers, 'Content-Type': type } });
  } catch {
    return new Response(null, { status: 502, headers });
  }
}
