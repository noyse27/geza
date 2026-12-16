import { isDemo, demoBlocked } from '@/lib/demo-mode';
import { logContext, logEvent } from '@/lib/logging';
import { getSetting } from '@/lib/settings';
import { constantEqual, digest } from '@/lib/security';
import { pool } from '@/lib/db';
import { isJellyfinId, normalizeJellyfinId } from '@/lib/jellyfin';
import { parseJellyfinWebhook } from '@/lib/jellyfin-webhook';

const MAX_BODY = 256 * 1024;
const SOURCE = 'jellyfin-webhook';

export async function POST(req: Request, { params }: { params: Promise<{ secret: string }> }) {
  if (isDemo()) return demoBlocked();
  const requestId = crypto.randomUUID();
  return logContext.run({ requestId, method: req.method, path: '/api/jellyfin/[secret]' }, async () => {
    const respond = async (
      status: number,
      message: string,
      body?: Record<string, unknown>,
      details: Record<string, unknown> = {},
    ) => {
      await logEvent(status >= 400 ? 'error' : 'info', SOURCE, message, { status, ...details });
      return Response.json(body || { error: message, requestId }, {
        status,
        headers: { 'X-Request-ID': requestId },
      });
    };
    await logEvent('info', SOURCE, 'Jellyfin-Webhook empfangen', {
      contentType: req.headers.get('content-type'),
      contentLength: req.headers.get('content-length'),
    });
    try {
      const expected = await getSetting('JELLYFIN_WEBHOOK_SECRET');
      if (!expected || !constantEqual((await params).secret, expected))
        return respond(401, 'Jellyfin-Webhook abgewiesen: Geheimnis fehlt oder stimmt nicht überein');
      const user = normalizeJellyfinId(await getSetting('JELLYFIN_USER_ID'));
      if (!isJellyfinId(user))
        return respond(503, 'Jellyfin-Webhook nicht eingerichtet: Benutzer-ID fehlt oder ist ungültig');
      const reader = req.body?.getReader();
      if (!reader) return respond(400, 'Jellyfin-Webhook enthält keinen lesbaren Request-Body');
      let size = 0;
      const chunks: Uint8Array[] = [];
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BODY) {
          await reader.cancel();
          return respond(413, 'Jellyfin-Webhook überschreitet die maximale Größe von 256 KiB');
        }
        chunks.push(value);
      }
      const decision = parseJellyfinWebhook(JSON.parse(Buffer.concat(chunks).toString()));
      if (decision.action === 'ignore')
        return respond(
          200,
          'Jellyfin-Ereignis wird nicht verarbeitet',
          { ignored: true },
          { reason: decision.reason },
        );
      const event = decision.event;
      if (event.userId !== user)
        return respond(200, 'Jellyfin-Ereignis eines anderen Benutzers ignoriert', { ignored: true });
      // Playback end and the following "user data saved" notification describe the same viewing.
      const fingerprint = digest(JSON.stringify([event.event, event.userId, event.itemId]));
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [fingerprint]);
        const recent = await client.query(
          "SELECT 1 FROM jobs WHERE kind='jellyfin' AND payload->>'fingerprint'=$1 AND updated_at>now()-interval '2 minutes'",
          [fingerprint],
        );
        if (!recent.rowCount)
          await client.query("INSERT INTO jobs(kind,payload) VALUES('jellyfin',$1)", [
            JSON.stringify({
              requestId,
              event: event.event,
              itemId: event.itemId,
              manual: event.manual,
              receivedAt: new Date().toISOString(),
              eventId: crypto.randomUUID(),
              fingerprint,
            }),
          ]);
        await client.query('COMMIT');
        return respond(
          202,
          recent.rowCount
            ? 'Doppeltes Jellyfin-Ereignis erkannt; kein neuer Auftrag'
            : 'Jellyfin-Webhook angenommen und zur Verarbeitung vorgemerkt',
          { accepted: true },
          { event: event.event, itemId: event.itemId, itemType: event.itemType },
        );
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      return respond(
        error instanceof SyntaxError || error instanceof TypeError ? 400 : 503,
        'Jellyfin-Webhook konnte nicht verarbeitet werden',
        undefined,
        { error: error instanceof SyntaxError ? new Error('Ungültiges JSON im Webhook-Payload') : error },
      );
    }
  });
}

export async function GET() {
  await logEvent('warn', SOURCE, 'Webhook per GET aufgerufen; Jellyfin muss POST senden', {
    method: 'GET',
    path: '/api/jellyfin/[secret]',
    status: 405,
  });
  return Response.json(
    { error: 'Dieser Endpunkt erwartet einen Jellyfin-Webhook per POST.' },
    { status: 405, headers: { Allow: 'POST' } },
  );
}
