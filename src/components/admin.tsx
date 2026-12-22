'use client';
import { PlexConnect } from './plex-connect';
import { Copy, Eye, EyeOff, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AdminDisclosure } from './admin-disclosure';
type Props = {
  jellyfin: React.ReactNode;
  community: React.ReactNode;
  library: React.ReactNode;
  transfer: React.ReactNode;
  jobs: React.ReactNode;
  demo?: boolean;
  configured: Record<string, boolean>;
  values: Record<string, string>;
  publicUrl: string;
  plexSections: { key: string; title: string; type: string }[];
  lastScan?: { createdAt: string; context: Record<string, number> } | null;
  nextScan?: { availableAt: string; updatedAt: string; error: string | null } | null;
  plexSync?: { updatedAt: string; status: string; error: string | null } | null;
  diagnosticUntil?: string | null;
};
type ImportReport = {
  dryRun?: boolean;
  files: number;
  media: number;
  watches: number;
  unknownDates: number;
  ratings: number;
  reviews: number;
  providerCollisions?: unknown[];
  plexFollowup?: string;
};
const fields = [
  ['TMDB_TOKEN', 'TMDB Read Access Token'],
  ['TVDB_API_KEY', 'TVDB API-Key'],
  ['TVDB_PIN', 'TVDB PIN (falls erforderlich)'],
  ['PLEX_URL', 'Plex-Server URL'],
  ['PLEX_TOKEN', 'Plex-Token'],
  ['PLEX_ACCOUNT_ID', 'Plex Account-ID'],
  ['PLEX_SERVER_ID', 'Plex Server-UUID'],
  ['PLEX_WEBHOOK_SECRET', 'Webhook-Geheimnis'],
  ['INSTANCE_NICKNAME', 'Instanz-Nickname für Friends of Geza (Standard: Domain)'],
  ['FEED_GRACE_MINUTES', 'Feed-Karenzzeit in Minuten (Standard 30, 0 = sofort)'],
] as const;
const sensitive = new Set(['TMDB_TOKEN', 'TVDB_API_KEY', 'TVDB_PIN', 'PLEX_TOKEN', 'PLEX_WEBHOOK_SECRET']);
export function AdminControls({
  jellyfin,
  community,
  library,
  transfer,
  jobs,
  configured,
  values,
  publicUrl,
  plexSections,
  lastScan,
  nextScan,
  plexSync,
  diagnosticUntil,
  demo = false,
}: Props) {
  const [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [importing, setImporting] = useState(false),
    [importReport, setImportReport] = useState<ImportReport | null>(null),
    [shown, setShown] = useState<Record<string, boolean>>({}),
    [formValues, setFormValues] = useState<Record<string, string>>(values),
    [watchedOnly, setWatchedOnly] = useState(values.PLEX_SCAN_WATCHED_ONLY !== '0'),
    [scanEnabled, setScanEnabled] = useState(values.PLEX_SCAN_ENABLED !== '0'),
    [scanHour, setScanHour] = useState(Number(values.PLEX_SCAN_HOUR || '3')),
    [syncEnabled, setSyncEnabled] = useState(values.PLEX_SYNC_ENABLED !== '0'),
    [scanPreview, setScanPreview] = useState<{
      changed: number;
      incompleteSeries?: number;
      conflicts?: number;
      scannedLibraries?: string[];
      issues?: { title: string; library: string; reason: string }[];
      watchedRestores?: number;
      changes: {
        id: string;
        title: string;
        kind: string;
        before: string;
        after: string;
        assignment_reason: string;
      }[];
    } | null>(null),
    [scanSections, setScanSections] = useState<string[]>(
      (values.PLEX_SCAN_SECTIONS || '').split(',').filter(Boolean),
    ),
    [origin, setOrigin] = useState('');
  const [diagnosticsUntil, setDiagnosticsUntil] = useState(diagnosticUntil || '');
  const router = useRouter();
  useEffect(() => setOrigin(window.location.origin), []);
  const plexConfigured = configured.PLEX_URL && configured.PLEX_TOKEN;
  const webhookSecret = formValues.PLEX_WEBHOOK_SECRET || values.PLEX_WEBHOOK_SECRET || '';
  const webhookBase = publicUrl || origin;
  const webhookUrl = webhookSecret && webhookBase ? `${webhookBase}/api/plex/${webhookSecret}` : '';
  const plexIdentityUrl = useMemo(() => {
    const value = formValues.PLEX_URL?.trim();
    if (!value) return '';
    try {
      const url = new URL(value);
      url.pathname = '/identity';
      url.search = '';
      url.hash = '';
      return url.toString();
    } catch {
      return '';
    }
  }, [formValues.PLEX_URL]);
  async function action(body: unknown) {
    setBusy(true);
    setMessage('');
    try {
      const r = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw Error((await r.json()).error);
      const data = await r.json();
      if (data.settings) setFormValues((current) => ({ ...current, ...data.settings }));
      if ('diagnosticUntil' in data) setDiagnosticsUntil(data.diagnosticUntil || '');
      if (data.preview) setScanPreview(data.preview);
      setMessage(
        data.message || (data.preview ? 'Vorschau berechnet; keine Zuordnung gespeichert.' : 'Gespeichert.'),
      );
      router.refresh();
      return true;
    } catch (e) {
      setMessage((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function saveScanSettings(next: { watchedOnly: boolean; enabled: boolean; sections: string[] }) {
    if (await action({ action: 'plex-scan-settings', data: { ...next, hour: scanHour } })) {
      setWatchedOnly(next.watchedOnly);
      setScanEnabled(next.enabled);
      setScanSections(next.sections);
    }
  }
  async function uploadTrakt(form: HTMLFormElement, preview = false) {
    setImporting(true);
    setImportReport(null);
    setMessage('');
    try {
      const body = new FormData(form);
      if (preview) body.set('preview', '1');
      const r = await fetch('/api/import/trakt', { method: 'POST', body });
      const data = await r.json();
      if (!r.ok) throw Error(data.error);
      setImportReport(data.report);
      setMessage(
        data.report?.dryRun
          ? 'Import-Vorschau: Diese Datensätze würden verarbeitet. Nichts wurde gespeichert; vorhandene Dubletten wurden nicht abgeglichen.'
          : 'Trakt-Import abgeschlossen.',
      );
      if (!data.report?.dryRun) form.reset();
      router.refresh();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setImporting(false);
    }
  }
  const lastRunAt = nextScan?.updatedAt || lastScan?.createdAt;
  const scanStatus = !lastRunAt
    ? 'Noch keine Ausführung.'
    : nextScan?.error
      ? `Fehlgeschlagen: ${nextScan.error}`
      : 'Erfolgreich.';
  return (
    <>
      <nav className="button-row" aria-label="Admin-Bereiche">
        <a className="button" href="#dienste">
          Verbindungen & Medienserver
        </a>
        <a className="button" href="#community">
          Community & Datenschutz
        </a>
        <a className="button" href="#bibliothek">
          Bibliothek & Listen
        </a>
        <a className="button" href="#daten">
          Import, Export & Sicherung
        </a>
        <a className="button" href="#betrieb">
          Jobs & Diagnose
        </a>
      </nav>
      <section className="admin-topic" id="dienste">
        <h2>Verbindungen & Medienserver</h2>
        <AdminDisclosure title={`Verbindungen${demo ? ' · Demo, schreibgeschützt' : ''}`}>
          {!demo && <PlexConnect connected={plexConfigured} />}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void action({ action: 'settings', data: Object.fromEntries(f) });
            }}
          >
            <p className="muted">
              Zugangsdaten werden verschlüsselt gespeichert. Geheime Werte bleiben maskiert, bis du sie per
              Auge einblendest.
            </p>
            {[false, true].map((plex) => {
              const inputs = (
                <div className="form-grid">
                  {fields
                    .filter(([key]) => key.startsWith('PLEX_') === plex)
                    .map(([key, label]) => (
                      <label key={key}>
                        {label}
                        <span className={`connection-status ${configured[key] ? 'connected' : ''}`}>
                          {configured[key] ? 'Eingerichtet' : 'Noch offen'}
                        </span>
                        <span className="secret-input">
                          <input
                            readOnly={demo}
                            name={key}
                            type={sensitive.has(key) && !shown[key] ? 'password' : 'text'}
                            autoComplete="off"
                            value={formValues[key] || ''}
                            onChange={(event) =>
                              setFormValues((current) => ({ ...current, [key]: event.target.value }))
                            }
                          />
                          {sensitive.has(key) && (
                            <button
                              className="icon-button"
                              type="button"
                              title={shown[key] ? 'Wert ausblenden' : 'Wert anzeigen'}
                              aria-label={shown[key] ? 'Wert ausblenden' : 'Wert anzeigen'}
                              onClick={() => setShown((current) => ({ ...current, [key]: !current[key] }))}
                            >
                              {shown[key] ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                          )}
                        </span>
                      </label>
                    ))}
                </div>
              );
              return plex ? (
                <details key="plex">
                  <summary>Erweiterte Plex-Einstellungen · manuelle Einrichtung</summary>
                  {inputs}
                </details>
              ) : (
                <div key="providers">{inputs}</div>
              );
            })}{' '}
            <label className="checkbox">
              <input
                type="checkbox"
                checked={formValues.PLEX_RESTORE_WATCHED === '1'}
                disabled={demo || busy}
                onChange={(e) =>
                  setFormValues((current) => ({
                    ...current,
                    PLEX_RESTORE_WATCHED: e.target.checked ? '1' : '0',
                  }))
                }
              />
              Gesehen-Status aus Geza in Plex wiederherstellen
            </label>
            <input
              type="hidden"
              name="PLEX_RESTORE_WATCHED"
              value={formValues.PLEX_RESTORE_WATCHED === '1' ? '1' : '0'}
            />
            <p className="muted small">
              Bei neuen Bibliothekseinträgen und beim Plex-Scan werden Filme und einzelne Episoden mit einem
              Anschauereignis in Geza auch in Plex als gesehen markiert. Gezas Anschauhistorie bleibt
              erhalten; Änderungen daran sind nur manuell möglich. Der Plex-Token muss zu deinem Benutzer
              gehören.
            </p>
            <div className="button-row">
              <button className="button primary" disabled={busy}>
                Verbindungen speichern
              </button>
              <button
                className="button"
                type="button"
                disabled={busy}
                onClick={() => action({ action: 'generate-webhook-secret' })}
              >
                <RefreshCw size={16} /> Webhook-Secret generieren
              </button>
            </div>
          </form>
        </AdminDisclosure>
        {plexConfigured ? (
          <AdminDisclosure title="Plex-Webhook">
            <p className="muted">
              Diese Adresse trägst du in Plex als Webhook ein. Das Secret am Ende gehört nur dir und kann bei
              Bedarf neu erzeugt werden.
            </p>
            <div className="webhook-box">
              <code>{webhookUrl || 'Erst ein Webhook-Geheimnis speichern oder generieren.'}</code>
              <button
                className="icon-button"
                type="button"
                disabled={!webhookUrl}
                title="Webhook-Adresse kopieren"
                aria-label="Webhook-Adresse kopieren"
                onClick={() => {
                  if (webhookUrl) void navigator.clipboard.writeText(webhookUrl);
                }}
              >
                <Copy size={16} />
              </button>
            </div>
            <div className="form-grid webhook-help">
              <label>
                Account-ID aus dem Plex-Webhook
                <span className="secret-input">
                  <input readOnly value={formValues.PLEX_ACCOUNT_ID || ''} />
                  <button
                    className="icon-button"
                    type="button"
                    title="Account-ID kopieren"
                    aria-label="Account-ID kopieren"
                    disabled={!formValues.PLEX_ACCOUNT_ID}
                    onClick={() => void navigator.clipboard.writeText(formValues.PLEX_ACCOUNT_ID || '')}
                  >
                    <Copy size={16} />
                  </button>
                </span>
              </label>
              <label>
                Server-UUID
                <span className="secret-input">
                  <input readOnly value={formValues.PLEX_SERVER_ID || ''} />
                  <button
                    className="icon-button"
                    type="button"
                    title="Server-UUID kopieren"
                    aria-label="Server-UUID kopieren"
                    disabled={!formValues.PLEX_SERVER_ID}
                    onClick={() => void navigator.clipboard.writeText(formValues.PLEX_SERVER_ID || '')}
                  >
                    <Copy size={16} />
                  </button>
                </span>
              </label>
              <label>
                Plex Identity-URL
                <input readOnly value={plexIdentityUrl || ''} />
              </label>
            </div>
            <p>
              Die Webhook-Adresse wird aus deinem gespeicherten Webhook-Geheimnis gebaut. Account-ID,
              Server-UUID und das Geheimnis kannst du in den Verbindungen per Auge sichtbar machen.
            </p>
            <p className="muted small">
              Der Server-Webhook überträgt Anschauereignisse, Bewertungen und die dazugehörige Plex-Review
              fortlaufend. Für einen einmaligen Abgleich aller Titel siehe „Plex-Reviews nachziehen“ unten.
            </p>
          </AdminDisclosure>
        ) : (
          <AdminDisclosure title="Plex-Funktionen">
            <p className="muted">
              Speichere zuerst Plex-Server-URL und -Token oben unter „Verbindungen“, um Webhook,
              Bibliotheks-Scan und Review-Abgleich zu nutzen.
            </p>
          </AdminDisclosure>
        )}
        {plexConfigured && (
          <AdminDisclosure title="Plex-Bibliotheks-Scan">
            <p className="muted">
              Prüft den aktuellen Bestand einschließlich Staffeln. Eine vollständig ungesehene Serie erscheint
              einmal auf der Bucketliste; bei begonnenen Serien nur vorhandene Staffeln ohne gesehene Episode.
              Sichtungen aus Trakt und Geza zählen mit. Specials (Staffel 0) werden wie andere Staffeln
              behandelt.
            </p>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={watchedOnly}
                disabled={busy}
                onChange={(e) =>
                  void saveScanSettings({
                    watchedOnly: e.target.checked,
                    enabled: scanEnabled,
                    sections: scanSections,
                  })
                }
              />
              Ungesehenen Plex-Bestand automatisch in die Bucketliste übernehmen
            </label>
            <p className="muted small">
              Ein- und Ausschalten dieses automatischen Jobs findest du unter{' '}
              <a href="#betrieb">Jobs & Diagnose</a> im Menü „Automatische Jobs“.
            </p>
            <label>
              Uhrzeit (Europe/Berlin)
              <select
                value={scanHour}
                disabled={busy}
                onChange={(e) => {
                  const hour = Number(e.target.value);
                  setScanHour(hour);
                  void action({
                    action: 'plex-scan-settings',
                    data: { watchedOnly, enabled: scanEnabled, sections: scanSections, hour },
                  });
                }}
              >
                {Array.from({ length: 24 }, (_, hour) => (
                  <option key={hour} value={hour}>
                    {String(hour).padStart(2, '0')}:00 Uhr
                  </option>
                ))}
              </select>
            </label>
            {plexSections.length > 0 && (
              <fieldset>
                <legend>Bibliotheken für den Plex-Abgleich</legend>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={!scanSections.length}
                    disabled={busy}
                    onChange={(e) =>
                      void saveScanSettings({
                        watchedOnly,
                        enabled: scanEnabled,
                        sections: e.target.checked ? [] : ['none'],
                      })
                    }
                  />
                  Alle Bibliotheken
                </label>
                <p className="muted">
                  Nur die ausgewählten Bibliotheken werden gelesen und abgeglichen. Der bisherige Stand
                  anderer Bibliotheken bleibt erhalten. „Alle Bibliotheken“ prüft den gesamten Bestand.
                </p>
                {plexSections.map((s) => (
                  <label key={s.key} className="checkbox">
                    <input
                      type="checkbox"
                      checked={scanSections.includes(s.key)}
                      disabled={busy}
                      onChange={(e) =>
                        void saveScanSettings({
                          watchedOnly,
                          enabled: scanEnabled,
                          sections: e.target.checked
                            ? [...scanSections.filter((k) => k !== 'none'), s.key]
                            : scanSections.filter((k) => k !== s.key).length
                              ? scanSections.filter((k) => k !== s.key)
                              : ['none'],
                        })
                      }
                    />
                    {s.title} ({s.type === 'movie' ? 'Filme' : 'Serien'})
                  </label>
                ))}
              </fieldset>
            )}
            <div className="button-row">
              <button
                className="button"
                disabled={busy}
                onClick={() => action({ action: 'plex-scan-preview' })}
              >
                Änderungen vorab prüfen
              </button>
              <button
                className="button primary"
                disabled={busy}
                onClick={() => action({ action: 'plex-scan' })}
              >
                Jetzt scannen
              </button>
            </div>
            {scanPreview && (
              <div>
                <h3>Vorschau: {scanPreview.changed} Änderungen</h3>
                {scanPreview.scannedLibraries && <p>Geprüft: {scanPreview.scannedLibraries.join(', ')}</p>}
                {!!scanPreview.conflicts && (
                  <p className="error">
                    {scanPreview.conflicts} Einträge konnten nicht zugeordnet werden und bleiben unverändert.
                    Die übrigen Titel können verarbeitet werden. Nach „Jetzt scannen“ lassen sich die Fälle
                    unter „Aufträge und Ergebnisse“ genauer prüfen.
                  </p>
                )}
                {!!scanPreview.issues?.length && (
                  <ul>
                    {scanPreview.issues.map((issue, i) => (
                      <li key={i}>
                        <strong>{issue.title}</strong> · {issue.library}: {issue.reason}
                      </li>
                    ))}
                  </ul>
                )}
                {!!scanPreview.watchedRestores && (
                  <p>
                    {scanPreview.watchedRestores} fehlende Gesehen-Markierungen werden in Plex
                    wiederhergestellt.
                  </p>
                )}
                {!!scanPreview.incompleteSeries && (
                  <p>
                    {scanPreview.incompleteSeries} Serien können wegen unklarer Episodendaten nicht neu
                    einsortiert werden. Bestehende Zuordnungen bleiben erhalten; Details stehen im
                    Ereignisprotokoll.
                  </p>
                )}
                <p>
                  Bis zu 200 Änderungen werden angezeigt. „Jetzt scannen“ prüft den dann aktuellen Bestand
                  erneut.
                </p>
                <ul>
                  {scanPreview.changes.map((c) => (
                    <li key={c.id}>
                      {c.title} ({c.kind}): {c.before} → {c.after} · {c.assignment_reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </AdminDisclosure>
        )}
        {plexConfigured && (
          <AdminDisclosure title="Plex-Reviews nachziehen">
            <p className="muted">
              Ruft für alle Titel mit Plex-Verweis die persönliche Plex-Review erneut ab und speichert sie.
              Läuft im Hintergrund über die Warteschlange, ein erneuter Klick stößt einen frischen Abgleich
              an.
            </p>
            <div className="button-row">
              <button
                className="button primary"
                disabled={busy}
                onClick={() => action({ action: 'plex-review-batch' })}
              >
                Plex-Reviews für alle Titel abgleichen
              </button>
            </div>
          </AdminDisclosure>
        )}
        {jellyfin}
      </section>
      <section className="admin-topic" id="community">
        <h2>Community & Datenschutz</h2>
        {community}
        <AdminDisclosure title="Datenschutzangaben">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void action({ action: 'privacy-settings', data: Object.fromEntries(form) });
            }}
          >
            <p className="muted">
              Diese Angaben erscheinen auf der öffentlichen Datenschutzseite. Name und ladungsfähige Anschrift
              müssen zum Betreiber dieser Geza-Instanz passen.
            </p>
            {(!formValues.PRIVACY_CONTROLLER_NAME ||
              !formValues.PRIVACY_CONTROLLER_ADDRESS ||
              !formValues.PRIVACY_CONTROLLER_EMAIL) && (
              <p className="error" role="alert">
                Verantwortlicher, Anschrift und Kontakt-E-Mail müssen vor der öffentlichen Nutzung ergänzt
                werden.
              </p>
            )}
            <div className="form-grid">
              <label>
                Verantwortlicher
                <input
                  name="PRIVACY_CONTROLLER_NAME"
                  maxLength={300}
                  value={formValues.PRIVACY_CONTROLLER_NAME || ''}
                  onChange={(event) =>
                    setFormValues((current) => ({ ...current, PRIVACY_CONTROLLER_NAME: event.target.value }))
                  }
                />
              </label>
              <label>
                Kontakt-E-Mail
                <input
                  name="PRIVACY_CONTROLLER_EMAIL"
                  type="email"
                  maxLength={254}
                  value={formValues.PRIVACY_CONTROLLER_EMAIL || ''}
                  onChange={(event) =>
                    setFormValues((current) => ({ ...current, PRIVACY_CONTROLLER_EMAIL: event.target.value }))
                  }
                />
              </label>
              <label>
                Ladungsfähige Anschrift
                <textarea
                  name="PRIVACY_CONTROLLER_ADDRESS"
                  rows={4}
                  maxLength={1000}
                  value={formValues.PRIVACY_CONTROLLER_ADDRESS || ''}
                  onChange={(event) =>
                    setFormValues((current) => ({
                      ...current,
                      PRIVACY_CONTROLLER_ADDRESS: event.target.value,
                    }))
                  }
                />
              </label>
              <label>
                Hosting-Anbieter und Standort
                <textarea
                  name="PRIVACY_HOSTING_PROVIDER"
                  rows={4}
                  maxLength={500}
                  value={formValues.PRIVACY_HOSTING_PROVIDER || ''}
                  onChange={(event) =>
                    setFormValues((current) => ({ ...current, PRIVACY_HOSTING_PROVIDER: event.target.value }))
                  }
                />
              </label>
            </div>
            <button className="button primary" disabled={busy || demo}>
              Datenschutzangaben speichern
            </button>
          </form>
        </AdminDisclosure>
      </section>
      <section className="admin-topic" id="bibliothek">
        <h2>Bibliothek & Listen</h2>
        {library}
        <AdminDisclosure title="Metadaten ergänzen">
          <p className="muted">
            Erst Plex, danach TMDB für Filme und TVDB für Serien. Dein Tagebuch bleibt währenddessen
            benutzbar.
          </p>
          <div className="button-row">
            <button className="button primary" disabled={busy} onClick={() => action({ action: 'enrich' })}>
              Fehlende Metadaten laden
            </button>
            <button className="button" disabled={busy} onClick={() => action({ action: 'retry' })}>
              Fehlgeschlagene Aufgaben wiederholen
            </button>
          </div>
        </AdminDisclosure>
      </section>
      <section className="admin-topic" id="daten">
        <h2>Import, Export & Sicherung</h2>
        <AdminDisclosure title={demo ? 'Trakt-Import ausprobieren' : 'Trakt-Export importieren'}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void uploadTrakt(e.currentTarget);
            }}
          >
            <p className="muted">
              Lade die ZIP aus deinem Trakt-Export hoch. Geza entpackt sie, erkennt die passenden JSON-Dateien
              und importiert Sichtungen, Watchlist, Bewertungen, Reviews und Sammlung.
            </p>
            <h3>Einordnung nach dem Import</h3>
            <p>
              {plexConfigured
                ? `Anschließend wird Plex abgeglichen. ${watchedOnly ? 'Vorhandene ungesehene Filme und Serien kommen in die Bucketliste; bei begonnenen Serien nur Staffeln ohne gesehene Episode.' : 'Die automatische Aufnahme des Plex-Bestands ist ausgeschaltet.'}`
                : 'Du kannst jetzt schon importieren. Collection-Titel ohne eigene Aktivität bleiben zunächst in der Rumpelkammer. Sobald Plex verbunden ist, wird der vorhandene Bestand ohne erneuten Import eingeordnet.'}
            </p>
            {!plexConfigured && (
              <label className="checkbox">
                <input type="checkbox" name="collectionWishes" />
                Ungesehene Collection-Titel als Wünsche übernehmen (keine bestätigte Verfügbarkeit)
              </label>
            )}
            {demo && (
              <p>
                Nur Vorschau (max. 10 MiB ZIP / 20 MiB JSON): Es werden keine importierten Daten gespeichert.
                Kein Dublettenabgleich.
              </p>
            )}
            <div className="upload-box">
              <input name="file" type="file" accept=".zip,application/zip" required />
              <button
                type="button"
                className="button"
                disabled={importing || busy}
                onClick={(e) => {
                  const form = e.currentTarget.form;
                  if (form?.reportValidity()) void uploadTrakt(form, true);
                }}
              >
                Import-Vorschau
              </button>
              <button className="button primary" disabled={importing || busy}>
                {importing ? 'Import lauft ...' : 'ZIP importieren'}
              </button>
            </div>
            {importReport && (
              <div className="import-report" role="status">
                {importReport.plexFollowup && (
                  <p>
                    {importReport.plexFollowup === 'queued'
                      ? 'Import gespeichert. Plex-Abgleich eingeplant.'
                      : importReport.plexFollowup === 'failed-to-queue'
                        ? 'Import gespeichert. Plex-Abgleich konnte nicht eingeplant werden; bitte manuell starten.'
                        : 'Import gespeichert. Plex-Prüfung erfolgt nach Einrichtung.'}
                  </p>
                )}
                <span>
                  Dateien <strong>{importReport.files.toLocaleString('de-DE')}</strong>
                </span>
                <span>
                  Titel <strong>{importReport.media.toLocaleString('de-DE')}</strong>
                </span>
                <span>
                  Watches <strong>{importReport.watches.toLocaleString('de-DE')}</strong>
                </span>
                <span>
                  Bewertungen <strong>{importReport.ratings.toLocaleString('de-DE')}</strong>
                </span>
                <span>
                  Reviews <strong>{importReport.reviews.toLocaleString('de-DE')}</strong>
                </span>
                <span>
                  Unklare Zeiten <strong>{importReport.unknownDates.toLocaleString('de-DE')}</strong>
                </span>
              </div>
            )}
          </form>
        </AdminDisclosure>
        {transfer}
      </section>
      <section className="admin-topic" id="betrieb">
        <h2>Jobs & Diagnose</h2>
        <AdminDisclosure title="Automatische Jobs">
          <div className="job-row">
            <div>
              <strong>Plex-Bibliotheks-Scan</strong>
              <p className="muted small">
                Gleicht die Plex-Bibliothek täglich mit Geza ab: neue Titel, Sichtungen und gelöschte Titel.
              </p>
            </div>
            <div className="job-meta">
              <span>Startzeit: {String(scanHour).padStart(2, '0')}:00 Uhr (Berlin)</span>
              <span>
                Letzte Ausführung:{' '}
                {lastRunAt ? new Date(lastRunAt).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' }) : '–'}
              </span>
              <span className={nextScan?.error ? 'error' : ''}>Status: {scanStatus}</span>
            </div>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={scanEnabled}
                disabled={busy}
                onChange={(e) =>
                  void saveScanSettings({ watchedOnly, enabled: e.target.checked, sections: scanSections })
                }
              />
              Aktiv
            </label>
          </div>
          <div className="job-row">
            <div>
              <strong>Plex-Sicherheitsnetz</strong>
              <p className="muted small">
                Holt alle 15 Minuten neue Sichtungen aus der Plex-Wiedergabehistorie sowie neue Bewertungen
                mit Review – auch wenn Plex keine Webhooks sendet. Bereits per Webhook erfasste Ereignisse
                werden nicht doppelt übernommen.
              </p>
            </div>
            <div className="job-meta">
              <span>Intervall: alle 15 Minuten</span>
              <span>
                Letzte Ausführung:{' '}
                {plexSync?.updatedAt
                  ? new Date(plexSync.updatedAt).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' })
                  : '–'}
              </span>
              <span className={plexSync?.error ? 'error' : ''}>
                Status:{' '}
                {!plexSync
                  ? 'Noch keine Ausführung.'
                  : plexSync.error
                    ? `Fehlgeschlagen: ${plexSync.error}`
                    : plexSync.status === 'running'
                      ? 'Läuft gerade.'
                      : 'Erfolgreich.'}
              </span>
            </div>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={syncEnabled}
                disabled={busy}
                onChange={async (e) => {
                  const enabled = e.target.checked;
                  if (await action({ action: 'plex-sync-settings', data: { enabled } }))
                    setSyncEnabled(enabled);
                }}
              />
              Aktiv
            </label>
          </div>
        </AdminDisclosure>
        {jobs}
        <AdminDisclosure title="Fehlerdiagnose">
          <p className="muted">
            Zeichnet vorübergehend den Auslöser von Plex-Zugriffen und eine zufällige Browser-Instanz auf.
            Zugangsdaten und vollständige Webhook-Inhalte werden nicht gespeichert.
          </p>
          <p>
            Status:{' '}
            <strong>
              {diagnosticsUntil && new Date(diagnosticsUntil).getTime() > Date.now()
                ? `aktiv bis ${new Date(diagnosticsUntil).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' })}`
                : 'aus'}
            </strong>
          </p>
          <div className="button-row">
            {[1, 6, 24].map((hours) => (
              <button
                className={hours === 6 ? 'button primary' : 'button'}
                type="button"
                disabled={busy || demo}
                key={hours}
                onClick={() => action({ action: 'diagnostic-logging', hours })}
              >
                Für {hours} {hours === 1 ? 'Stunde' : 'Stunden'} aktivieren
              </button>
            ))}
            <button
              className="button"
              type="button"
              disabled={busy || demo || !diagnosticsUntil}
              onClick={() => action({ action: 'diagnostic-logging', hours: 0 })}
            >
              Deaktivieren
            </button>
            <a className="button" href="/api/admin/diagnostics/export?hours=6">
              Diagnose der letzten 6 Stunden als JSON
            </a>
          </div>
          <p className="muted small">
            Die Aufzeichnung endet automatisch. Der Export enthält auch das normale Ereignisprotokoll und die
            zugehörigen Auftragsläufe im gewählten Zeitraum.
          </p>
        </AdminDisclosure>
      </section>
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
    </>
  );
}
