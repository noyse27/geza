import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { isDemo, demoBlocked } from '@/lib/demo-mode';
import { isAdmin, validOrigin } from '@/lib/auth';
import { getSetting, setSetting } from '@/lib/settings';
import { redact } from '@/lib/logging';
import { trimTrailingSlashes } from '@/lib/jellyfin-ids';
import {
  isJellyfinId,
  jellyfinConfig,
  jellyfinRequest,
  normalizeJellyfinId,
  requireJellyfinConfig,
} from '@/lib/jellyfin';
import { requestJellyfinSync } from '@/lib/jellyfin-sync';

const headers = { 'Cache-Control': 'no-store' };
const settingsSchema = z.object({
  JELLYFIN_URL: z
    .string()
    .trim()
    .max(500)
    .refine(
      (value) => !value || /^https?:\/\/[^\s/]+/i.test(value),
      'Die URL muss mit http:// oder https:// beginnen.',
    ),
  JELLYFIN_API_KEY: z.string().trim().max(200),
  JELLYFIN_USER_ID: z
    .string()
    .trim()
    .refine((value) => !value || isJellyfinId(normalizeJellyfinId(value)), 'Die Benutzer-ID ist ungültig.'),
  JELLYFIN_PUSH_WATCHED: z.enum(['0', '1']),
});

export async function POST(req: Request) {
  if (!(await isAdmin())) return Response.json({ error: 'Anmeldung erforderlich' }, { status: 401 });
  if (!validOrigin(req)) return Response.json({ error: 'Ungültige Anfrage' }, { status: 403 });
  if (isDemo()) return demoBlocked();
  try {
    const body = await req.json();
    if (body.action === 'save') {
      const data = settingsSchema.parse(body.data);
      for (const [key, value] of Object.entries(data)) {
        if (key === 'JELLYFIN_PUSH_WATCHED' || value)
          await setSetting(key, key === 'JELLYFIN_USER_ID' ? normalizeJellyfinId(value) : value);
      }
      return Response.json({ ok: true, message: 'Jellyfin-Verbindung gespeichert.' }, { headers });
    }
    if (body.action === 'generate-secret') {
      const secret = randomBytes(32).toString('base64url');
      await setSetting('JELLYFIN_WEBHOOK_SECRET', secret);
      return Response.json({ ok: true, settings: { JELLYFIN_WEBHOOK_SECRET: secret } }, { headers });
    }
    if (body.action === 'test') {
      // Test the values from the form, so they can be checked before saving.
      const data = settingsSchema.partial().parse(body.data || {});
      const saved = await jellyfinConfig();
      const url = trimTrailingSlashes(data.JELLYFIN_URL || (await getSetting('JELLYFIN_URL')));
      const key = data.JELLYFIN_API_KEY || (await getSetting('JELLYFIN_API_KEY'));
      if (!url || !key) throw Error('Bitte URL und API-Key eintragen.');
      const config = { url, key, userId: saved?.userId || '' };
      const info = await jellyfinRequest<{ ServerName?: string; Version?: string }>('/System/Info', {
        config,
        purpose: 'admin-test',
      });
      const users = (
        await jellyfinRequest<{ Id: string; Name: string }[]>('/Users', { config, purpose: 'admin-test' })
      ).map((user) => ({ id: normalizeJellyfinId(user.Id), name: user.Name }));
      const wanted = normalizeJellyfinId(data.JELLYFIN_USER_ID || (await getSetting('JELLYFIN_USER_ID')));
      const user = users.find((entry) => entry.id === wanted);
      return Response.json(
        {
          ok: true,
          users,
          message: `Verbunden mit ${info?.ServerName || 'Jellyfin'} ${info?.Version || ''}. ${
            user
              ? `Benutzer: ${user.name}.`
              : 'Bitte unten den gewünschten Benutzer auswählen; die Benutzer-ID ist noch nicht eingestellt oder unbekannt.'
          }`.replace(/\s+/g, ' '),
        },
        { headers },
      );
    }
    if (body.action === 'sync') {
      await requireJellyfinConfig();
      await requestJellyfinSync();
      return Response.json(
        {
          ok: true,
          message: 'Jellyfin-Abgleich eingeplant. Fortschritt und Ergebnis erscheinen im Aufgabenprotokoll.',
        },
        { headers },
      );
    }
    return Response.json({ error: 'Unbekannte Aktion' }, { status: 400 });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof z.ZodError
            ? error.issues[0]?.message || 'Bitte Eingaben prüfen.'
            : String(redact((error as Error).message)),
      },
      { status: 400 },
    );
  }
}
