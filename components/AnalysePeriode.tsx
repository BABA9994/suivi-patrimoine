/**
 * Analyse d'une période sélectionnée sur la courbe : d'où vient la variation ?
 *   variation = argent entré ou sorti (transactions)  +  effet des marchés et du change.
 * Les mouvements internes au périmètre (virement entre deux comptes choisis, achat de titres avec les espèces du compte)
 * ne changent pas la valeur totale : ils sont écartés.
 */
import Link from 'next/link';
import TableauTransactions from './TableauTransactions';
import { bilan, enTransfert, positions, type Donnees } from '@/lib/valorisation';
import { DEBUT_SUIVI } from '@/lib/lecture';
import { euros, eurosSigne } from '@/lib/format';
import { libellePeriode, paramsFiltre, type Filtre } from '@/lib/filtre';

// Achats/ventes de titres : échange espèces ↔ titres. Apports initiaux : déjà comptés comme « en cours de transfert ».
const NEUTRES = new Set(['achat_titres', 'vente_titres', 'apport_initial']);

export default function AnalysePeriode({ d, comptes, filtre, effacer, compte = null }: { d: Donnees; comptes: string[]; filtre: Filtre; effacer: string; compte?: string | null }) {
  const du = filtre.du!, au = filtre.au!;
  const tDebut = Date.parse(`${du}T00:00:00Z`) - 1000; // fin de la veille
  const tFin = Math.min(Date.now(), Date.parse(`${au}T23:59:59Z`));
  const dans = new Set(comptes);
  const somme = (t: number) => bilan(d, t).filter((x) => dans.has(x.compte.id)).reduce((s, x) => s + x.totalEur, 0) + enTransfert(d, t, DEBUT_SUIVI, dans);
  const debut = somme(tDebut), fin = somme(tFin);
  const variation = fin - debut;

  const tx = d.transactions.filter((t) => dans.has(t.compteId) && t.date >= du && t.date <= au
    && !NEUTRES.has(t.type) && !(t.contrepartieCompteId && dans.has(t.contrepartieCompteId)));
  const flux = tx.reduce((s, t) => s + Number(t.montantEur), 0);
  const entrees = tx.filter((t) => Number(t.montantEur) > 0).reduce((s, t) => s + Number(t.montantEur), 0);
  const marche = variation - flux;
  const grosses = [...tx].sort((a, b) => Math.abs(Number(b.montantEur)) - Math.abs(Number(a.montantEur))).slice(0, 10)
    .sort((a, b) => b.date.localeCompare(a.date));

  // Effet des marchés par titre : variation de valeur moins l'argent investi ou retiré sur ce titre
  const pDebut = new Map(positions(d, tDebut).filter((p) => dans.has(p.compteId)).map((p) => [`${p.compteId}|${p.isin}`, p]));
  const pFin = new Map(positions(d, tFin).filter((p) => dans.has(p.compteId)).map((p) => [`${p.compteId}|${p.isin}`, p]));
  const titres = [...new Set([...pDebut.keys(), ...pFin.keys()])].map((k) => {
    const a = pDebut.get(k), b = pFin.get(k);
    const effet = ((b?.valeurEur ?? 0) - (a?.valeurEur ?? 0)) - ((b?.investiEur ?? 0) - (a?.investiEur ?? 0));
    return { nom: (b ?? a)!.nom, effet };
  }).filter((x) => Math.abs(x.effet) >= 1).sort((a, b) => Math.abs(b.effet) - Math.abs(a.effet)).slice(0, 8);

  const q = paramsFiltre(filtre, compte ? { compte } : {});
  return (
    <section className="carte bloc">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'baseline' }}>
        <h2 style={{ margin: 0 }}>Analyse de la période {libellePeriode(filtre)}</h2>
        <span style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
          <Link className="bouton" href={`/transactions?${q}`}>Voir les transactions</Link>
          <Link className="bouton secondaire" href={`/flux?${q}`}>Entrées et sorties</Link>
          <Link className="bouton secondaire" href={effacer}>Effacer la sélection</Link>
        </span>
      </div>
      <div className="grille" style={{ marginTop: '.8rem' }}>
        <div><div className="discret">Valeur au début → à la fin</div><b>{euros(debut, 0)} → {euros(fin, 0)}</b></div>
        <div><div className="discret">Variation</div><b className={variation >= 0 ? 'positif' : 'negatif'}>{eurosSigne(variation, 0)}</b></div>
        <div><div className="discret">dont argent entré / sorti</div><b>{eurosSigne(flux, 0)}</b> <small className="discret">({euros(entrees, 0)} entrés, {euros(entrees - flux, 0)} sortis)</small></div>
        <div><div className="discret">dont effet des marchés et du change</div><b className={marche >= 0 ? 'positif' : 'negatif'}>{eurosSigne(marche, 0)}</b></div>
      </div>
      <div className="grille-2" style={{ marginTop: '1rem' }}>
        <div>
          <h3>Plus gros mouvements d&apos;argent ({tx.length} au total)</h3>
          <TableauTransactions lignes={grosses} comptes={d.comptes} />
        </div>
        <div>
          <h3>Effet des marchés par titre</h3>
          {titres.length ? (
            <table><tbody>{titres.map((x) => (
              <tr key={x.nom}><td>{x.nom}</td><td className={`n ${x.effet >= 0 ? 'positif' : 'negatif'}`}>{eurosSigne(x.effet, 0)}</td></tr>
            ))}</tbody></table>
          ) : <p className="discret">Aucun titre dans ce périmètre.</p>}
        </div>
      </div>
    </section>
  );
}
