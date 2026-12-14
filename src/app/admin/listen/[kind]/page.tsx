import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { maintenanceLists, type ListKind } from '@/lib/list-maintenance';
import { Back } from '@/components/navigation';
import { ListMaintenance } from '@/components/list-maintenance';

export const metadata = { title: 'Wartung Listen', robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ kind: string }> }) {
  await requireAdmin();
  const { kind: rawKind } = await params;
  const kind: ListKind = rawKind === 'filmreihen' ? 'series' : rawKind === 'spezial' ? 'special' : notFound();
  const lists = await maintenanceLists(kind);
  return (
    <div className="page">
      <Back />
      <div className="page-heading">
        <span className="eyebrow accent">WARTUNG LISTEN</span>
        <h1>
          {kind === 'series' ? 'Filmreihen' : 'Spezial'}
          <span className="accent">.</span>
        </h1>
        <p className="muted">Listen durchsuchen, löschen oder in den anderen Listentyp ändern.</p>
      </div>
      <ListMaintenance kind={kind} initial={JSON.parse(JSON.stringify(lists))} />
    </div>
  );
}
