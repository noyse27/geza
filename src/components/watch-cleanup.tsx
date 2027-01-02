'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Duplicate, Watch } from '@/lib/watch-duplicates';

function describe(w: Watch) {
  return `${w.local} · ${w.source === 'geza' ? 'Manuell' : w.source}${w.time_estimated ? ' (geschätzt)' : ''} · #${w.id}`;
}

export function WatchCleanup({ demo }: { demo: boolean }) {
  const router = useRouter();
  const [preview, setPreview] = useState<{ pairs: Duplicate[]; token: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function run(action: 'preview' | 'cleanup') {
    if (
      action === 'cleanup' &&
      (!preview || !window.confirm(`${preview.pairs.length} aufgelistete Duplikate dauerhaft löschen?`))
    )
      return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/admin/watch-duplicates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, token: preview?.token }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data) {
        setPreview(null);
        setMessage(
          data?.error || `Unerwartete Serverantwort (HTTP ${response.status}). Bitte erneut suchen.`,
        );
        return;
      }
      if (action === 'preview') {
        setPreview(data);
        setMessage(
          data.pairs.length ? `Gefundene Duplikate: ${data.pairs.length}` : 'Keine Duplikate gefunden.',
        );
      } else {
        setPreview(null);
        setMessage(`Dauerhaft entfernte Duplikate: ${data.removed}`);
        router.refresh();
      }
    } catch {
      setPreview(null);
      setMessage('Keine Serverantwort erhalten. Bitte das Ergebnis durch eine neue Suche prüfen.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <p className="muted">
        Doppelte Sichtungen desselben Films oder derselben Episode am selben Tag mit höchstens 10 Minuten
        Abstand (Berliner Zeit). Automatische Einträge haben Vorrang vor manuellen. Die Suche ändert keine
        Daten.
      </p>
      <div className="button-row">
        <button type="button" disabled={busy || demo} onClick={() => run('preview')}>
          Duplikate suchen
        </button>
        {!!preview?.pairs.length && (
          <button className="danger" type="button" disabled={busy || demo} onClick={() => run('cleanup')}>
            Duplikate bereinigen
          </button>
        )}
      </div>
      <p role="status">{busy ? 'Bitte warten …' : message}</p>
      {!!preview?.pairs.length && (
        <ol style={{ maxHeight: '26rem', overflowY: 'auto' }}>
          {preview.pairs.map(({ keep, remove }) => (
            <li key={remove.id} style={{ marginBottom: '1rem' }}>
              <strong>{keep.title}</strong>
              <br />
              Behalten · {describe(keep)}
              <br />
              Entfernen · {describe(remove)}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
