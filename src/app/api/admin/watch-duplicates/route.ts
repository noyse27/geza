import { createHash } from 'node:crypto';
import { isAdmin, validOrigin } from '@/lib/auth';
import { isDemo, demoBlocked } from '@/lib/demo-mode';
import { pool } from '@/lib/db';
import { candidates, planDuplicates, type Watch } from '@/lib/watch-duplicates';

export async function POST(request: Request) {
  if (!(await isAdmin())) return Response.json({ error: 'Anmeldung erforderlich' }, { status: 401 });
  if (!validOrigin(request)) return Response.json({ error: 'Ungültige Anfrage' }, { status: 403 });
  if (isDemo()) return demoBlocked();
  const body = await request.json().catch(() => null);
  if (body?.action !== 'preview' && body?.action !== 'cleanup')
    return Response.json({ error: 'Ungültige Aktion' }, { status: 400 });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const cleanup = body.action === 'cleanup';
    if (cleanup) {
      await client.query("SET LOCAL lock_timeout='4s'");
      await client.query('LOCK TABLE watches IN SHARE ROW EXCLUSIVE MODE');
    }
    const pairs = planDuplicates((await client.query<Watch>(candidates)).rows);
    const token = createHash('sha256').update(JSON.stringify(pairs)).digest('hex');
    if (!cleanup) {
      await client.query('COMMIT');
      return Response.json({ pairs, token });
    }
    if (body.token !== token) {
      await client.query('ROLLBACK');
      return Response.json(
        { error: 'Die Treffer haben sich geändert. Bitte erneut suchen.' },
        { status: 409 },
      );
    }
    const ids = pairs.map((p) => p.remove.id);
    // Every affected title retains a watch. Its Rumpelkammer membership cannot change.
    // Avoid walking the entire series tree for every single deleted episode.
    await client.query("SET LOCAL geza.skip_rumpel='on'");
    const deleted = await client.query('DELETE FROM watches WHERE id=ANY($1::bigint[])', [ids]);
    if (deleted.rowCount !== ids.length) throw Error('Unvollständige Bereinigung');
    await client.query(
      `SELECT refresh_season_completions(ARRAY(
 SELECT DISTINCT CASE WHEN p.kind='show' THEN p.id ELSE p.parent_id END
 FROM media m JOIN media p ON p.id=m.parent_id WHERE m.kind='episode' AND m.id=ANY($1::bigint[])))`,
      [Array.from(new Set(pairs.map((p) => p.keep.media_id)))],
    );
    await client.query('COMMIT');
    return Response.json({ removed: deleted.rowCount });
  } catch (error) {
    await client.query('ROLLBACK');
    const code = (error as { code?: string })?.code;
    console.error('Fehler bei der Duplikatprüfung', body.action, code);
    const message =
      code === '57014'
        ? 'Zeitlimit der Datenbank überschritten.'
        : code === '55P03' || code === '40P01'
          ? 'Die Datenbank ist gerade belegt. Bitte nach dem laufenden Import erneut versuchen.'
          : 'Datenbankfehler bei der Duplikatprüfung. Bitte Serverprotokoll prüfen.';
    return Response.json({ error: message }, { status: 503 });
  } finally {
    client.release();
  }
}
