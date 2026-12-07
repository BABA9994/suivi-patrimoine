import Link from 'next/link';
import { notFound } from 'next/navigation';
import Courbe from '@/components/Courbe';
import TableauPositions from '@/components/TableauPositions';
import TableauTransactions from '@/components/TableauTransactions';
import { bilan, chargerDonnees, enTransfert, positions } from '@/lib/valorisation';
import { DEBUT_SUIVI, PERIODES, periode, serieValorisations } from '@/lib/lecture';
import { euros, eurosSigne, pct } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function Compte({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ p?: string }> }) {
  const { id } = await params;
  const { p } = await searchParams;
  const per = periode(p);
  const d = await chargerDonnees();
  const b = bilan(d).find((x) => x.compte.id === id);
  if (!b) notFound();
  const pos = positions(d, Date.now(), id);
  const serie = await serieValorisations(new Date(Date.now() - per.jours * 86400_000), [id], undefined, (t) => enTransfert(d, t, DEBUT_SUIVI, new Set([id])));
  const aTitres = pos.length > 0;
  const series = [{ nom: 'Valeur', couleur: 'var(--serie-1)', points: [...serie.map((x) => [x.t, x.valeur] as [number, number]), [Date.now(), b.totalEur] as [number, number]] }];
  if (aTitres) series.push({ nom: 'Montant investi', couleur: 'var(--serie-2)', points: [...serie.map((x) => [x.t, x.investi] as [number, number]), [Date.now(), b.investiEur] as [number, number]] });
  const tx = d.transactions.filter((t) => t.compteId === id && t.date >= DEBUT_SUIVI).slice(-100).reverse();

  return (
    <>
      <p className="discret"><Link href="/comptes">← Comptes</Link></p>
      <h1>{b.compte.nom}</h1>
      <div className="heros">
        <div><div className="discret">Valeur</div><div className="montant">{euros(b.totalEur, 0)}</div></div>
        {b.compte.devise !== 'EUR' && <div className="variation"><span className="discret">Solde</span><b>{b.especes.toLocaleString('fr-CA', { style: 'currency', currency: b.compte.devise })}</b></div>}
        {aTitres && (
          <div className="variation"><span className="discret">Plus-value latente</span>
            <b className={b.titresEur - b.investiEur >= 0 ? 'positif' : 'negatif'}>{eurosSigne(b.titresEur - b.investiEur, 0)}</b>
            <small className="discret">{pct(b.investiEur ? b.titresEur / b.investiEur - 1 : null)}</small>
          </div>
        )}
      </div>
      {b.compte.notes && <p className="discret">{b.compte.notes}</p>}
      <section className="carte">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.5rem', gap: '1rem', flexWrap: 'wrap' }}>
          <h2 style={{ margin: 0 }}>Évolution</h2>
          <div className="periodes">{PERIODES.map((x) => <Link key={x.id} href={`/comptes/${id}?p=${x.id}`} className={x.id === per.id ? 'actif' : undefined}>{x.libelle}</Link>)}</div>
        </div>
        <Courbe series={series} />
      </section>
      {aTitres && <section className="carte bloc"><h2>Positions</h2><TableauPositions positions={pos} /></section>}
      <section className="carte bloc">
        <h2>Dernières opérations</h2>
        <TableauTransactions lignes={tx} comptes={d.comptes} sansCompte />
        <p><Link href={`/transactions?compte=${id}`}>Toutes les opérations du compte →</Link></p>
      </section>
    </>
  );
}
