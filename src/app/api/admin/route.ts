import { isDemo, demoBlocked } from '@/lib/demo-mode';
import { isAdmin, validOrigin } from '@/lib/auth';
import { query, pool } from '@/lib/db';
import { getSetting, setSetting, settingKeys } from '@/lib/settings';
import { requestPlexScan, scheduleNextScan } from '@/lib/plex-jobs';
import { processPlexScan } from '@/lib/plex-scan';
import { z } from 'zod';
import { reviewModule } from '@/lib/review-modules';
import { friendUrl } from '@/lib/friend-reviews';
import { ensurePlexId, fetchPlexReview, findPlex } from '@/lib/plex';
import { randomBytes } from 'node:crypto';
import { correctAssignment } from '@/lib/assignment';
import { deleteMedia } from '@/lib/delete-media';
import { normalizeCertification } from '@/lib/certification';
import {
  mergeFacetAlias,
  unmergeFacetAliases,
  releaseFacetTarget,
  FacetReleaseError,
  normalizeFacetArray,
  type FacetCategory,
} from '@/lib/facets';
import { fetchTmdbDetails, refreshProviderRatings } from '@/lib/providers';
import { saveProviderRating } from '@/lib/provider-ratings';
import { redact } from '@/lib/logging';
import { queueSeriesCatalog, syncSeriesCatalog } from '@/lib/series-catalog';
import { createManualWatch, refreshSeasonCompletionsForMedia } from '@/lib/manual-watches';
import { recordFeedEntrySafely } from '@/lib/feed';
import { acceptFriendship, removeFriend, requestFriendship } from '@/lib/federation';
import { DIAGNOSTIC_LOG_UNTIL } from '@/lib/diagnostics';
import { convertList, ListMaintenanceError } from '@/lib/list-maintenance';
export const maxDuration = 300;
const mediaSchema = z.object({
  title: z.string().min(1).max(500),
  original_title: z.string().max(500),
  year: z.number().int().min(1800).max(2200).nullable(),
  summary: z.string().max(20000),
  countries: z.array(z.string().max(100)).max(30),
  genres: z.array(z.string().max(100)).max(30),
  directors: z.array(z.string().max(200)).max(100),
  actors: z.array(z.string().max(200)).max(10),
  certification: z.string().max(40).nullable(),
  runtime: z.number().int().min(0).max(10000).nullable(),
});
export async function POST(req: Request) {
  if (!(await isAdmin())) return Response.json({ error: 'Anmeldung erforderlich' }, { status: 401 });
  if (!validOrigin(req)) return Response.json({ error: 'Ungültige Anfrage' }, { status: 403 });
  let requestedAction = '';
  try {
    const body = await req.json();
    requestedAction = body.action;
    if (
      isDemo() &&
      ![
        'delete-media',
        'assignment',
        'review-box-delete',
        'review-box-edit',
        'review-box-add',
        'friend-review',
        'media',
        'series-reorder',
        'special-reorder',
        'collection-delete',
        'collection-convert',
        'review',
        'watch',
        'watch-delete',
        'watch-create',
        'rating',
      ].includes(body.action)
    )
      return demoBlocked();
    if (body.action === 'delete-media') {
      const result = await deleteMedia(body.data);
      return Response.json(result, {
        status: result.error ? 400 : 200,
        headers: { 'Cache-Control': 'no-store' },
      });
    } else if (body.action === 'assignment') {
      if (!(await correctAssignment(body.data)))
        return Response.json(
          { error: 'Bitte eine vorhandene Serie und gültige Staffel/Episode auswählen.' },
          { status: 400 },
        );
    } else if (body.action === 'review-box-toggle') {
      const provider = z.string().min(1).max(100).parse(body.data?.provider);
      const enabled = z.boolean().parse(body.data?.enabled);
      if (!reviewModule(provider)?.discover) throw Error('Unbekanntes automatisches Modul');
      await query('UPDATE review_boxes SET automatic_enabled=$2 WHERE provider=$1', [provider, enabled]);
    } else if (body.action === 'review-box-delete') {
      const provider = z.string().min(1).max(100).parse(body.data?.provider);
      await query('DELETE FROM review_boxes WHERE provider=$1', [provider]);
    } else if (body.action === 'review-box-edit') {
      const provider = z.string().min(1).max(100).parse(body.data?.provider);
      if (reviewModule(provider)) throw Error('Name und Skala sind durch das Plugin vorgegeben');
      const name = z.string().trim().min(1).max(100).parse(body.data?.name);
      const scale = z.number().int().min(1).max(100).parse(body.data?.scale);
      const updated = await query(
        'UPDATE review_boxes SET name=$2,scale=$3 WHERE provider=$1 RETURNING provider',
        [provider, name, scale],
      );
      if (!updated.length) throw Error('Unbekannter Anbieter');
    } else if (body.action === 'review-box-add') {
      const provider = z.string().min(1).max(100).parse(body.data?.provider);
      const module = reviewModule(provider);
      if (module) {
        await query('INSERT INTO review_boxes(provider,name,scale) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [
          provider,
          module.name,
          module.scale,
        ]);
      } else {
        if (!/^custom-[a-z0-9-]{1,50}$/.test(provider)) throw Error('Unbekanntes Plugin');
        const name = z.string().trim().min(1).max(100).parse(body.data?.name);
        const scale = z.number().int().min(1).max(100).parse(body.data?.scale);
        await query('INSERT INTO review_boxes(provider,name,scale) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [
          provider,
          name,
          scale,
        ]);
      }
    } else if (body.action === 'friend-review') {
      const data = z
        .object({
          provider: z.string().min(1).max(100),
          url: z.string().max(2000),
          rating: z.number().min(0).max(100).nullable(),
        })
        .parse(body.data);
      const [box] = await query('SELECT * FROM review_boxes WHERE provider=$1', [data.provider]);
      if (!box || (data.rating !== null && data.rating > Number(box.scale)))
        throw Error('Ungültige Reviewbox');
      const url = friendUrl(data.provider, data.url);
      await query(
        `INSERT INTO friend_reviews(media_id,provider,url,rating,name,scale,manual,status,checked_at)
        SELECT $1,provider,$3,$4,name,scale,true,'manual',now() FROM review_boxes WHERE provider=$2
        ON CONFLICT(media_id,provider) DO UPDATE SET url=excluded.url,rating=excluded.rating,name=excluded.name,scale=excluded.scale,manual=true,status='manual',checked_at=now()`,
        [body.id, data.provider, url, url ? data.rating : null],
      );
    } else if (body.action === 'media') {
      const ids = z
        .object({
          imdb: z
            .string()
            .trim()
            .regex(/^(?:tt\d+)?$/),
          tmdb: z
            .string()
            .trim()
            .regex(/^(?:[1-9]\d*)?$/),
          tvdb: z
            .string()
            .trim()
            .regex(/^(?:[1-9]\d*)?$/),
        })
        .optional()
        .parse(body.data?.ids);
      const data = mediaSchema.parse(body.data);
      const series = z.string().max(300).optional().parse(body.data?.series)?.trim();
      const specials = [
        ...new Set(z.array(z.string().trim().min(1).max(300)).max(2).default([]).parse(body.data?.specials)),
      ];
      data.certification = normalizeCertification(data.certification) ?? null;
      const changed: string[] = [];
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(729383)');
        await client.query("SET LOCAL geza.facet_projection='on'");
        const {
          rows: [current],
        } = await client.query(
          'SELECT ids,countries,genres,original_countries,original_genres FROM media WHERE id=$1 FOR UPDATE',
          [body.id],
        );
        if (!current) throw Error('Titel nicht gefunden');
        for (const [field, category] of [
          ['countries', 'country'],
          ['genres', 'genre'],
        ] as const) {
          await client.query(`UPDATE media SET original_${field}=$2 WHERE id=$1`, [body.id, data[field]]);
          data[field] = (await normalizeFacetArray(category, data[field], client)) ?? [];
        }
        const fields = Object.keys(data);
        const values = Object.values(data);
        await client.query(
          `UPDATE media SET ${fields.map((f, i) => `${f}=$${i + 1}`).join(',')},locked_fields=ARRAY(SELECT DISTINCT unnest(locked_fields || $${values.length + 1}::text[])),updated_at=now() WHERE id=$${values.length + 2}`,
          [...values, fields, body.id],
        );
        if (ids) {
          const merged = { ...current.ids };
          for (const [provider, value] of Object.entries(ids)) {
            if (String(merged[provider] ?? '') === value) continue;
            changed.push(provider);
            if (value) merged[provider] = value;
            else delete merged[provider];
          }
          if (changed.length) {
            await client.query('UPDATE media SET ids=$2::jsonb WHERE id=$1', [
              body.id,
              JSON.stringify(merged),
            ]);
            await client.query(
              'DELETE FROM provider_ratings WHERE media_id=$1 AND provider=ANY($2::text[])',
              [body.id, changed],
            );
          }
        }
        if (!series) await client.query('DELETE FROM film_series_members WHERE media_id=$1', [body.id]);
        else {
          const seriesResult = await client.query<{ id: string }>(
            'INSERT INTO film_series(title) VALUES($1) ON CONFLICT(title) DO UPDATE SET title=excluded.title RETURNING id',
            [series],
          );
          const seriesId = seriesResult.rows[0].id;
          await client.query(
            `INSERT INTO film_series_members(series_id,media_id,position)
             VALUES($1,$2,COALESCE((SELECT max(position)+1 FROM film_series_members WHERE series_id=$1),1))
             ON CONFLICT(media_id) DO UPDATE SET series_id=excluded.series_id,
               position=CASE WHEN film_series_members.series_id=excluded.series_id
                 THEN film_series_members.position ELSE excluded.position END`,
            [seriesId, body.id],
          );
        }
        const specialIds: string[] = [];
        for (const title of specials) {
          const result = await client.query<{ id: string }>(
            'INSERT INTO special_collections(title) VALUES($1) ON CONFLICT(title) DO UPDATE SET title=excluded.title RETURNING id',
            [title],
          );
          specialIds.push(result.rows[0].id);
        }
        await client.query(
          'DELETE FROM special_collection_members WHERE media_id=$1 AND NOT (special_id=ANY($2::bigint[]))',
          [body.id, specialIds],
        );
        for (const specialId of specialIds)
          await client.query(
            `INSERT INTO special_collection_members(special_id,media_id,position)
             VALUES($1,$2,COALESCE((SELECT max(position)+1 FROM special_collection_members WHERE special_id=$1),1))
             ON CONFLICT(special_id,media_id) DO NOTHING`,
            [specialId, body.id],
          );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
      if (changed.length) await refreshProviderRatings(body.id, changed);
    } else if (body.action === 'collection-delete') {
      const data = z
        .object({ kind: z.enum(['series', 'special']), id: z.string().regex(/^\d+$/) })
        .parse(body.data);
      const table = data.kind === 'series' ? 'film_series' : 'special_collections';
      const deleted = await query(`DELETE FROM ${table} WHERE id=$1 RETURNING id`, [data.id]);
      if (!deleted.length) throw Error('Sammlung nicht gefunden');
    } else if (body.action === 'collection-convert') {
      const data = z
        .object({ kind: z.enum(['series', 'special']), id: z.string().regex(/^\d+$/) })
        .parse(body.data);
      return Response.json(await convertList(data.kind, data.id), {
        headers: { 'Cache-Control': 'no-store' },
      });
    } else if (body.action === 'series-reorder' || body.action === 'special-reorder') {
      const data = z
        .object({
          seriesId: z.string().regex(/^\d+$/),
          order: z.array(z.string().regex(/^\d+$/)).min(1).max(500),
        })
        .parse(body.data);
      const membershipTable =
        body.action === 'series-reorder' ? 'film_series_members' : 'special_collection_members';
      const collectionColumn = body.action === 'series-reorder' ? 'series_id' : 'special_id';
      await query(
        `UPDATE ${membershipTable} SET position=v.position
         FROM (SELECT unnest($2::bigint[]) AS media_id,generate_series(1,array_length($2::bigint[],1)) AS position) v
         WHERE ${membershipTable}.${collectionColumn}=$1 AND ${membershipTable}.media_id=v.media_id`,
        [data.seriesId, data.order],
      );
    } else if (body.action === 'review') {
      const data = z
        .object({
          body: z.string().min(1).max(30000),
          spoiler: z.boolean(),
          is_public: z.boolean(),
          rating: z.number().int().min(1).max(10).nullable().optional(),
        })
        .parse(body.data);
      const client = await pool.connect();
      let reviewMediaId: string | undefined;
      try {
        await client.query('BEGIN');
        if (body.id)
          reviewMediaId = (
            await client.query<{ media_id: string }>(
              'UPDATE reviews SET body=$1,spoiler=$2,is_public=$3,updated_at=now() WHERE id=$4 RETURNING media_id',
              [data.body, data.spoiler, data.is_public, body.id],
            )
          ).rows[0]?.media_id;
        else
          reviewMediaId = (
            await client.query<{ media_id: string }>(
              "INSERT INTO reviews(media_id,source,source_id,body,spoiler,is_public) VALUES($1,'geza',$2,$3,$4,$5) RETURNING media_id",
              [body.mediaId, crypto.randomUUID(), data.body, data.spoiler, data.is_public],
            )
          ).rows[0]?.media_id;
        if (!reviewMediaId) throw Error('Review nicht gefunden.');
        if (data.rating != null)
          await client.query(
            "INSERT INTO ratings(media_id,rating,rated_at,source) VALUES($1,$2,now(),'plex') ON CONFLICT(media_id) DO NOTHING",
            [reviewMediaId, data.rating],
          );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
      if (reviewMediaId) await recordFeedEntrySafely(reviewMediaId);
    } else if (body.action === 'plex-review') {
      const [media] = await query<{ ids: Record<string, string>; kind: string }>(
        'SELECT ids,kind FROM media WHERE id=$1',
        [body.mediaId],
      );
      if (!media) return Response.json({ error: 'Titel nicht gefunden.' }, { status: 404 });
      let plexId: string;
      try {
        plexId = (await ensurePlexId(String(body.mediaId), media.ids, media.kind, 'review-sync')).plex;
      } catch (e) {
        return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
      }
      try {
        const review = await fetchPlexReview(plexId);
        if (!review?.message) return Response.json({ error: 'Keine Plex-Review gefunden.' }, { status: 404 });
        const rating = Number(review.rating);
        return Response.json({
          body: review.message,
          spoiler: !!review.hasSpoilers,
          rating: Number.isFinite(rating) && rating >= 0 && rating <= 10 ? Math.round(rating) : null,
        });
      } catch (e) {
        console.error('Plex-Review-Abruf fehlgeschlagen:', e);
        return Response.json(
          { error: 'Plex-Anfrage fehlgeschlagen: ' + (e instanceof Error ? e.message : String(e)) },
          { status: 502 },
        );
      }
    } else if (body.action === 'plex-watch') {
      const mediaId = z.string().regex(/^\d+$/).parse(body.mediaId);
      if (!(await getSetting('PLEX_URL')) || !(await getSetting('PLEX_TOKEN')))
        throw Error('Plex ist nicht konfiguriert.');
      const [media] = await query('SELECT ids,kind FROM media WHERE id=$1', [mediaId]);
      if (!media) throw Error('Titel nicht gefunden.');
      const ids = await ensurePlexId(mediaId, media.ids, media.kind, 'manual-watch-import');
      const metadata = await findPlex(ids, media.kind, 'manual-watch-import');
      if (!metadata) throw Error('Titel in Plex nicht gefunden.');
      const timestamp = Number(metadata.lastViewedAt);
      const date = new Date(timestamp * 1000);
      if (!Number.isFinite(timestamp) || timestamp <= 0 || !Number.isFinite(date.getTime()))
        throw Error('Kein Anschauzeitpunkt in Plex gefunden.');
      const at = date.toISOString();
      const added = await query(
        `INSERT INTO watches(media_id,source,source_id,watched_at,time_estimated)
         SELECT $1,'plex',$2,$3,false
         WHERE NOT EXISTS(SELECT 1 FROM watches WHERE media_id=$1 AND watched_at=$3::timestamptz)
         ON CONFLICT(source,source_id) DO NOTHING RETURNING id`,
        [mediaId, `manual-sync:${mediaId}:${timestamp}`, at],
      );
      await refreshSeasonCompletionsForMedia(mediaId);
      return Response.json({ added: added.length > 0 }, { headers: { 'Cache-Control': 'no-store' } });
    } else if (body.action === 'watch') {
      const data = z
        .object({
          watched_at: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
            .nullable(),
        })
        .parse(body.data);
      const updated = await query(
        `WITH root AS (SELECT id FROM watches WHERE id=$1 AND media_id=$3 FOR UPDATE)
         UPDATE watches SET watched_at=CASE WHEN $2::text IS NULL THEN NULL ELSE ($2::timestamp AT TIME ZONE 'Europe/Berlin') END,time_estimated=false,
         source_id=CASE WHEN id=$1 AND source='geza' AND source_id LIKE 'cascade:%' THEN gen_random_uuid()::text ELSE source_id END
         WHERE EXISTS(SELECT 1 FROM root) AND (id=$1 OR (source='geza' AND source_id LIKE 'cascade:'||$1::text||':%')) RETURNING id`,
        [body.id, data.watched_at, body.mediaId],
      );
      if (!updated.length) throw Error('Anschauereignis nicht gefunden');
      await refreshSeasonCompletionsForMedia(String(body.mediaId));
    } else if (body.action === 'watch-delete') {
      const deleted = await query(
        `WITH root AS (SELECT id FROM watches WHERE id=$1 AND media_id=$2 FOR UPDATE)
        DELETE FROM watches WHERE EXISTS(SELECT 1 FROM root) AND (id=$1 OR (source='geza' AND source_id LIKE 'cascade:'||$1::text||':%')) RETURNING id`,
        [body.id, body.mediaId],
      );
      if (!deleted.length) throw Error('Anschauereignis nicht gefunden');
      await refreshSeasonCompletionsForMedia(String(body.mediaId));
    } else if (body.action === 'series-catalog') {
      return Response.json(await syncSeriesCatalog(z.string().regex(/^\d+$/).parse(body.mediaId)));
    } else if (body.action === 'watch-expand') {
      return Response.json(
        await createManualWatch(
          z.string().regex(/^\d+$/).parse(body.mediaId),
          null,
          true,
          z.string().regex(/^\d+$/).parse(body.id),
        ),
      );
    } else if (body.action === 'watch-create') {
      const data = z
        .object({
          watched_at: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
            .nullable(),
        })
        .parse(body.data);
      await createManualWatch(
        z.string().regex(/^\d+$/).parse(body.mediaId),
        data.watched_at,
        z.boolean().optional().parse(body.includeChildren) ?? false,
      );
    } else if (body.action === 'rating') {
      const rating = z.number().int().min(1).max(10).nullable().parse(body.rating);
      if (rating === null) await query('DELETE FROM ratings WHERE media_id=$1', [body.id]);
      else
        await query(
          "INSERT INTO ratings(media_id,rating,rated_at,source) VALUES($1,$2,now(),'geza') ON CONFLICT(media_id) DO UPDATE SET rating=excluded.rating,rated_at=now(),source='geza'",
          [body.id, rating],
        );
      await recordFeedEntrySafely(body.id);
    } else if (body.action === 'friend-request') {
      await requestFriendship(z.string().min(1).max(300).parse(body.url));
    } else if (body.action === 'friend-accept') {
      await acceptFriendship(z.string().regex(/^\d+$/).parse(String(body.id)));
    } else if (body.action === 'friend-remove') {
      await removeFriend(z.string().regex(/^\d+$/).parse(String(body.id)));
    } else if (body.action === 'settings') {
      const previousPlex = (await getSetting('PLEX_URL')) + ':' + (await getSetting('PLEX_TOKEN'));
      for (const key of settingKeys)
        if (typeof body.data?.[key] === 'string' && body.data[key].trim())
          await setSetting(key, body.data[key].trim());
      if (
        (await getSetting('PLEX_URL')) &&
        (await getSetting('PLEX_TOKEN')) &&
        previousPlex !== (await getSetting('PLEX_URL')) + ':' + (await getSetting('PLEX_TOKEN'))
      ) {
        await query('UPDATE media SET plex_checked_at=NULL');
        await requestPlexScan();
      }
    } else if (body.action === 'privacy-settings') {
      const data = z
        .object({
          PRIVACY_CONTROLLER_NAME: z.string().trim().max(300),
          PRIVACY_CONTROLLER_ADDRESS: z.string().trim().max(1000),
          PRIVACY_CONTROLLER_EMAIL: z.union([z.literal(''), z.string().trim().email().max(254)]),
          PRIVACY_HOSTING_PROVIDER: z.string().trim().max(500),
        })
        .parse(body.data);
      for (const [key, value] of Object.entries(data)) await setSetting(key, value);
    } else if (body.action === 'diagnostic-logging') {
      const hours = z.union([z.literal(0), z.literal(1), z.literal(6), z.literal(24)]).parse(body.hours);
      const until = hours ? new Date(Date.now() + hours * 60 * 60 * 1000).toISOString() : '';
      await setSetting(DIAGNOSTIC_LOG_UNTIL, until);
      return Response.json({
        ok: true,
        diagnosticUntil: until || null,
        message: hours
          ? `Erweitertes Diagnoseprotokoll für ${hours} Stunde${hours === 1 ? '' : 'n'} aktiviert.`
          : 'Erweitertes Diagnoseprotokoll deaktiviert.',
      });
    } else if (body.action === 'generate-webhook-secret') {
      const secret = randomBytes(32).toString('base64url');
      await setSetting('PLEX_WEBHOOK_SECRET', secret);
      return Response.json(
        { ok: true, settings: { PLEX_WEBHOOK_SECRET: secret } },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    } else if (body.action === 'enrich') {
      await query(
        `INSERT INTO jobs(kind,dedupe_key,payload) SELECT 'enrich','enrich:'||m.id,jsonb_build_object('mediaId',m.id) FROM media m LEFT JOIN (SELECT media_id,max(watched_at) latest FROM watches GROUP BY media_id) w ON w.media_id=m.id WHERE m.kind IN ('movie','show','episode') AND m.enriched_at IS NULL ORDER BY w.latest DESC NULLS LAST,CASE m.kind WHEN 'show' THEN 0 WHEN 'movie' THEN 1 ELSE 2 END,m.id ON CONFLICT(dedupe_key) DO UPDATE SET status='pending',attempts=0,available_at=now(),error=NULL WHERE jobs.status='failed'`,
      );
    } else if (body.action === 'retry') {
      await query(
        "UPDATE jobs SET status='pending',attempts=0,available_at=now(),error=NULL WHERE status='failed'",
      );
    } else if (body.action === 'plex-review-batch') {
      await query(
        `INSERT INTO jobs(kind,dedupe_key,payload) SELECT 'plex-review-sync','plex-review-sync:'||id,jsonb_build_object('mediaId',id) FROM media WHERE ids ? 'plex' AND NOT bucketlist ON CONFLICT(dedupe_key) DO UPDATE SET status='pending',attempts=0,available_at=now(),error=NULL`,
      );
    } else if (body.action === 'plex-scan-settings') {
      const data = z
        .object({
          watchedOnly: z.boolean(),
          enabled: z.boolean(),
          sections: z.array(z.string().max(50)).max(200),
          hour: z.number().int().min(0).max(23).default(3),
        })
        .parse(body.data);
      await setSetting('PLEX_SCAN_WATCHED_ONLY', data.watchedOnly ? '1' : '0');
      await setSetting('PLEX_SCAN_ENABLED', data.enabled ? '1' : '0');
      await setSetting('PLEX_SCAN_SECTIONS', data.sections.join(','));
      await setSetting('PLEX_SCAN_HOUR', String(data.hour));
      const [daily] = await query(
        "SELECT id FROM jobs WHERE dedupe_key='plex-scan-daily' AND status<>'running'",
      );
      if (daily) await scheduleNextScan(daily.id);
    } else if (body.action === 'plex-sync-settings') {
      const data = z.object({ enabled: z.boolean() }).parse(body.data);
      await setSetting('PLEX_SYNC_ENABLED', data.enabled ? '1' : '0');
    } else if (body.action === 'plex-scan') {
      await requestPlexScan();
      return Response.json({
        ok: true,
        message: 'Plex-Abgleich eingeplant. Das Ergebnis erscheint im Aufgabenprotokoll.',
      });
    } else if (body.action === 'plex-scan-preview') {
      return Response.json({ preview: await processPlexScan({ manual: true, preview: true }) });
    } else if (body.action === 'bucketlist-preference') {
      const id = z
        .string()
        .regex(/^[1-9]\d*$/)
        .parse(body.id);
      const preference = z.enum(['auto', 'include', 'exclude']).parse(body.preference);
      await query(
        `UPDATE media SET bucket_preference=$2,origins=CASE WHEN $2='include' THEN ARRAY(SELECT DISTINCT unnest(origins||ARRAY['manual'])) ELSE origins END WHERE id=$1`,
        [id, preference],
      );
    } else if (body.action === 'bucketlist-add') {
      const data = z
        .object({
          kind: z.enum(['movie', 'show']),
          tmdbId: z.number().int().positive(),
          title: z.string().min(1).max(500),
          original_title: z.string().max(500).default(''),
          year: z.number().int().min(1800).max(2200).nullable(),
          summary: z.string().max(20000).default(''),
          poster: z.string().max(500).nullable().default(null),
        })
        .parse(body.data);
      const existing = await query<{ id: string }>(`SELECT id FROM media WHERE kind=$1 AND ids->>'tmdb'=$2`, [
        data.kind,
        String(data.tmdbId),
      ]);
      let id: string;
      if (existing.length) {
        id = existing[0].id;
        await query(
          `UPDATE media SET bucket_preference='include',manual_entry=true,origins=ARRAY(SELECT DISTINCT unnest(origins||ARRAY['manual'])) WHERE id=$1`,
          [id],
        );
      } else {
        let details: Awaited<ReturnType<typeof fetchTmdbDetails>> | null = null;
        try {
          details = await fetchTmdbDetails(data.kind, data.tmdbId);
        } catch {
          // Falls back to the lightweight search-result fields below; the background
          // enrich job (queued when the detail page loads) fills the rest later.
        }
        const facetClient = await pool.connect();
        try {
          await facetClient.query('BEGIN');
          await facetClient.query('SELECT pg_advisory_xact_lock(729383)');
          const countries = await normalizeFacetArray(
            'country',
            details?.original_countries || [],
            facetClient,
          );
          const genres = await normalizeFacetArray('genre', details?.original_genres || [], facetClient);
          id = (
            await facetClient.query<{ id: string }>(
              `INSERT INTO media(kind,title,original_title,year,ids,summary,poster,countries,genres,directors,actors,certification,runtime,bucketlist,manual_entry,original_countries,original_genres)
             VALUES($1,$2,$3,$4,jsonb_build_object('tmdb',$5::text),$6,$7,$8,$9,$10,$11,$12,$13,true,true,$14,$15) RETURNING id`,
              [
                data.kind,
                details?.title || data.title,
                details?.original_title ?? data.original_title,
                details?.year ?? data.year,
                data.tmdbId,
                details?.summary || data.summary,
                details?.poster || data.poster,
                countries || [],
                genres || [],
                details?.directors || [],
                details?.actors || [],
                details?.certification ?? null,
                details?.runtime ?? null,
                details?.original_countries || [],
                details?.original_genres || [],
              ],
            )
          ).rows[0].id;
          await facetClient.query('COMMIT');
        } catch (error) {
          await facetClient.query('ROLLBACK');
          throw error;
        } finally {
          facetClient.release();
        }
        if (details && details.voteCount > 0)
          await saveProviderRating(id, 'tmdb', details.voteAverage, details.url, details.voteCount);
      }
      await query(
        "UPDATE media SET origins=ARRAY(SELECT DISTINCT unnest(origins||ARRAY['manual'])) WHERE id=$1",
        [id],
      );
      if (data.kind === 'show') await queueSeriesCatalog(id);
      return Response.json({ id }, { headers: { 'Cache-Control': 'no-store' } });
    } else if (body.action === 'release-facet-target') {
      const data = z
        .object({ category: z.enum(['country', 'genre']), canonical: z.string().min(1).max(100) })
        .parse(body.data);
      return Response.json(await releaseFacetTarget(data.category, data.canonical), {
        headers: { 'Cache-Control': 'no-store' },
      });
    } else if (body.action === 'merge-facet' || body.action === 'unmerge-facet') {
      const data = z
        .object({
          category: z.enum(['country', 'genre']),
          aliases: z.array(z.string().min(1).max(100)).min(1).max(100),
          canonical: z.string().min(1).max(100),
        })
        .parse(body.data);
      const operation = body.action === 'merge-facet' ? mergeFacetAlias : unmergeFacetAliases;
      const result = await operation(data.category as FacetCategory, data.aliases, data.canonical);
      return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
    } else return Response.json({ error: 'Unbekannte Aktion' }, { status: 400 });
    return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof FacetReleaseError
            ? e.message
            : e instanceof ListMaintenanceError
              ? e.message
              : e instanceof z.ZodError
                ? 'Bitte Eingaben prüfen.'
                : [
                      'series-catalog',
                      'watch-create',
                      'watch-expand',
                      'plex-watch',
                      'friend-request',
                      'friend-accept',
                    ].includes(requestedAction)
                  ? String(redact((e as Error).message))
                  : requestedAction === 'plex-scan-preview'
                    ? `Plex-Vorschau abgebrochen: ${String(redact((e as Error).message))}`
                    : 'Speichern fehlgeschlagen.',
      },
      { status: 400 },
    );
  }
}
