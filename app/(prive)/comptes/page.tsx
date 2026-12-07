import Link from 'next/link';
import { bilan, chargerDonnees, debutCompte } from '@/lib/valorisation';
import { euros, dateCourte } from '@/lib/format';

export const dynamic = 'force-dynamic';

const TYPES: Record<string, string> = {
  courant: 'Compte courant', livret: 'Livret', pea: 'PEA', pea_pme: 'PEA-PME', cto: 'Compte-titres', assurance_vie: 'Assurance vie',
  pee: 'Épargne salariale (PEE)', percol: 'Épargne retraite (PERCOL)', carte_credit: 'Carte de crédit',
};

export default async function Comptes() {
  const d = await chargerDonnees();
  const b = bilan(d).sort((x, y) => x.compte.ordre - y.compte.ordre);
  return (
    <>
      <h1>Comptes</h1>
      <section className="carte">
        <div className="tableau-conteneur">
          <table>
            <thead><tr><th>Compte</th><th>Type</th><th>Établissement</th><th>Depuis</th><th className="n">Solde espèces</th><th className="n">Titres</th><th className="n">Total (€)</th><th className="n">Investi (€)</th></tr></thead>
            <tbody>
              {b.map((x) => (
                <tr key={x.compte.id} className={x.compte.dateCloture ? 'estime' : undefined}>
                  <td><Link href={`/comptes/${x.compte.id}`}>{x.compte.nom}</Link>{x.compte.dateCloture && <> <span className="badge neutre">clôturé le {dateCourte(x.compte.dateCloture)}</span></>}</td>
                  <td>{TYPES[x.compte.type] ?? x.compte.type}</td>
                  <td>{x.compte.institution}</td>
                  <td>{dateCourte(debutCompte(d, x.compte.id))}</td>
                  <td className="n">{x.especes.toLocaleString('fr-CA', { style: 'currency', currency: x.compte.devise })}</td>
                  <td className="n">{x.titresEur ? euros(x.titresEur) : ''}</td>
                  <td className="n">{euros(x.totalEur)}</td>
                  <td className="n">{x.investiEur ? euros(x.investiEur) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
