'use client';

import { ArrowRightLeft, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ListKind, MaintenanceList } from '@/lib/list-maintenance';

const labels = { series: 'Filmreihe', special: 'Spezialliste' } as const;

export function ListMaintenance({ kind, initial }: { kind: ListKind; initial: MaintenanceList[] }) {
  const [lists, setLists] = useState(initial);
  const [query, setQuery] = useState('');
  const [changing, setChanging] = useState('');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const target: ListKind = kind === 'series' ? 'special' : 'series';
  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('de');
    return needle ? lists.filter((list) => list.title.toLocaleLowerCase('de').includes(needle)) : lists;
  }, [lists, query]);

  async function send(action: 'collection-delete' | 'collection-convert', list: MaintenanceList) {
    const key = `${action}:${list.id}`;
    setBusy(key);
    setMessage('');
    setError('');
    try {
      const response = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, data: { kind, id: list.id } }),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || 'Aktion fehlgeschlagen.');
      setLists((current) => current.filter((entry) => entry.id !== list.id));
      setChanging('');
      setMessage(
        action === 'collection-delete'
          ? `${labels[kind]} „${list.title}“ wurde gelöscht.`
          : `${labels[kind]} „${list.title}“ wurde in eine ${labels[target]} geändert.`,
      );
      window.dispatchEvent(new Event('geza:catalog-changed'));
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy('');
    }
  }

  return (
    <>
      <div className="toolbar list-maintenance-toolbar">
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={`${kind === 'series' ? 'Filmreihen' : 'Speziallisten'} durchsuchen …`}
          aria-label={`${kind === 'series' ? 'Filmreihen' : 'Speziallisten'} durchsuchen`}
          autoFocus
        />
        <span className="muted small">
          {visible.length} von {lists.length}
        </span>
      </div>
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <ul className="cleanup-list maintenance-list">
        {visible.map((list) => {
          const deleting = busy === `collection-delete:${list.id}`;
          return (
            <li key={list.id}>
              <span>
                <strong>{list.title}</strong>
                <small className="muted">
                  {list.members} {list.members === 1 ? 'Film' : 'Filme'}
                </small>
              </span>
              <div className="maintenance-actions">
                {changing === list.id ? (
                  <>
                    <select
                      aria-label={`${list.title} ändern zu`}
                      defaultValue=""
                      disabled={!!busy}
                      autoFocus
                      onChange={(event) => {
                        if (!event.target.value) return;
                        const confirmed = window.confirm(
                          `${labels[kind]} „${list.title}“ mit ${list.members} ${list.members === 1 ? 'Film' : 'Filmen'} wirklich in eine ${labels[target]} ändern?`,
                        );
                        if (confirmed) void send('collection-convert', list);
                        else {
                          event.target.value = '';
                          setChanging('');
                        }
                      }}
                    >
                      <option value="">Ziel auswählen …</option>
                      <option value={target}>{labels[target]}</option>
                    </select>
                    <button
                      className="button"
                      type="button"
                      disabled={!!busy}
                      onClick={() => setChanging('')}
                    >
                      Abbrechen
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="button"
                    disabled={!!busy}
                    onClick={() => setChanging(list.id)}
                  >
                    <ArrowRightLeft size={15} /> Ändern zu
                  </button>
                )}
                <button
                  type="button"
                  className="button danger"
                  disabled={!!busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        `${labels[kind]} „${list.title}“ löschen? Die Zuordnung zu ${list.members} ${list.members === 1 ? 'Film' : 'Filmen'} wird entfernt.`,
                      )
                    )
                      void send('collection-delete', list);
                  }}
                >
                  <Trash2 size={15} /> {deleting ? 'Löscht …' : 'Löschen'}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      {!visible.length && (
        <div className="empty">
          {lists.length ? 'Keine passenden Listen gefunden.' : 'Noch keine Listen vorhanden.'}
        </div>
      )}
    </>
  );
}
