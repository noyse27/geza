import { query } from '@/lib/db';
import { createSession, validOrigin } from '@/lib/auth';
import { safeNext } from '@/lib/security';
import { checkAdminLogin } from '@/lib/admin-login';
import { z } from 'zod';
import { cookies } from 'next/headers';
import { createInitialAdmin } from '@/lib/setup';
import { setSetting } from '@/lib/settings';
import { cleanNickname } from '@/lib/federation';
export async function POST(req: Request) {
  if (!validOrigin(req)) return Response.json({ error: 'Ungültige Anfrage' }, { status: 403 });
  const body = await req.json();
  if (body.action === 'setup') {
    const existing = await query('SELECT 1 FROM admin_account WHERE id=1');
    if (existing.length)
      return Response.json({ error: 'Der Admin wurde bereits angelegt.' }, { status: 409 });
    const data = z
      .object({
        username: z.string().trim().min(3).max(100),
        password: z.string().min(12).max(512),
        passwordConfirm: z.string().min(12).max(512),
        nickname: z.string().trim().max(60).nullish(),
      })
      .safeParse(body);
    if (!data.success) return Response.json({ error: 'Bitte Eingaben prüfen.' }, { status: 400 });
    if (data.data.password !== data.data.passwordConfirm)
      return Response.json({ error: 'Die Passwörter stimmen nicht überein.' }, { status: 400 });
    try {
      await createInitialAdmin(
        data.data.username,
        data.data.password,
        (await cookies()).get('geza_setup')?.value || '',
      );
    } catch (error) {
      return Response.json({ error: (error as Error).message }, { status: 409 });
    }
    const nickname = cleanNickname(data.data.nickname);
    if (nickname) await setSetting('INSTANCE_NICKNAME', nickname).catch(() => undefined);
    await createSession();
    return Response.json({ next: '/admin' });
  }
  const username = String(body.username || '').slice(0, 100),
    password = String(body.password || '').slice(0, 512);
  const result = await checkAdminLogin(username, password);
  if (result === 'limited')
    return Response.json(
      { error: 'Zu viele Versuche. Bitte in 15 Minuten erneut versuchen.' },
      { status: 429 },
    );
  if (result === 'invalid')
    return Response.json({ error: 'Benutzername oder Passwort stimmt nicht.' }, { status: 401 });
  await createSession();
  return Response.json({ next: safeNext(body.next) });
}
