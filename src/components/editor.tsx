'use client';
import { useState, useRef, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Pencil, Save, X, Globe, Trash2 } from 'lucide-react';
import type { Media } from '@/lib/types';
import { AssignmentEditor } from './assignment-editor';
import { DeleteMediaButton } from './delete-media-button';
import { MentionEditor } from './mention-editor';
import { ShareButton } from './share-button';
async function post(body: unknown) {
  const r = await fetch('/api/admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw Error((await r.json()).error || 'Speichern fehlgeschlagen');
  window.dispatchEvent(new Event('geza:catalog-changed'));
}
export function MediaEditor({
  item,
  seriesOptions = [],
  specialOptions = [],
}: {
  item: Media;
  seriesOptions?: { id: string; title: string }[];
  specialOptions?: { id: string; title: string }[];
}) {
  const params = useSearchParams();
  const [open, setOpen] = useState(() => params.get('new') === '1'),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const router = useRouter();
  return (
    <>
      <div className="button-row media-actions">
        <button className="button" onClick={() => setOpen(!open)}>
          <Pencil size={15} /> Details bearbeiten
        </button>
        {['episode', 'season'].includes(item.kind) && <AssignmentEditor item={item} />}
        <DeleteMediaButton item={item} />
        <ShareButton title={item.title} year={item.year} />
      </div>
      {open && (
        <div className="modal-backdrop">
          <section role="dialog" aria-modal="true" aria-label="Details bearbeiten" className="modal">
            <div className="section-heading">
              <h2>Details bearbeiten</h2>
              <button className="icon-button" onClick={() => setOpen(false)} aria-label="Schließen">
                <X />
              </button>
            </div>
            <p className="muted small">
              Gespeicherte Felder bleiben bei automatischen Metadatenupdates erhalten. Länder und Genres
              bearbeiten die Originalwerte; Alias-Regeln werden anschließend angewendet.
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setError('');
                const form = new FormData(e.currentTarget);
                const data: Record<string, unknown> = {};
                for (const k of ['title', 'original_title', 'summary', 'certification'])
                  data[k] = String(form.get(k) || '');
                for (const k of ['year', 'runtime']) data[k] = form.get(k) ? Number(form.get(k)) : null;
                for (const k of ['countries', 'genres', 'directors', 'actors'])
                  data[k] = String(form.get(k) || '')
                    .split(',')
                    .map((x) => x.trim())
                    .filter(Boolean);
                data.series = String(form.get('series') || '').trim();
                data.specials = ['special_1', 'special_2']
                  .map((name) => String(form.get(name) || '').trim())
                  .filter((title, index, titles) => title && titles.indexOf(title) === index);
                data.ids = Object.fromEntries(
                  ['imdb', 'tmdb', 'tvdb'].map((provider) => [
                    provider,
                    String(form.get(provider) || '').trim(),
                  ]),
                );
                try {
                  await post({ action: 'media', id: item.id, data });
                  setOpen(false);
                  router.refresh();
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <div className="form-grid">
                {[
                  ['title', 'Titel'],
                  ['original_title', 'Originaltitel'],
                  ['year', 'Erscheinungsjahr'],
                  ['runtime', 'Laufzeit (Minuten)'],
                  ['certification', 'Altersfreigabe'],
                  ['countries', 'Original-Länder, mit Komma getrennt'],
                  ['genres', 'Original-Genres'],
                  ['directors', 'Regie'],
                  ['actors', 'Besetzung (maximal 10)'],
                ].map(([key, label]) => (
                  <label key={key}>
                    {label}
                    <input
                      required={key === 'title'}
                      name={key}
                      type={['year', 'runtime'].includes(key) ? 'number' : 'text'}
                      defaultValue={
                        key === 'countries'
                          ? (item.original_countries ?? item.countries).join(', ')
                          : key === 'genres'
                            ? (item.original_genres ?? item.genres).join(', ')
                            : Array.isArray(item[key as keyof Media])
                              ? (item[key as keyof Media] as string[]).join(', ')
                              : String(item[key as keyof Media] ?? '')
                      }
                    />
                  </label>
                ))}
                <label>
                  Filmreihe
                  <input
                    name="series"
                    list="film-series-options"
                    autoComplete="off"
                    defaultValue={item.series_title ?? ''}
                    placeholder="Neue Filmreihe anlegen oder bestehende wählen"
                  />
                  <datalist id="film-series-options">
                    {seriesOptions.map((s) => (
                      <option key={s.id} value={s.title} />
                    ))}
                  </datalist>
                </label>
                <label>
                  IMDb-ID
                  <input
                    name="imdb"
                    defaultValue={item.ids.imdb ?? ''}
                    pattern="tt[0-9]+"
                    placeholder="tt1234567"
                  />
                </label>
                <label>
                  Spezial (maximal 2)
                  <span className="special-inputs">
                    {[0, 1].map((index) => (
                      <input
                        key={index}
                        name={`special_${index + 1}`}
                        list="special-collection-options"
                        autoComplete="off"
                        defaultValue={item.specials?.[index]?.title ?? ''}
                        placeholder={
                          index === 0 ? 'Spezialliste anlegen oder wählen' : 'Zweite Spezialliste (optional)'
                        }
                      />
                    ))}
                  </span>
                  <datalist id="special-collection-options">
                    {specialOptions.map((special) => (
                      <option key={special.id} value={special.title} />
                    ))}
                  </datalist>
                </label>
                {['tvdb', 'tmdb'].map((provider) => (
                  <label key={provider}>
                    {provider.toUpperCase()}-ID
                    <input
                      name={provider}
                      defaultValue={item.ids[provider] ?? ''}
                      pattern="[1-9][0-9]*"
                      placeholder="12345"
                    />
                  </label>
                ))}
              </div>
              <label>
                Zusammenfassung
                <textarea name="summary" rows={6} defaultValue={item.summary} />
              </label>
              {error && (
                <p role="alert" className="error">
                  {error}
                </p>
              )}
              <button className="button primary" disabled={busy}>
                <Save size={16} />
                {busy ? 'Speichert …' : 'Änderungen speichern'}
              </button>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
export type Review = {
  id: string;
  body: string;
  spoiler: boolean;
  is_public: boolean;
  parent_source_id?: string;
  created_at: string;
};
export function ReviewEditor({
  review,
  mediaId,
  rating,
}: {
  review?: Review;
  mediaId: string;
  rating: number | null;
}) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [loadingPlexReview, setLoadingPlexReview] = useState(false);
  const [loadedBody, setLoadedBody] = useState(review?.body || '');
  const [bodyVersion, setBodyVersion] = useState(0);
  const [loadedRating, setLoadedRating] = useState<number | null>(null);
  useEffect(() => {
    setLoadedBody(review?.body || '');
  }, [review?.body]);
  const spoilerRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  return (
    <>
      <button className="text-link" onClick={() => setOpen(!open)}>
        {review ? (
          <>
            <Pencil size={13} /> Bearbeiten / Sichtbarkeit
          </>
        ) : (
          '＋ Review schreiben'
        )}
      </button>
      {open && (
        <form
          className="review-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const f = new FormData(e.currentTarget);
            try {
              await post({
                action: 'review',
                id: review?.id,
                mediaId,
                data: {
                  body: f.get('body'),
                  spoiler: f.get('spoiler') === 'on',
                  is_public: f.get('is_public') === 'on',
                  rating: rating == null ? loadedRating : null,
                },
              });
              setLoadedRating(null);
              setOpen(false);
              router.refresh();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <MentionEditor key={bodyVersion} initialBody={loadedBody} />
          <button
            type="button"
            className="text-link"
            disabled={loadingPlexReview}
            onClick={async () => {
              setLoadingPlexReview(true);
              setError('');
              try {
                const r = await fetch('/api/admin', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ action: 'plex-review', mediaId }),
                });
                const data = await r.json();
                if (!r.ok) throw Error(data.error || 'Laden fehlgeschlagen');
                setLoadedBody(data.body);
                setBodyVersion((v) => v + 1);
                if (spoilerRef.current) spoilerRef.current.checked = data.spoiler;
                if (rating == null && typeof data.rating === 'number') {
                  setLoadedRating(data.rating);
                  window.dispatchEvent(
                    new CustomEvent('plex-rating', { detail: { mediaId, rating: data.rating } }),
                  );
                }
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setLoadingPlexReview(false);
              }
            }}
          >
            {loadingPlexReview ? 'Lädt …' : 'Review laden'}
          </button>
          <label className="checkbox">
            <input ref={spoilerRef} name="spoiler" type="checkbox" defaultChecked={review?.spoiler} /> Enthält
            Spoiler
          </label>
          <label className="checkbox">
            <input name="is_public" type="checkbox" defaultChecked={review?.is_public ?? true} />
            <Globe size={15} /> Öffentlich veröffentlichen — ohne Anschauinformationen
          </label>
          {error && <p className="error">{error}</p>}
          <button disabled={busy} className="button primary">
            {busy ? 'Speichert …' : 'Review speichern'}
          </button>
        </form>
      )}
    </>
  );
}
export function RatingEditor({ id, rating }: { id: string; rating: number | null }) {
  const router = useRouter();
  const [error, setError] = useState(''),
    [value, setValue] = useState(rating),
    [pending, setPending] = useState<number | null>(null);
  useEffect(() => setValue(rating), [rating]);
  useEffect(() => {
    function onPlexRating(e: Event) {
      const detail = (e as CustomEvent).detail;
      if (detail?.mediaId === id && typeof detail.rating === 'number') setPending(detail.rating);
    }
    window.addEventListener('plex-rating', onPlexRating);
    return () => window.removeEventListener('plex-rating', onPlexRating);
  }, [id]);
  async function save(n: number | null) {
    try {
      await post({ action: 'rating', id, rating: n });
      setValue(n);
      setPending(null);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div>
      <label>
        Deine Bewertung
        <select
          aria-label="Deine Bewertung"
          value={pending ?? value ?? ''}
          onChange={(e) => save(e.target.value ? Number(e.target.value) : null)}
        >
          <option value="">Nicht bewertet</option>
          {Array.from({ length: 10 }, (_, i) => (
            <option key={i} value={i + 1}>
              {'★'.repeat(i + 1)} {i + 1}/10
            </option>
          ))}
        </select>
      </label>
      {pending != null && pending !== value && (
        <p className="muted small">
          Aus Plex geladen ({pending}/10), noch nicht gespeichert.{' '}
          <button type="button" className="text-link" onClick={() => save(pending)}>
            Übernehmen
          </button>{' '}
          <button type="button" className="text-link" onClick={() => setPending(null)}>
            Verwerfen
          </button>
        </p>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
function berlinLocalInputValue(iso: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value;
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}
function invalidateHistoryCache() {
  try {
    sessionStorage.setItem('history:invalidated', String(Date.now()));
  } catch {
    /* Storage-Zugriff darf die Aktion nicht blockieren. */
  }
}
type Watch = { id: string; watched_at: string | null; time_estimated: boolean };
export function WatchEditor({ mediaId, watch }: { mediaId: string; watch: Watch }) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  if (!open)
    return (
      <>
        {watch.watched_at
          ? new Date(watch.watched_at).toLocaleString('de-DE', {
              timeZone: 'Europe/Berlin',
              dateStyle: 'medium',
              timeStyle: 'short',
            })
          : 'Zeitpunkt ungeklärt'}
        {watch.time_estimated && <small>Empfangszeit verwendet</small>}
        <button
          type="button"
          className="icon-button"
          aria-label="Anschauzeitpunkt bearbeiten"
          onClick={() => setOpen(true)}
        >
          <Pencil size={13} />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Anschauzeitpunkt löschen"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              await post({ action: 'watch-delete', id: watch.id, mediaId });
              invalidateHistoryCache();
              router.refresh();
            } catch (e) {
              setError((e as Error).message);
              setBusy(false);
            }
          }}
        >
          <Trash2 size={13} />
        </button>
        {error && <p className="error">{error}</p>}
      </>
    );
  return (
    <form
      className="watch-edit-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
          await post({
            action: 'watch',
            id: watch.id,
            mediaId,
            data: { watched_at: inputRef.current?.value || null },
          });
          invalidateHistoryCache();
          setOpen(false);
          router.refresh();
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <input
        ref={inputRef}
        type="datetime-local"
        aria-label="Anschauzeitpunkt"
        defaultValue={watch.watched_at ? berlinLocalInputValue(watch.watched_at) : ''}
      />
      <button disabled={busy} className="button primary">
        <Save size={14} />
        {busy ? 'Speichert …' : 'Speichern'}
      </button>
      <button type="button" className="button" onClick={() => setOpen(false)}>
        Abbrechen
      </button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}
export function WatchCreator({ mediaId, kind }: { mediaId: string; kind?: string }) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const [includeChildren, setIncludeChildren] = useState(true);
  const hierarchy = kind === 'show' || kind === 'season';
  const router = useRouter();
  if (!open)
    return (
      <button type="button" className="text-link" onClick={() => setOpen(true)}>
        ＋ Anschauzeitpunkt hinzufügen
      </button>
    );
  return (
    <form
      className="watch-edit-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
          await post({
            action: 'watch-create',
            mediaId,
            includeChildren: hierarchy && includeChildren,
            data: { watched_at: inputRef.current?.value || null },
          });
          invalidateHistoryCache();
          setOpen(false);
          router.refresh();
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <input ref={inputRef} type="datetime-local" aria-label="Anschauzeitpunkt" />
      {hierarchy && (
        <label>
          <input
            type="checkbox"
            checked={includeChildren}
            onChange={(e) => setIncludeChildren(e.target.checked)}
          />{' '}
          Datum auch auf noch ungesehene, bis dahin erschienene Folgen{kind === 'show' ? ' und Staffeln' : ''}{' '}
          anwenden
        </label>
      )}
      {hierarchy && (
        <p className="muted small">
          Vorhandene Sichtungen bleiben erhalten. Neue Folgen werden später nicht automatisch als gesehen
          markiert. Ohne TMDB werden nur bereits bekannte Folgen berücksichtigt.
        </p>
      )}
      <button disabled={busy} className="button primary">
        <Save size={14} />
        {busy ? 'Speichert …' : 'Hinzufügen'}
      </button>
      <button type="button" className="button" onClick={() => setOpen(false)}>
        Abbrechen
      </button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}

export function PlexWatchLoader({ mediaId }: { mediaId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const router = useRouter();
  return (
    <div>
      <button
        type="button"
        className="text-link"
        disabled={busy}
        title="Letzten Anschauzeitpunkt aus Plex übernehmen"
        onClick={async () => {
          setBusy(true);
          setError('');
          setMessage('');
          try {
            const response = await fetch('/api/admin', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'plex-watch', mediaId }),
            });
            const data = await response.json();
            if (!response.ok) throw Error(data.error || 'Laden fehlgeschlagen');
            setMessage(
              data.added
                ? 'Letzten Anschauzeitpunkt aus Plex übernommen.'
                : 'Der Plex-Anschauzeitpunkt ist bereits vorhanden.',
            );
            invalidateHistoryCache();
            window.dispatchEvent(new Event('geza:catalog-changed'));
            router.refresh();
          } catch (error) {
            setError((error as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Lädt …' : 'Von Plex laden'}
      </button>
      {message && (
        <p role="status" className="muted small">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}

export function ExpandWatch({ mediaId, watchId }: { mediaId: string; watchId: string }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const router = useRouter();
  return (
    <>
      <button
        className="text-link"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            await post({ action: 'watch-expand', mediaId, id: watchId });
            invalidateHistoryCache();
            router.refresh();
          } catch (error) {
            setError((error as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Wird angewendet …' : 'Datum auf fehlende Sichtungen der Folgen anwenden'}
      </button>
      {error && <p className="error">{error}</p>}
    </>
  );
}
