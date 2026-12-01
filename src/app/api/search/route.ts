import { searchCatalog, searchEverywhere } from '@/lib/catalog';
import { isAdmin } from '@/lib/auth';
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams,
    admin = await isAdmin();
  // Die Universalsuche umfasst private Bereiche und ist deshalb Admins vorbehalten.
  const result =
    admin && params.get('scope') === 'all'
      ? await searchEverywhere(params.get('q') || '', params.get('live') === '1' ? 5 : 30)
      : await searchCatalog(params, admin);
  return Response.json(result, {
    headers: { 'Cache-Control': 'private, no-store', 'Server-Timing': `search;dur=${result.elapsed}` },
  });
}
