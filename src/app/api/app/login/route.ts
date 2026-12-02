import { z } from 'zod';
import { checkAdminLogin } from '@/lib/admin-login';
import { appJson, createAppToken } from '@/lib/app-auth';

const schema = z.object({
  username: z.string().min(1).max(100),
  password: z.string().min(1).max(512),
  device: z.string().max(100).default(''),
});

// No origin check: nothing here relies on cookies, the caller has to know the password.
export async function POST(request: Request) {
  const input = schema.safeParse(await request.json().catch(() => null));
  if (!input.success) return appJson({ error: 'Bitte Eingaben prüfen.' }, 400);
  const result = await checkAdminLogin(input.data.username, input.data.password);
  if (result === 'limited')
    return appJson({ error: 'Zu viele Versuche. Bitte in 15 Minuten erneut versuchen.' }, 429);
  if (result === 'invalid') return appJson({ error: 'Benutzername oder Passwort stimmt nicht.' }, 401);
  return appJson({ token: await createAppToken(input.data.device) });
}
