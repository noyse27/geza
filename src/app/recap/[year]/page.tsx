import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { description, getRecap } from '@/lib/recap';
import { RecapActions } from '@/components/recap-actions';

type Props = { params: Promise<{ year: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = await getRecap((await params).year);
  if (!r) notFound();
  const title = 'Mein Filmjahr ' + r.year,
    url = '/recap/' + r.year,
    alt = description(r);
  const images = [{ url: url + '/image', width: 1080, height: 1350, alt, type: 'image/png' }];
  return {
    title,
    description: alt,
    openGraph: { title, url, description: alt, images },
    twitter: { card: 'summary_large_image', title, description: alt, images },
  };
}
export default async function Page({ params }: Props) {
  const r = await getRecap((await params).year);
  if (!r) notFound();
  return (
    <div className="page recap-page">
      <img
        className="recap-image"
        width={1080}
        height={1350}
        src={`/recap/${r.year}/image`}
        alt={description(r)}
      />
      <div>
        <Link className="eyebrow accent" href="/stats">
          ← Alle Jahresrückblicke
        </Link>
        <h1>
          Mein Filmjahr {r.year}
          <span className="accent">.</span>
        </h1>
        <p className="muted">
          Die geschätzte Zeit zählt jede Sichtung mit bekannter Laufzeit. Filme und Serien zählen je Titel
          einmal, Episoden bei jeder Wiedergabe.
        </p>
        <RecapActions year={r.year} base={process.env.PUBLIC_URL} />
      </div>
    </div>
  );
}
