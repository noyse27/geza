import { getRecap } from '@/lib/recap';
import { renderRecap } from '@/lib/recap-image';
export async function GET(req: Request, { params }: { params: Promise<{ year: string }> }) {
  const recap = await getRecap((await params).year);
  if (!recap) return new Response(null, { status: 404 });
  return renderRecap(recap, new URL(req.url).searchParams.get('format') === 'story');
}
