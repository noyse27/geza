import { collectionHref } from '@/lib/collection-links';
import { countryLabel } from '@/lib/countries';
import { configuredFriendReviews } from '@/lib/friend-reviews';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getMedia, publicColumns, listFilmSeries, listSpecialCollections } from '@/lib/catalog';
import { query } from '@/lib/db';
import { isAdmin } from '@/lib/auth';
import { Poster, kindLabel, MediaRow, Stars } from '@/components/media';
import { Star } from 'lucide-react';
import { Back } from '@/components/navigation';
import { MediaEditor, ReviewEditor, RatingEditor, WatchEditor, WatchCreator } from '@/components/editor';
import { ReviewBody } from '@/components/review-body';
import type { Media } from '@/lib/types';
import { FriendReviews } from '@/components/friend-reviews';
import { FriendInstances } from '@/components/friend-instances';
import { friendRatings } from '@/lib/federation';
import { BucketPreference } from './bucket-preference';
import { originLabel } from '@/lib/media-origin';
import { seasonNavigation } from '@/lib/seasons';
import { SeasonSelector } from './season-selector';
import { SeriesCatalog } from './series-catalog';
import { ExpandWatch } from './editor';
import { queueSeriesCatalog } from '@/lib/series-catalog';
import { getSetting } from '@/lib/settings';
import { cookies } from 'next/headers';
import { commentSettings, reviewDiscussions } from '@/lib/review-comments';
import { ReviewDiscussion } from '@/components/review-discussion';
import { isDemo } from '@/lib/demo-mode';
import { PlexWatchLoader } from './editor';
import { mediaViewCount } from '@/lib/page-views';
import { ViewCounter } from '@/components/view-counter';
export async function MediaDetail({ id, modal = false }: { id: string; modal?: boolean }) {
  const admin = await isAdmin();
  const plexConfigured =
    admin && !isDemo() && !!(await getSetting('PLEX_URL')) && !!(await getSetting('PLEX_TOKEN'));
  const m = await getMedia(id, admin);
  if (!m) notFound();
  const viewCount = await mediaViewCount(id);
  const navigation = ['show', 'season', 'episode'].includes(m.kind) ? await seasonNavigation(m, admin) : null;
  const poster = m.poster || (m.kind === 'season' ? navigation?.show.poster : null);
  const seasonNumber = navigation?.season?.season ?? m.season;
  const catalogConfigured =
    admin && navigation && ['show', 'season'].includes(m.kind)
      ? await queueSeriesCatalog(navigation.show.id)
      : false;
  const displayTitle =
    m.kind === 'season' && navigation ? `${navigation.show.title} – Staffel ${m.season}` : m.title;
  const [seriesOptions, specialOptions] = admin
    ? await Promise.all([listFilmSeries(), listSpecialCollections()])
    : [[], []];
  if (['movie', 'show', 'episode'].includes(m.kind))
    await query(
      `INSERT INTO jobs(kind,dedupe_key,payload) VALUES('enrich',$1,$2) ON CONFLICT(dedupe_key) DO UPDATE SET status='pending',attempts=0,available_at=now(),updated_at=now() WHERE jobs.status IN ('done','failed') AND jobs.updated_at<now()-interval '7 days'`,
      [`detail-enrich:${id}`, JSON.stringify({ mediaId: id })],
    );
  const providerRatings = await query('SELECT provider,rating,url FROM provider_ratings WHERE media_id=$1', [
    id,
  ]);

  const friends = await configuredFriendReviews(id, m);
  const friendInstances = await friendRatings(m);
  const reviews = await query(
    `SELECT id,body,spoiler,is_public,parent_source_id,created_at FROM reviews WHERE media_id=$1 ${admin ? '' : 'AND is_public'} ORDER BY created_at DESC`,
    [id],
  );
  const discussionSettings = await commentSettings();
  const discussionReviewIds = discussionSettings.enabled
    ? reviews.filter((review) => review.is_public).map((review) => String(review.id))
    : [];
  const discussionBrowser = (await cookies()).get('geza_commenter')?.value;
  const discussions = await reviewDiscussions(discussionReviewIds, discussionBrowser);
  const watches = admin
    ? await query(
        'SELECT id,watched_at,time_estimated FROM watches WHERE media_id=$1 ORDER BY watched_at DESC NULLS LAST',
        [id],
      )
    : [];
  const rating = (await query('SELECT rating FROM ratings WHERE media_id=$1', [id]))[0]?.rating;
  const completion =
    admin && m.kind === 'season'
      ? (
          await query<{ season_completed_at: string | null; season_completion_source: string | null }>(
            'SELECT season_completed_at,season_completion_source FROM media WHERE id=$1',
            [id],
          )
        )[0]
      : null;
  const children =
    m.kind === 'show' || m.kind === 'season'
      ? await query<Media>(
          `SELECT ${publicColumns},m.plex_watched,m.season_completed_at,cardinality(m.seen_sources)>0 AS seen_evidence,
           (SELECT max(watched_at) FROM watches WHERE media_id=m.id) AS watched_at,
           EXISTS(SELECT 1 FROM watches WHERE media_id=m.id) AS has_watch
           FROM media m LEFT JOIN media p ON p.id=m.parent_id WHERE
           (($2::text='show' AND m.parent_id=$1 AND m.kind='season') OR
            ($2::text='season' AND m.kind='episode' AND (m.parent_id=$1 OR (m.parent_id=$3 AND m.season=$4))))
           AND ($5 OR NOT m.rumpel) ORDER BY m.season,m.episode,m.id`,
          [id, m.kind, m.parent_id, m.season, admin],
        )
      : [];
  const structured = {
    '@context': 'https://schema.org',
    '@type':
      m.kind === 'movie'
        ? 'Movie'
        : m.kind === 'episode'
          ? 'TVEpisode'
          : m.kind === 'season'
            ? 'TVSeason'
            : 'TVSeries',
    name: displayTitle,
    alternateName: m.original_title || undefined,
    description: m.summary || undefined,
    image: poster || undefined,
    datePublished: m.year ? String(m.year) : undefined,
    genre: m.genres,
    review: reviews
      .filter((r) => r.is_public && !r.parent_source_id)
      .map((r) => ({
        '@type': 'Review',
        author: { '@type': 'Person', name: 'Geza' },
        reviewBody: r.body,
        ...(rating
          ? { reviewRating: { '@type': 'Rating', ratingValue: rating, bestRating: 10, worstRating: 1 } }
          : {}),
      })),
  };
  return (
    <div className="page detail-page">
      {!modal && <Back />}
      {admin && (
        <div className="panel">
          <p>{m.assignment_reason}</p>
          <p className="muted">Herkunft: {originLabel(m.origins)}</p>
          {m.kind !== 'episode' && <BucketPreference id={id} preference={m.bucket_preference || 'auto'} />}
        </div>
      )}
      <div className="detail-top">
        <div className="detail-poster">
          <Poster item={{ ...m, poster: poster || null }} large />
          {navigation && ['show', 'season'].includes(m.kind) && (
            <SeasonSelector showId={navigation.show.id} currentId={id} seasons={navigation.seasons} />
          )}
          {admin && navigation && ['show', 'season'].includes(m.kind) && (
            <SeriesCatalog
              mediaId={navigation.show.id}
              checked={!!navigation.show.catalog_checked_at}
              configured={catalogConfigured}
            />
          )}
          {m.series_title && (
            <Link className="series-badge" replace={modal} href={collectionHref('series', m.series_id!)}>
              {m.series_title}
            </Link>
          )}
          {m.specials?.map((special) => (
            <Link
              key={special.id}
              className="series-badge special-badge"
              replace={modal}
              href={collectionHref('special', special.id)}
            >
              {special.title}
            </Link>
          ))}
        </div>
        <div className="detail-intro">
          <span className="eyebrow accent">
            {kindLabel(m.kind)}
            {seasonNumber !== null &&
              m.kind !== 'season' &&
              (m.kind === 'episode' && navigation?.season ? (
                <>
                  {' '}
                  ·{' '}
                  <Link className="season-link" href={`/title/${navigation.season.id}`}>
                    Staffel {seasonNumber}
                  </Link>
                </>
              ) : (
                ` · Staffel ${seasonNumber}`
              ))}
            {m.episode !== null ? ` · Episode ${m.episode}` : ''}
          </span>
          {m.parent_title && (
            <Link className="parent-link" href={`/title/${m.parent_id}`}>
              {m.parent_title} {m.parent_year && `(${m.parent_year})`} ↗
            </Link>
          )}
          <h1>
            {displayTitle}
            <span className="accent">.</span>
          </h1>
          {m.original_title && m.original_title !== m.title && (
            <p className="original-title">{m.original_title}</p>
          )}
          <div className="detail-facts">
            {m.year ? (
              <Link className="fact-button" replace={modal} href={collectionHref('year', m.year)}>
                {m.year}
              </Link>
            ) : (
              <span>Erscheinungsjahr offen</span>
            )}
            {m.runtime && <span>{m.runtime} Min.</span>}
            {m.certification && (
              <Link
                className="fact-button"
                replace={modal}
                href={collectionHref('certification', m.certification)}
              >
                {m.certification}
              </Link>
            )}
            {m.countries.map((country) => (
              <Link
                key={country}
                className="fact-button"
                replace={modal}
                href={collectionHref('country', country)}
              >
                {countryLabel(country)}
              </Link>
            ))}
            <ViewCounter mediaId={id} initial={viewCount} count={!admin} />
          </div>
          <div className="tags">
            {m.genres.map((g) => (
              <Link key={g} className="fact-button" replace={modal} href={collectionHref('genre', g)}>
                {g}
              </Link>
            ))}
          </div>
          {rating != null && (
            <div className="public-rating" aria-label={`Geza-Bewertung: ${rating} von 10 Sternen`}>
              <span className="eyebrow">GEZA-BEWERTUNG</span>
              <div>
                {Array.from({ length: 10 }, (_, i) => (
                  <Star
                    key={i}
                    size={18}
                    fill={i < rating ? 'currentColor' : 'none'}
                    className={i < rating ? 'accent' : 'muted'}
                  />
                ))}
                <Link
                  className="fact-button"
                  replace={modal}
                  href={collectionHref('rating', rating)}
                  aria-label={`Filme mit GEZA-Bewertung ${rating} von 10 anzeigen`}
                >
                  <Stars rating={rating} />
                </Link>
              </div>
            </div>
          )}
          <p className="synopsis">
            {m.summary || 'Für diesen Titel ist noch keine Zusammenfassung hinterlegt.'}
          </p>
          <div className="external-links" aria-label="Bewertungen anderer Anbieter">
            {['imdb', 'tmdb', 'tvdb'].map((provider) => {
              const value = providerRatings.find((r) => r.provider === provider);
              const url =
                value?.url ||
                (provider === 'imdb' && m.ids.imdb
                  ? `https://www.imdb.com/title/${m.ids.imdb}/ratings/`
                  : provider === 'tmdb' && m.ids.tmdb && ['movie', 'show'].includes(m.kind)
                    ? `https://www.themoviedb.org/${m.kind === 'movie' ? 'movie' : 'tv'}/${m.ids.tmdb}`
                    : provider === 'tvdb' && m.ids.tvdb && ['movie', 'show', 'episode'].includes(m.kind)
                      ? `https://thetvdb.com/dereferrer/${m.kind === 'movie' ? 'movie' : m.kind === 'episode' ? 'episode' : 'series'}/${m.ids.tvdb}`
                      : null);
              const label = `${provider === 'imdb' ? 'IMDb' : provider.toUpperCase()}: ${value ? Number(value.rating).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' / 10 ★' : 'Bewertung nicht verfügbar'}`;
              return url ? (
                <a key={provider} href={url} target="_blank" rel="noopener noreferrer">
                  {label} ↗
                </a>
              ) : (
                <span className="muted small" key={provider}>
                  {label}
                </span>
              );
            })}
          </div>
          <div className="detail-facts" aria-label="Anbieter-IDs">
            {['imdb', 'tmdb', 'tvdb'].map((provider) => (
              <span key={provider}>
                {provider === 'imdb' ? 'IMDb' : provider.toUpperCase()}-ID:{' '}
                {m.ids[provider] || 'Nicht hinterlegt'}
              </span>
            ))}
          </div>
          <div className="detail-credits">
            <div>
              <span className="eyebrow">REGIE</span>
              <div className="tags">
                {m.directors.map((director) => (
                  <Link
                    key={director}
                    className="fact-button"
                    replace={modal}
                    href={collectionHref('director', director)}
                  >
                    {director}
                  </Link>
                ))}
                {!m.directors.length && <p>Noch keine Angabe</p>}
              </div>
            </div>
            <div>
              <span className="eyebrow">BESETZUNG</span>
              <div className="tags">
                {m.actors.slice(0, 10).map((actor) => (
                  <Link
                    key={actor}
                    className="fact-button"
                    replace={modal}
                    href={collectionHref('actor', actor)}
                  >
                    {actor}
                  </Link>
                ))}
                {!m.actors.length && <p>Noch keine Angabe</p>}
              </div>
            </div>
          </div>
          <div className="external-links">
            {m.ids.imdb && (
              <a href={`https://www.imdb.com/title/${m.ids.imdb}/`} target="_blank" rel="noreferrer">
                IMDb ↗
              </a>
            )}
            {m.ids.tmdb && (m.kind === 'movie' || m.kind === 'show') && (
              <a
                href={`https://www.themoviedb.org/${m.kind === 'movie' ? 'movie' : 'tv'}/${m.kind === 'movie' || m.kind === 'show' ? m.ids.tmdb : ''}`}
                target="_blank"
                rel="noreferrer"
              >
                TMDB ↗
              </a>
            )}
          </div>
          {admin && (
            <MediaEditor
              item={JSON.parse(JSON.stringify(m))}
              seriesOptions={JSON.parse(JSON.stringify(seriesOptions))}
              specialOptions={JSON.parse(JSON.stringify(specialOptions))}
            />
          )}
        </div>
      </div>
      <div className={`detail-lower ${admin ? 'with-private' : ''}`}>
        <section>
          <div className="section-heading">
            <div>
              <span className="eyebrow">WAS BLEIBT</span>
              <h2>Reviews</h2>
            </div>
            {admin && <ReviewEditor mediaId={id} rating={rating ?? null} />}
          </div>
          {reviews.length ? (
            reviews.map((r) => (
              <div key={r.id}>
                <ReviewBody review={JSON.parse(JSON.stringify(r))} admin={admin} />
                {discussionSettings.enabled && r.is_public && (
                  <ReviewDiscussion
                    reviewId={String(r.id)}
                    comments={JSON.parse(JSON.stringify(discussions.get(String(r.id))?.comments || []))}
                    initialReactions={discussions.get(String(r.id))?.reactions || []}
                    commentsEnabled={discussionSettings.comments}
                    reactionsEnabled={discussionSettings.reactions}
                  />
                )}
                {admin && (
                  <ReviewEditor review={JSON.parse(JSON.stringify(r))} mediaId={id} rating={rating ?? null} />
                )}
              </div>
            ))
          ) : (
            <div className="empty">
              {admin
                ? 'Noch kein Review. Was denkst du über diesen Titel?'
                : 'Zu diesem Titel gibt es noch kein öffentliches Review.'}
            </div>
          )}
          <FriendInstances rows={friendInstances} />
          <FriendReviews
            mediaId={id}
            rows={JSON.parse(JSON.stringify(friends))}
            admin={admin}
            title={m.title}
            year={m.year}
          />
        </section>
        {admin && (
          <aside className="panel private-panel">
            <span className="eyebrow accent">NUR FÜR DICH</span>
            <h2>Dein Tagebuch</h2>
            <RatingEditor id={id} rating={rating ?? null} />
            {completion?.season_completed_at && (
              <p>
                Staffel vollständig gesehen:{' '}
                {new Date(completion.season_completed_at).toLocaleString('de-DE', {
                  timeZone: 'Europe/Berlin',
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}{' '}
                <span className="muted small">(aus Episodensichtungen abgeleitet)</span>
              </p>
            )}
            <h3>Anschauereignisse</h3>
            {watches.length ? (
              <ul className="watch-dates">
                {watches.map((w) => (
                  <li key={w.id}>
                    <WatchEditor mediaId={id} watch={JSON.parse(JSON.stringify(w))} />
                    {['show', 'season'].includes(m.kind) && w.watched_at && (
                      <ExpandWatch mediaId={id} watchId={w.id} />
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Keine Anschauereignisse für diesen Titel.</p>
            )}
            <WatchCreator mediaId={id} kind={m.kind} />
            {plexConfigured && <PlexWatchLoader mediaId={id} />}
            {['show', 'season'].includes(m.kind) && (
              <p className="muted small">
                Ändern oder Löschen eines gemeinsamen Anschauzeitpunkts gilt auch für die damit ergänzten
                Sichtungen. Einzeln bearbeitete Folgen bleiben davon ausgenommen.
              </p>
            )}
          </aside>
        )}
      </div>
      {children.length > 0 && (
        <section className="episodes">
          <div className="section-heading">
            <h2>{m.kind === 'season' ? 'Episoden' : 'Staffeln'}</h2>
            <span className="muted">{children.length} Einträge</span>
          </div>
          {children.map((c) => (
            <div key={c.id}>
              <MediaRow item={c} />
              {admin && c.kind === 'episode' && (
                <div className="episode-watch">
                  <span className="muted small">
                    {c.has_watch || c.plex_watched || c.seen_evidence
                      ? `Gesehen${c.watched_at ? ' · ' + new Date(c.watched_at).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' }) : ' · Datum unbekannt'}`
                      : 'Noch keine Sichtung erfasst'}
                  </span>
                  <WatchCreator mediaId={c.id} kind="episode" />
                </div>
              )}
            </div>
          ))}
        </section>
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replace(/</g, '\\u003c') }}
      />
    </div>
  );
}
