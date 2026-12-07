import TableauPositions from '@/components/TableauPositions';
import { chargerDonnees, positions } from '@/lib/valorisation';
import { euros, eurosSigne, pct } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function Placements() {
  const d = await chargerDonnees();
  const pos = positions(d);
  const noms = new Map(d.comptes.map((c) => [c.id, c.nom]));
  const parCompte = d.comptes.filter((c) => pos.some((p) => p.compteId === c.id)).sort((a, b) => a.ordre - b.ordre);
  const total = pos.reduce((s, p) => s + (p.valeurEur ?? 0), 0);
  const investi = pos.reduce((s, p) => s + p.investiEur, 0);
  return (
    <>
      <h1>Placements</h1>
      <div className="heros">
        <div><div className="discret">Valeur des placements</div><div className="montant">{euros(total, 0)}</div></div>
        <div className="variation"><span className="discret">Investi</span><b>{euros(investi, 0)}</b></div>
        <div className="variation"><span className="discret">Plus-value latente</span><b className={total - investi >= 0 ? 'positif' : 'negatif'}>{eurosSigne(total - investi, 0)}</b><small className="discret">{pct(investi ? total / investi - 1 : null)}</small></div>
      </div>
      <p className="discret">
        Prix de revient (PRU) frais compris. Les titres venus d&apos;un transfert gardent leur prix d&apos;entrée sur le compte.
        « Estimé » : fonds sans cours public, estimé d&apos;après un titre proche et recalé sur les valeurs de part connues.
      </p>
      {parCompte.map((c) => (
        <section className="carte bloc" key={c.id}>
          <h2>{c.nom}</h2>
          <TableauPositions positions={pos.filter((p) => p.compteId === c.id)} noms={noms} />
        </section>
      ))}
    </>
  );
}
