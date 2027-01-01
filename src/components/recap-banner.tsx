import Link from 'next/link';
import { ArrowUpRight, Film } from 'lucide-react';
import { calendar, getRecap } from '@/lib/recap';

export async function RecapBanner({ personal = false }: { personal?: boolean }) {
  const { banner } = calendar();
  if (!banner || !(await getRecap(String(banner)))) return null;
  return (
    <Link className="recap-banner" href={`/recap/${banner}`}>
      <Film />
      <strong>
        {personal ? 'Dein' : 'Der'} Jahresrückblick {banner} ist da!
      </strong>
      <span>Jetzt ansehen</span>
      <ArrowUpRight />
    </Link>
  );
}
