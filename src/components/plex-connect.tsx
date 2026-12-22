'use client';
import { useEffect, useRef, useState } from 'react';

async function request(action: string, id?: string) {
  const res = await fetch('/api/admin/plex-connect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, id }),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error || 'Plex-Verbindung fehlgeschlagen.');
  return data;
}

export function PlexConnect({ connected }: { connected: boolean }) {
  const [info, setInfo] = useState<{
    name: string;
    title: string;
    global: string;
    local: string;
    thumb: string;
  }>();
  const [servers, setServers] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [link, setLink] = useState('');
  const run = useRef(0);
  useEffect(() => {
    if (connected) void act('test');
    return () => {
      run.current++;
    };
  }, [connected]);
  async function act(action: string, id?: string) {
    if (action === 'disconnect' && !confirm('Plex von Geza trennen? Dein Tagebuch bleibt erhalten.')) return;
    const current = ++run.current;
    setBusy(action);
    setMessage('');
    const popup = action === 'start' ? window.open('about:blank', '_blank') : null;
    if (popup) popup.opener = null;
    try {
      const data = await request(action, id);
      if (current !== run.current) return;
      if (action === 'test') setInfo(data);
      if (action === 'start') {
        setLink(data.url);
        if (popup) popup.location.href = data.url;
        const until = Date.now() + 280000;
        while (Date.now() < until) {
          await new Promise((resolve) => setTimeout(resolve, 2500));
          if (current !== run.current) return;
          const result = await request('poll');
          if (current !== run.current) return;
          if (result.pending) continue;
          popup?.close();
          setServers(result.servers);
          return;
        }
        throw Error('Zeit abgelaufen. Bitte erneut anmelden.');
      }
      if (action === 'connect' || action === 'disconnect') {
        if (data.warning) alert(data.warning);
        window.location.reload();
      }
    } catch (e) {
      popup?.close();
      if (current === run.current) {
        if (action === 'test') setInfo(undefined);
        setMessage(e instanceof Error ? e.message : 'Verbindung fehlgeschlagen.');
      }
    } finally {
      if (current === run.current) {
        setBusy('');
        setLink('');
      }
    }
  }
  return (
    <section>
      <h3>Plex {info ? '· Verbunden' : connected ? '· Eingerichtet' : ''}</h3>
      {info && (
        <p>
          {info.thumb && <img alt="" width="32" height="32" referrerPolicy="no-referrer" src={info.thumb} />}{' '}
          <strong>{info.name}</strong> · {info.title} · Erreichbar
          <br />
          Plex.tv-ID {info.global} · Lokale ID {info.local}
        </p>
      )}
      {message && (
        <p role="alert" className="error">
          {message}
        </p>
      )}
      {busy === 'start' && (
        <p role="status">
          {link ? (
            <>
              <a href={link} target="_blank" rel="noreferrer">
                Bei Plex anmelden
              </a>{' '}
              und anschließend hier den Server auswählen.
            </>
          ) : (
            'Anmeldung wird vorbereitet …'
          )}
        </p>
      )}
      {servers.length > 0 ? (
        <>
          <p>Eigenen Plex-Server auswählen und verbinden. Geza startet anschließend den Bibliotheks-Scan.</p>
          {servers.map((s) => (
            <button
              type="button"
              className="button primary"
              disabled={!!busy}
              key={s.id}
              onClick={() => act('connect', s.id)}
            >
              {s.name}
            </button>
          ))}
        </>
      ) : (
        busy !== 'start' && (
          <>
            <button type="button" className="button primary" disabled={!!busy} onClick={() => act('start')}>
              {connected ? 'Server wechseln oder neu anmelden' : 'Mit Plex verbinden'}
            </button>
            {connected && (
              <>
                {' '}
                <button type="button" className="button" disabled={!!busy} onClick={() => act('test')}>
                  {busy === 'test' ? 'Prüfe Verbindung …' : 'Verbindung testen'}
                </button>{' '}
                <button type="button" className="button" disabled={!!busy} onClick={() => act('disconnect')}>
                  Trennen
                </button>
              </>
            )}
          </>
        )
      )}
      {(busy === 'start' || servers.length > 0) && (
        <button
          type="button"
          className="button"
          disabled={busy === 'connect'}
          onClick={() => {
            setServers([]);
            void act('cancel');
          }}
        >
          Abbrechen
        </button>
      )}
    </section>
  );
}
