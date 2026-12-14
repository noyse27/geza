import type { PoolClient } from 'pg';
import { pool, query } from './db';

export type ListKind = 'series' | 'special';
export type MaintenanceList = { id: string; title: string; members: number };

export class ListMaintenanceError extends Error {}

export async function maintenanceLists(kind: ListKind) {
  if (kind === 'series')
    return query<MaintenanceList>(
      `SELECT fs.id::text,fs.title,count(fsm.media_id)::int AS members
       FROM film_series fs LEFT JOIN film_series_members fsm ON fsm.series_id=fs.id
       GROUP BY fs.id ORDER BY fs.title,fs.id`,
    );
  return query<MaintenanceList>(
    `SELECT sc.id::text,sc.title,count(scm.media_id)::int AS members
     FROM special_collections sc LEFT JOIN special_collection_members scm ON scm.special_id=sc.id
     GROUP BY sc.id ORDER BY sc.title,sc.id`,
  );
}

export async function convertList(kind: ListKind, id: string) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = kind === 'series' ? await seriesToSpecial(client, id) : await specialToSeries(client, id);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function seriesToSpecial(client: PoolClient, id: string) {
  const source = (
    await client.query<{ title: string }>('SELECT title FROM film_series WHERE id=$1 FOR UPDATE', [id])
  ).rows[0];
  if (!source) throw new ListMaintenanceError('Filmreihe nicht gefunden.');
  if ((await client.query('SELECT 1 FROM special_collections WHERE title=$1', [source.title])).rowCount)
    throw new ListMaintenanceError('Eine Spezialliste mit diesem Namen existiert bereits.');
  const conflicts = Number(
    (
      await client.query<{ count: string }>(
        `SELECT count(*) FROM film_series_members source
         WHERE source.series_id=$1 AND
           (SELECT count(*) FROM special_collection_members existing WHERE existing.media_id=source.media_id)>=2`,
        [id],
      )
    ).rows[0].count,
  );
  if (conflicts)
    throw new ListMaintenanceError(
      `${conflicts} ${conflicts === 1 ? 'Film ist' : 'Filme sind'} bereits zwei Speziallisten zugeordnet. Bitte diese Zuordnungen zuerst bearbeiten.`,
    );
  const target = (
    await client.query<{ id: string }>('INSERT INTO special_collections(title) VALUES($1) RETURNING id', [
      source.title,
    ])
  ).rows[0];
  await client.query(
    `INSERT INTO special_collection_members(special_id,media_id,position)
     SELECT $2,media_id,position FROM film_series_members WHERE series_id=$1 ORDER BY position,media_id`,
    [id, target.id],
  );
  await client.query('DELETE FROM film_series WHERE id=$1', [id]);
  return { id: target.id, kind: 'special' as const, title: source.title };
}

async function specialToSeries(client: PoolClient, id: string) {
  const source = (
    await client.query<{ title: string }>('SELECT title FROM special_collections WHERE id=$1 FOR UPDATE', [
      id,
    ])
  ).rows[0];
  if (!source) throw new ListMaintenanceError('Spezialliste nicht gefunden.');
  if ((await client.query('SELECT 1 FROM film_series WHERE title=$1', [source.title])).rowCount)
    throw new ListMaintenanceError('Eine Filmreihe mit diesem Namen existiert bereits.');
  const conflicts = Number(
    (
      await client.query<{ count: string }>(
        `SELECT count(*) FROM special_collection_members source
         WHERE source.special_id=$1 AND EXISTS(
           SELECT 1 FROM film_series_members existing WHERE existing.media_id=source.media_id
         )`,
        [id],
      )
    ).rows[0].count,
  );
  if (conflicts)
    throw new ListMaintenanceError(
      `${conflicts} ${conflicts === 1 ? 'Film gehört' : 'Filme gehören'} bereits zu einer Filmreihe. Bitte diese Zuordnungen zuerst bearbeiten.`,
    );
  const target = (
    await client.query<{ id: string }>('INSERT INTO film_series(title) VALUES($1) RETURNING id', [
      source.title,
    ])
  ).rows[0];
  await client.query(
    `INSERT INTO film_series_members(series_id,media_id,position)
     SELECT $2,media_id,position FROM special_collection_members WHERE special_id=$1 ORDER BY position,media_id`,
    [id, target.id],
  );
  await client.query('DELETE FROM special_collections WHERE id=$1', [id]);
  return { id: target.id, kind: 'series' as const, title: source.title };
}
