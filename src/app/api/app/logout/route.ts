import { appJson, revokeAppToken } from '@/lib/app-auth';
export async function POST(request: Request) {
  await revokeAppToken(request);
  return appJson({ ok: true });
}
