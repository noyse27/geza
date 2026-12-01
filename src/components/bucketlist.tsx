'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Film, Tv, ArrowUpRight, LoaderCircle, X, Search as SearchIcon } from 'lucide-react';
import { MediaCard } from './media';
import type { Media } from '@/lib/types';
type Kind = 'movie' | 'show';
type TmdbResult = {
  tmdbId: number;
  title: string;
  original_title: string;
  year: number | null;
  summary: string;
  poster: string | null;
};
function AddBucketlistDialog({
  open,
  initialKind,
  onClose,
}: {
  open: boolean;
  initialKind: Kind;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<Kind>(initialKind),
    [title, setTitle] = useState(''),
    [year, setYear] = useState(''),
    [results, setResults] = useState<TmdbResult[] | null>(null),
    [loading, setLoading] = useState(false),
    [adding, setAdding] = useState(false),
    [error, setError] = useState('');
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) {
      setKind(initialKind);
      setTitle('');
      setYear('');
      setResults(null);
      setError('');
      setAdding(false);
      el.showModal();
    } else if (!open && el.open) el.close();
  }, [open, initialKind]);
  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setLoading(true);
    setError('');
    setResults(null);
    try {
      const params = new URLSearchParams({ kind, q: title.trim() });
      if (year.trim()) params.set('year', year.trim());
      const r = await fetch(`/api/admin/tmdb-search?${params}`);
      const data = await r.json();
      if (!r.ok) throw Error(data.error || 'Suche fehlgeschlagen');
      setResults(data.results);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  async function pick(result: TmdbResult) {
    setAdding(true);
    setError('');
    try {
      const r = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bucketlist-add',
          data: {
            kind,
            tmdbId: result.tmdbId,
            title: result.title,
            original_title: result.original_title,
            year: result.year,
            summary: result.summary,
            poster: result.poster,
          },
        }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || 'Hinzufügen fehlgeschlagen');
      router.push(`/title/${data.id}?new=1`);
    } catch (e) {
      setError((e as Error).message);
      setAdding(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="scrobble-dialog bucketlist-dialog"
      aria-label="Zur Bucketliste hinzufügen"
      onCancel={(e) => {
        e.preventDefault();
        if (!adding) onClose();
      }}
      onClick={(e) => {
        if (e.target === dialog.current && !adding) onClose();
      }}
    >
      <div className="scrobble-heading">
        <h2>Hinzufügen</h2>
        <button className="icon-button" type="button" aria-label="Schließen" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <div className="segmented" role="group" aria-label="Art des Titels">
        <button
          type="button"
          className={kind === 'movie' ? 'active' : ''}
          aria-pressed={kind === 'movie'}
          onClick={() => {
            setKind('movie');
            setResults(null);
          }}
        >
          Film
        </button>
        <button
          type="button"
          className={kind === 'show' ? 'active' : ''}
          aria-pressed={kind === 'show'}
          onClick={() => {
            setKind('show');
            setResults(null);
          }}
        >
          Serie
        </button>
      </div>
      <form className="form-grid" onSubmit={search}>
        <label>
          Titel
          <input value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus />
        </label>
        <label>
          Jahr (optional)
          <input
            value={year}
            onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
            inputMode="numeric"
            placeholder="z. B. 2024"
          />
        </label>
        <button className="button primary" disabled={loading || adding}>
          {loading ? <LoaderCircle className="spin" size={16} /> : 'Suchen'}
        </button>
      </form>
      {error && <p className="error">{error}</p>}
      {results && (
        <div className="search-dropdown bucketlist-search-results">
          {results.length ? (
            results.map((r) => (
              <button
                type="button"
                key={r.tmdbId}
                className="suggestion"
                disabled={adding}
                onClick={() => pick(r)}
              >
                <div className="poster">
                  {r.poster ? (
                    <img src={r.poster} alt={`Poster: ${r.title}`} />
                  ) : (
                    <div
                      className="poster-placeholder"
                      style={{ '--poster-hue': String(((r.tmdbId * 37) % 80) + 20) } as React.CSSProperties}
                    >
                      {kind === 'movie' ? <Film /> : <Tv />}
                    </div>
                  )}
                </div>
                <div>
                  <strong>{r.title}</strong>
                  <small>{r.year || 'Jahr offen'}</small>
                </div>
                <ArrowUpRight size={15} />
              </button>
            ))
          ) : (
            <div className="search-message">Keine Treffer bei TMDB.</div>
          )}
        </div>
      )}
    </dialog>
  );
}
const normalize = (s: string) => s.toLocaleLowerCase('de-DE');
function matches(m: Media, q: string) {
  return [m.title, m.original_title, m.parent_title, m.year ? String(m.year) : '']
    .filter(Boolean)
    .some((field) => normalize(String(field)).includes(q));
}
export function BucketlistTabs({ movies, shows }: { movies: Media[]; shows: Media[] }) {
  const [tab, setTab] = useState<'movies' | 'shows'>('movies'),
    [filter, setFilter] = useState(''),
    [adding, setAdding] = useState(false);
  const q = normalize(filter.trim());
  const filteredMovies = useMemo(() => (q ? movies.filter((m) => matches(m, q)) : movies), [movies, q]);
  const filteredShows = useMemo(() => (q ? shows.filter((m) => matches(m, q)) : shows), [shows, q]);
  const items = tab === 'movies' ? filteredMovies : filteredShows;
  const count = (all: Media[], filtered: Media[]) =>
    q ? `${filtered.length} von ${all.length}` : String(all.length);
  return (
    <>
      <div className="search-wrap">
        <form className="search-box" role="search" onSubmit={(e) => e.preventDefault()}>
          <SearchIcon size={23} />
          <input
            type="search"
            aria-label="In der Bucketliste suchen"
            placeholder="Ein Film. Eine Serie. Eine Entdeckung."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setFilter('');
            }}
          />
          {filter && (
            <button
              className="icon-button"
              type="button"
              aria-label="Suche leeren"
              onClick={() => setFilter('')}
            >
              <X size={17} />
            </button>
          )}
          <button className="search-submit" type="submit" aria-label="Suche starten">
            <span>Suchen</span>
            <ArrowUpRight size={19} />
          </button>
        </form>
      </div>
      <div className="bucketlist-toolbar">
        <div className="segmented">
          <button className={tab === 'movies' ? 'active' : ''} onClick={() => setTab('movies')}>
            Filme ({count(movies, filteredMovies)})
          </button>
          <button className={tab === 'shows' ? 'active' : ''} onClick={() => setTab('shows')}>
            Serien / Staffeln ({count(shows, filteredShows)})
          </button>
        </div>
        <button
          type="button"
          className="icon-button bucketlist-plus"
          aria-label="Film oder Serie zur Bucketliste hinzufügen"
          title="Hinzufügen"
          onClick={() => setAdding(true)}
        >
          <Plus size={22} />
        </button>
      </div>
      <AddBucketlistDialog
        open={adding}
        initialKind={tab === 'movies' ? 'movie' : 'show'}
        onClose={() => setAdding(false)}
      />
      {items.length ? (
        <div className="poster-grid">
          {items.map((m) => (
            <MediaCard item={m} key={m.id} />
          ))}
        </div>
      ) : (
        <div className="empty">
          <h3>
            {q
              ? 'Keine Treffer in der Bucketliste.'
              : tab === 'movies'
                ? 'Keine ungesehenen Filme gefunden.'
                : 'Keine ungesehenen Serien gefunden.'}
          </h3>
        </div>
      )}
    </>
  );
}
