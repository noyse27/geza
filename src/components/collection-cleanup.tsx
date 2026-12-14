'use client';

import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Collection = {
  id: string;
  title: string;
  kind: 'series' | 'special';
  members: number;
};

export function CollectionCleanup({ initial }: { initial: Collection[] }) {
  const [collections, setCollections] = useState(initial);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const router = useRouter();

  async function remove(collection: Collection) {
    const type = collection.kind === 'series' ? 'Filmreihe' : 'Spezialliste';
    if (
      !window.confirm(
        `${type} „${collection.title}“ löschen? Die Zuordnung zu ${collection.members} ${collection.members === 1 ? 'Film' : 'Filmen'} wird entfernt.`,
      )
    )
      return;
    setBusy(`${collection.kind}:${collection.id}`);
    setError('');
    try {
      const response = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'collection-delete',
          data: { kind: collection.kind, id: collection.id },
        }),
      });
      if (!response.ok) throw Error((await response.json()).error || 'Löschen fehlgeschlagen');
      setCollections((current) => current.filter((entry) => entry !== collection));
      window.dispatchEvent(new Event('geza:catalog-changed'));
      router.refresh();
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy('');
    }
  }

  return (
    <section className="panel collection-cleanup">
      <h2>Filmreihen und Speziallisten aufräumen</h2>
      <p className="muted">
        Beim Löschen werden alle Filmzuordnungen entfernt. Derselbe Name kann später erneut angelegt werden.
      </p>
      {(['series', 'special'] as const).map((kind) => {
        const entries = collections.filter((collection) => collection.kind === kind);
        return (
          <div key={kind}>
            <h3>{kind === 'series' ? 'Filmreihen' : 'Speziallisten'}</h3>
            {entries.length ? (
              <ul className="cleanup-list">
                {entries.map((collection) => {
                  const key = `${collection.kind}:${collection.id}`;
                  return (
                    <li key={key}>
                      <span>
                        <strong>{collection.title}</strong>
                        <small className="muted">
                          {collection.members} {collection.members === 1 ? 'Film' : 'Filme'}
                        </small>
                      </span>
                      <button
                        type="button"
                        className="button danger"
                        disabled={!!busy}
                        onClick={() => remove(collection)}
                      >
                        <Trash2 size={15} /> {busy === key ? 'Löscht …' : 'Löschen'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="muted small">Keine Einträge vorhanden.</p>
            )}
          </div>
        );
      })}
      {error && <p className="error">{error}</p>}
    </section>
  );
}
