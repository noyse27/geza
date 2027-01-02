import { WatchCleanup } from '@/components/watch-cleanup';
import { isDemo } from '@/lib/demo-mode';
import { ReviewBoxAdmin } from '@/components/review-box-admin';
import { reviewModules } from '@/lib/review-modules';
import { requireAdmin } from '@/lib/auth';
import { getSetting, settingKeys } from '@/lib/settings';
import { query } from '@/lib/db';
import { plexRequest } from '@/lib/plex';
import { AdminControls } from '@/components/admin';
import { JellyfinAdmin } from '@/components/jellyfin-admin';
import { TransferExport } from '@/components/transfer';
import { rumpelCounts } from '@/lib/rumpel';
import { FriendsAdmin } from '@/components/friends-admin';
import { federationEnabled, instanceNickname, listFriends } from '@/lib/federation';
import { jobOverview } from '@/lib/job-overview';
import { JobDashboard } from '@/components/job-status';
import { diagnosticState } from '@/lib/diagnostics';
import { webhookHealth } from '@/lib/webhook-health';
import { commentSettings } from '@/lib/review-comments';
import { CommentSettings } from '@/components/comment-moderation';
import { AdminDisclosure } from '@/components/admin-disclosure';
export const metadata = { title: 'Admin', robots: { index: false, follow: false } };
export default async function Page() {
  await requireAdmin();
  const boxes = await query(
    'SELECT provider,name,scale,automatic_enabled FROM review_boxes ORDER BY provider',
  );
  const settings = Object.fromEntries(
    await Promise.all(settingKeys.map(async (k) => [k, await getSetting(k)])),
  );
  const configured = Object.fromEntries(settingKeys.map((k) => [k, !!settings[k]]));
  let plexSections: { key: string; title: string; type: string }[] = [];
  if (!isDemo() && settings.PLEX_URL && settings.PLEX_TOKEN) {
    try {
      const data = await plexRequest('/library/sections', { purpose: 'admin-library-list' });
      plexSections = (data?.MediaContainer?.Directory || [])
        .filter((s: { type: string }) => ['movie', 'show'].includes(s.type))
        .map((s: { key: string; title: string; type: string }) => ({
          key: s.key,
          title: s.title,
          type: s.type,
        }));
    } catch {
      plexSections = [];
    }
  }
  const friends = (await listFriends()).map(({ id, url, nickname, status }) => ({
    id,
    url,
    nickname,
    status,
  }));
  const [overview, imports, rumpel, diagnostics, webhookRows, comments] = await Promise.all([
    jobOverview(),
    query('SELECT started_at,finished_at,report FROM import_runs ORDER BY id DESC LIMIT 3'),
    rumpelCounts(),
    diagnosticState(),
    query<{ last_received_at: string | null; hours_since_last_received: number | null }>(
      `SELECT created_at::text AS last_received_at,
              EXTRACT(EPOCH FROM (now() - created_at)) / 3600 AS hours_since_last_received
         FROM event_logs
        WHERE source='webhook' AND message='Externe Webhook-Anfrage empfangen'
        ORDER BY id DESC
        LIMIT 1`,
    ),
    commentSettings(),
  ]);
  const webhookConfigured = !!(
    settings.PLEX_WEBHOOK_SECRET &&
    settings.PLEX_ACCOUNT_ID &&
    settings.PLEX_SERVER_ID
  );
  const webhookStatus = webhookHealth(
    webhookRows[0]?.last_received_at ?? null,
    webhookRows[0]?.hours_since_last_received == null
      ? null
      : Number(webhookRows[0].hours_since_last_received),
  );
  const [lastScan] = await query(
    "SELECT created_at,context FROM event_logs WHERE source='plex-scan' AND message='Plex-Bestand und Einordnung abgeglichen' ORDER BY id DESC LIMIT 1",
  );
  const [nextScan] = await query(
    "SELECT available_at,updated_at,status,error FROM jobs WHERE dedupe_key='plex-scan-daily'",
  );
  const [plexSync] = await query("SELECT updated_at,status,error FROM jobs WHERE dedupe_key='plex-sync'");
  const [jellyfinSync] = await query(
    "SELECT updated_at,status,error FROM jobs WHERE dedupe_key='jellyfin-sync'",
  );
  const [jellyfinSyncLog] = await query(
    "SELECT context FROM event_logs WHERE source='jellyfin' AND message='Jellyfin-Abgleich abgeschlossen' ORDER BY id DESC LIMIT 1",
  );
  const [jellyfinHook] = await query(
    "SELECT created_at FROM event_logs WHERE source='jellyfin-webhook' AND message='Jellyfin-Webhook empfangen' ORDER BY id DESC LIMIT 1",
  );
  return (
    <div className="page">
      <div className="page-heading">
        <span className="eyebrow accent">HINTER DEN KULISSEN</span>
        <h1>
          Admin<span className="accent">.</span>
        </h1>
        <p>Deine Verbindungen. Deine Daten. Deine Kontrolle.</p>
      </div>
      {webhookConfigured && webhookStatus.state === 'stale' && (
        <aside className="admin-warning" role="alert">
          <strong>Seit {webhookStatus.daysSinceLastReceived} Tagen kein Plex-Webhook empfangen.</strong>
          <span>
            Letzter Eingang:{' '}
            {new Date(webhookStatus.lastReceivedAt).toLocaleString('de-DE', {
              timeZone: 'Europe/Berlin',
            })}
            . Prüfe den Webhook in Plex und starte den Plex Media Server bei Bedarf neu.{' '}
            <a href="/admin/logs">Ereignisprotokoll öffnen</a>
          </span>
        </aside>
      )}
      {webhookConfigured && webhookStatus.state === 'never' && (
        <aside className="admin-warning" role="status">
          <strong>Noch keinen Plex-Webhook empfangen.</strong>
          <span>
            Starte in Plex kurz eine Wiedergabe, um die Verbindung zu prüfen.{' '}
            <a href="/admin/logs">Ereignisprotokoll öffnen</a>
          </span>
        </aside>
      )}
      <AdminControls
        demo={isDemo()}
        configured={configured}
        values={settings}
        publicUrl={process.env.PUBLIC_URL || ''}
        plexSections={plexSections}
        lastScan={lastScan ? { createdAt: lastScan.created_at, context: lastScan.context } : null}
        nextScan={
          nextScan
            ? {
                availableAt: nextScan.available_at,
                updatedAt: nextScan.updated_at,
                error: nextScan.error,
              }
            : null
        }
        plexSync={
          plexSync ? { updatedAt: plexSync.updated_at, status: plexSync.status, error: plexSync.error } : null
        }
        diagnosticUntil={diagnostics.until}
        jellyfin={
          <>
            <JellyfinAdmin
              demo={isDemo()}
              values={settings}
              publicUrl={process.env.PUBLIC_URL || ''}
              plexRestoreEnabled={settings.PLEX_RESTORE_WATCHED === '1'}
              lastWebhookAt={jellyfinHook ? new Date(jellyfinHook.created_at).toISOString() : null}
              sync={
                jellyfinSync
                  ? {
                      status: jellyfinSync.status,
                      updatedAt: new Date(jellyfinSync.updated_at).toISOString(),
                      error: jellyfinSync.error,
                    }
                  : null
              }
              lastSync={jellyfinSyncLog?.context ?? null}
            />
          </>
        }
        community={
          <>
            <div id="reviewanbieter">
              <ReviewBoxAdmin
                boxes={JSON.parse(JSON.stringify(boxes))}
                modules={reviewModules.map(({ id, name }) => ({ id, name }))}
              />
            </div>
            <FriendsAdmin
              friends={friends}
              enabled={federationEnabled()}
              nickname={await instanceNickname()}
              demo={isDemo()}
            />
            <CommentSettings initial={comments} />
          </>
        }
        library={
          <>
            <AdminDisclosure title="Wartung Anschauereignisse">
              <WatchCleanup demo={isDemo()} />
            </AdminDisclosure>
            <AdminDisclosure title="Wartung Listen">
              <p className="muted">Filmreihen und Speziallisten durchsuchen, ändern oder löschen.</p>
              <div className="button-row">
                <a className="button" href="/admin/listen/filmreihen">
                  Filmreihen
                </a>
                <a className="button" href="/admin/listen/spezial">
                  Spezial
                </a>
              </div>
            </AdminDisclosure>
            <AdminDisclosure title="Titel, Länder und Genres aufräumen">
              {' '}
              <div className="admin-link-list">
                <a className="button" href="/admin/rumpelkammer">
                  Rumpelkammer: {(rumpel.movies + rumpel.shows).toLocaleString('de-DE')} Titel ohne Sichtung,
                  Bewertung und Bucketliste aufräumen
                </a>
                <a className="button" href="/admin/facetten">
                  Länder und Genres: doppelte Schreibweisen zusammenführen
                </a>
              </div>
            </AdminDisclosure>
          </>
        }
        transfer={
          <>
            {isDemo() ? (
              <AdminDisclosure title="Sicherung und Umzug">
                <p>
                  Geza-Import und vollständiger Export sind in der Demo deaktiviert. Verbindungen zeigen
                  ausschließlich Fantasieschlüssel; Änderungen und externe Abfragen sind gesperrt.
                </p>
                <a href="/api/demo/download">demo.geza herunterladen</a>
              </AdminDisclosure>
            ) : (
              <TransferExport />
            )}
            <a className="button" href="/api/export">
              Medienauszug als JSON exportieren (kein Umzugsbackup)
            </a>
            <AdminDisclosure title="Letzte Importe">
              <p className="small muted">
                Historischer Stand beim Import. Korrekturen ändern diese Zahlen nicht.
              </p>
              <p>
                <a href="/admin/issues">Aktuell offene Fälle prüfen und bearbeiten</a>
              </p>
              {imports.length ? (
                imports.map((r, i) => (
                  <div key={i}>
                    <p>{new Date(r.started_at).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' })}</p>
                    <p className="muted">
                      {r.report?.watches?.toLocaleString('de-DE')} Ereignisse ·{' '}
                      {r.report?.ratings?.toLocaleString('de-DE')} Bewertungen · {r.report?.reviews}{' '}
                      Kommentare
                    </p>
                    {r.report?.rumpel != null && (
                      <p className="small muted">
                        {r.report.rumpel.toLocaleString('de-DE')} Titel in der Rumpelkammer
                        {r.report.skippedDeleted
                          ? ` · ${r.report.skippedDeleted.toLocaleString('de-DE')} gelöschte übersprungen`
                          : ''}
                        .
                      </p>
                    )}
                    <p className="small muted">
                      {r.report?.unknownDates} ungeklärte Anschauzeitpunkte bleiben erhalten.{' '}
                      {r.report?.providerCollisions?.length || 0} mehrfach zugeordnete Plex-IDs werden beim
                      Abgleich nicht automatisch zusammengeführt.
                    </p>
                  </div>
                ))
              ) : (
                <p className="muted">Noch kein Import durchgeführt.</p>
              )}
            </AdminDisclosure>
          </>
        }
        jobs={
          <>
            <JobDashboard initial={JSON.parse(JSON.stringify(overview))} />
            <a className="button" href="/admin/logs">
              Ereignisprotokoll: Webhooks und Fehler ansehen
            </a>
          </>
        }
      />
    </div>
  );
}
