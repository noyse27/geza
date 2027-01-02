'use client';
import { Copy, Eye, EyeOff, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AdminDisclosure } from './admin-disclosure';
import { JELLYFIN_WEBHOOK_TEMPLATE } from '@/lib/jellyfin-webhook';

type Props = {
  demo?: boolean;
  values: Record<string, string>;
  publicUrl: string;
  plexRestoreEnabled: boolean;
  lastWebhookAt: string | null;
  sync: { status: string; updatedAt: string; error: string | null } | null;
  lastSync: Record<string, number> | null;
};
type User = { id: string; name: string };

const when = (value: string) => new Date(value).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' });

export function JellyfinAdmin({
  demo = false,
  values,
  publicUrl,
  plexRestoreEnabled,
  lastWebhookAt,
  sync,
  lastSync,
}: Props) {
  const router = useRouter();
  const [form, setForm] = useState({
    JELLYFIN_URL: values.JELLYFIN_URL || '',
    JELLYFIN_API_KEY: values.JELLYFIN_API_KEY || '',
    JELLYFIN_USER_ID: values.JELLYFIN_USER_ID || '',
    JELLYFIN_PUSH_WATCHED: values.JELLYFIN_PUSH_WATCHED === '1' ? '1' : '0',
  });
  const [secret, setSecret] = useState(values.JELLYFIN_WEBHOOK_SECRET || '');
  const [users, setUsers] = useState<User[]>([]);
  const [showKey, setShowKey] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);
  const webhookBase = publicUrl || origin;
  const webhookUrl = secret && webhookBase ? `${webhookBase}/api/jellyfin/${secret}` : '';
  const configured = !!(values.JELLYFIN_URL && values.JELLYFIN_API_KEY && values.JELLYFIN_USER_ID);

  async function action(body: Record<string, unknown>) {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/admin/jellyfin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error);
      if (data.settings?.JELLYFIN_WEBHOOK_SECRET) setSecret(data.settings.JELLYFIN_WEBHOOK_SECRET);
      if (data.users) setUsers(data.users);
      setFailed(false);
      setMessage(data.message || 'Gespeichert.');
      router.refresh();
    } catch (error) {
      setFailed(true);
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const field = (key: keyof typeof form, label: string, secretField = false) => (
    <label key={key}>
      {label}
      <span className="secret-input">
        <input
          readOnly={demo}
          type={secretField && !showKey ? 'password' : 'text'}
          autoComplete="off"
          value={form[key]}
          onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))}
        />
        {secretField && (
          <button
            className="icon-button"
            type="button"
            title={showKey ? 'Wert ausblenden' : 'Wert anzeigen'}
            aria-label={showKey ? 'Wert ausblenden' : 'Wert anzeigen'}
            onClick={() => setShowKey((current) => !current)}
          >
            {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        )}
      </span>
    </label>
  );
  const copy = (text: string) => (
    <button
      className="icon-button"
      type="button"
      disabled={!text}
      title="Kopieren"
      aria-label="Kopieren"
      onClick={() => void navigator.clipboard.writeText(text)}
    >
      <Copy size={16} />
    </button>
  );
  return (
    <AdminDisclosure title={`Jellyfin${demo ? ' · Demo, schreibgeschützt' : ''}`}>
      <p className="muted">
        Sichtungen aus Jellyfin kommen per Webhook in Geza an, laufende Wiedergaben erscheinen bei „Now
        Playing“. Es wird nur der eingetragene Jellyfin-Benutzer berücksichtigt. Zugangsdaten werden
        verschlüsselt gespeichert.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void action({ action: 'save', data: form });
        }}
      >
        <div className="form-grid">
          {field('JELLYFIN_URL', 'Jellyfin-URL (z. B. http://192.168.1.10:8096)')}
          {field('JELLYFIN_API_KEY', 'API-Key (Jellyfin: Dashboard → API-Schlüssel)', true)}
          {field('JELLYFIN_USER_ID', 'Benutzer-ID')}
          {users.length > 0 && (
            <label>
              Benutzer auswählen
              <select
                value={users.some((user) => user.id === form.JELLYFIN_USER_ID) ? form.JELLYFIN_USER_ID : ''}
                onChange={(event) =>
                  setForm((current) => ({ ...current, JELLYFIN_USER_ID: event.target.value }))
                }
              >
                <option value="">Bitte wählen …</option>
                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={form.JELLYFIN_PUSH_WATCHED === '1'}
            disabled={demo || busy}
            onChange={(event) =>
              setForm((current) => ({ ...current, JELLYFIN_PUSH_WATCHED: event.target.checked ? '1' : '0' }))
            }
          />
          Sichtungen aus Geza und Plex in Jellyfin als gesehen markieren
        </label>
        <p className="muted small">
          Neue manuelle Sichtungen und Plex-Sichtungen werden in Jellyfin als gesehen markiert, sobald Geza
          sie verarbeitet hat. In die andere Richtung (Jellyfin → Plex) wirkt „Gesehen-Status aus Geza in Plex
          wiederherstellen“ unter Verbindungen – aktuell{' '}
          <strong>{plexRestoreEnabled ? 'eingeschaltet' : 'ausgeschaltet'}</strong>. Eine solche Markierung
          setzt nur den Status; Gezas Tagebuch erhält daraus keinen zusätzlichen Eintrag.
        </p>
        <div className="button-row">
          <button className="button primary" disabled={busy || demo}>
            Jellyfin speichern
          </button>
          <button
            className="button"
            type="button"
            disabled={busy || demo}
            onClick={() => void action({ action: 'test', data: form })}
          >
            Verbindung testen
          </button>
          <button
            className="button"
            type="button"
            disabled={busy || demo}
            onClick={() => void action({ action: 'generate-secret' })}
          >
            <RefreshCw size={16} /> Webhook-Secret generieren
          </button>
        </div>
        {message && (
          <p className={failed ? 'error' : 'muted'} role={failed ? 'alert' : 'status'}>
            {message}
          </p>
        )}
      </form>

      <h3>Webhook im Jellyfin-Plugin</h3>
      <p className="muted">
        Installiere das Plugin „Webhook“ (Dashboard → Plugins → Katalog) und lege ein{' '}
        <strong>Generic Destination</strong> an:
      </p>
      <ul className="muted small">
        <li>
          Webhook URL: <em>die Adresse unten</em>
        </li>
        <li>
          Notification Type: <strong>Playback Stop</strong> und <strong>User Data Saved</strong>
        </li>
        <li>
          User Filter: dein Benutzer · Item Type: <strong>Movies</strong> und <strong>Episodes</strong>
        </li>
        <li>
          „Send All Properties“ <strong>aus</strong>, Template (Content-Type: application/json):
        </li>
      </ul>
      <div className="webhook-box">
        <code>{webhookUrl || 'Erst ein Webhook-Secret generieren.'}</code>
        {copy(webhookUrl)}
      </div>
      <div className="webhook-box">
        <pre style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{JELLYFIN_WEBHOOK_TEMPLATE}</pre>
        {copy(JELLYFIN_WEBHOOK_TEMPLATE)}
      </div>
      <p className="muted small">
        Letzter Webhook-Eingang: <strong>{lastWebhookAt ? when(lastWebhookAt) : 'noch keiner'}</strong>
      </p>

      <h3>Jellyfin auf Gezas Stand bringen</h3>
      <p className="muted">
        Markiert alle Filme und Episoden, die Geza als gesehen kennt, in Jellyfin als gesehen – mit dem
        ursprünglichen Datum, soweit bekannt. Bereits gesehene Titel bleiben unverändert; nichts wird als
        ungesehen zurückgesetzt. Bei großen Bibliotheken kann das einige Minuten dauern.
      </p>
      <div className="button-row">
        <button
          className="button"
          type="button"
          disabled={busy || demo || !configured}
          onClick={() => void action({ action: 'sync' })}
        >
          Abgleich jetzt starten
        </button>
      </div>
      {!configured && (
        <p className="muted small">
          Erst URL, API-Key und Benutzer-ID speichern, dann ist der Abgleich möglich.
        </p>
      )}
      {sync && (
        <p className={sync.error ? 'error' : 'muted small'}>
          Letzter Abgleich: {when(sync.updatedAt)} –{' '}
          {sync.error
            ? `Fehlgeschlagen: ${sync.error}`
            : sync.status === 'running'
              ? 'läuft gerade.'
              : sync.status === 'pending'
                ? 'wartet auf den Worker.'
                : lastSync
                  ? `${lastSync.marked} markiert, ${lastSync.alreadyWatched} schon gesehen, ${lastSync.notInJellyfin} nicht in Jellyfin, ${lastSync.failed} Fehler.`
                  : 'abgeschlossen.'}{' '}
          <a href="/admin/jobs">Aufgabenprotokoll</a>
        </p>
      )}
    </AdminDisclosure>
  );
}
