import { notFound } from 'next/navigation';
import { getSpecialCollection } from '@/lib/catalog';
import { isAdmin } from '@/lib/auth';
import { Back } from '@/components/navigation';
import { FilmSeriesList } from '@/components/film-series-list';

export const metadata = { robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await getSpecialCollection(id);
  if (!result) notFound();
  const admin = await isAdmin();
  return (
    <div className="page">
      <Back />
      <div className="page-heading">
        <span className="eyebrow accent">FÜR NERDS</span>
        <h1>
          {result.special.title}
          <span className="accent">.</span>
        </h1>
      </div>
      <FilmSeriesList
        seriesId={result.special.id}
        items={JSON.parse(JSON.stringify(result.items))}
        admin={admin}
        kind="special"
        emptyText="Diese Spezialliste enthält noch keine Filme."
      />
    </div>
  );
}
