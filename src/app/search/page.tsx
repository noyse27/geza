import { searchCatalog, searchEverywhere } from '@/lib/catalog';
import { isAdmin } from '@/lib/auth';
import { CatalogBrowser } from '@/components/catalog';
import { Search } from '@/components/search';
import { MediaRow } from '@/components/media';
export const metadata = { title: 'Suche', robots: { index: false, follow: true } };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const p = new URLSearchParams(await searchParams);
  const admin = await isAdmin();
  const heading = (
    <div className="page-heading">
      <span className="eyebrow accent">FINDE DEINE GESCHICHTE</span>
      <h1>
        Suche<span className="accent">.</span>
      </h1>
    </div>
  );
  if (admin && p.get('scope') === 'all') {
    const q = (p.get('q') || '').trim();
    const { groups } = await searchEverywhere(q, 30);
    return (
      <div className="page">
        {heading}
        <Search key={q} initial={q} compact universal />
        <div className="results-heading">
          <div>
            <h2>{q ? `Ergebnisse für „${q}“` : 'Suche'}</h2>
            <span className="muted small">History, Data, Bucketliste und Rumpelkammer</span>
          </div>
        </div>
        {groups.map((g) => (
          <section key={g.scope} aria-label={g.label}>
            <div className="section-heading">
              <h3>
                {g.label} <span className="muted small">({g.items.length})</span>
              </h3>
            </div>
            <div className="media-list">
              {g.items.map((m) => (
                <MediaRow item={m} key={m.id} watched={g.scope === 'history'} />
              ))}
            </div>
          </section>
        ))}
        {!groups.length && (
          <div className="empty">
            <h3>Kein passender Titel.</h3>
            <p>Versuche einen kürzeren Suchbegriff.</p>
          </div>
        )}
      </div>
    );
  }
  const result = await searchCatalog(p, admin);
  return (
    <div className="page">
      {heading}
      <CatalogBrowser result={JSON.parse(JSON.stringify(result))} />
    </div>
  );
}
