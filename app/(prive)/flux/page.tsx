import Link from 'next/link';
import { chargerDonnees } from '@/lib/valorisation';
import { euros } from '@/lib/format';
import { DEBUT_SUIVI } from '@/lib/lecture';
import { comptesDeFamille, libellePeriode, lireFiltre, nomFamille, paramsFiltre } from '@/lib/filtre';

export const dynamic = 'force-dynamic';

/**
 * Entrées et sorties : ce qui entre dans le patrimoine (revenus) et ce qui en sort (dépenses).
 * Les mouvements entre vos propres comptes (virements, paiements de carte, achats de titres, versements d'épargne…)
 * ne sont ni des entrées ni des sorties.
 */
const ENTREES = new Set(['salaire', 'revenu_autre', 'dividende', 'interets', 'abondement', 'participation', 'interessement', 'remboursement']);
const SORTIES = new Set(['depense', 'frais', 'impots']);

const MOIS = new Intl.DateTimeFormat('fr-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export default async function Flux({ searchParams }: { searchParams: Promise<{ mois?: string; du?: string; au?: string; f?: string }> }) {
  const sp = await searchParams;
  const { mois } = sp;
  const filtre = lireFiltre(sp);
  const d = await chargerDonnees();
  const externes = new Set(d.comptes.filter((c) => c.type === 'externe').map((c) => c.id));
  const famille = comptesDeFamille(d.comptes, filtre.famille);
  const debut = filtre.du && filtre.du > DEBUT_SUIVI ? filtre.du : DEBUT_SUIVI; // rien avant le début du suivi
  const tx = d.transactions.filter((t) => !externes.has(t.compteId) && t.date >= debut && (!filtre.au || t.date <= filtre.au)
    && (!famille || famille.includes(t.compteId)));
  const plageActive = !!(filtre.du || filtre.au) && !mois;

  const parMois = new Map<string, { entrees: number; sorties: number; salaire: number; placements: number }>();
  for (const t of tx) {
    const m = t.date.slice(0, 7);
    const e = parMois.get(m) ?? { entrees: 0, sorties: 0, salaire: 0, placements: 0 };
    const v = Number(t.montantEur);
    if (ENTREES.has(t.type)) e.entrees += v;
    if (t.type === 'salaire') e.salaire += v;
    if (SORTIES.has(t.type)) e.sorties += v;
    parMois.set(m, e);
  }
  const lignes = [...parMois.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  const choisi = mois && parMois.has(mois) ? mois : lignes[0]?.[0];
  const dansDetail = (date: string) => (plageActive ? true : date.slice(0, 7) === choisi);

  const detail = new Map<string, number>();
  const detailEntrees = new Map<string, number>();
  for (const t of tx) {
    if (!dansDetail(t.date)) continue;
    const v = Number(t.montantEur);
    if (SORTIES.has(t.type)) { const k = t.categorie || (t.type === 'depense' ? 'non classé' : t.type); detail.set(k, (detail.get(k) ?? 0) + v); }
    if (ENTREES.has(t.type)) { const k = t.type === 'salaire' ? 'salaire' : t.categorie || t.type; detailEntrees.set(k, (detailEntrees.get(k) ?? 0) + v); }
  }
  const cats = [...detail.entries()].sort((a, b) => a[1] - b[1]);
  const maxCat = Math.max(...cats.map(([, v]) => -v), 1);
  const tot = lignes.reduce((s, [, e]) => ({ entrees: s.entrees + e.entrees, sorties: s.sorties + e.sorties }), { entrees: 0, sorties: 0 });

  return (
    <>
      <h1>Entrées et sorties</h1>
      {(filtre.du || filtre.au || famille) && (
        <div className="message">
          Filtre : {libellePeriode(filtre)}{famille ? ` · ${nomFamille(filtre.famille)}` : ''} <Link href="/flux">✕ retirer</Link>
        </div>
      )}
      <p className="discret">
        Entrées : salaires, autres revenus, dividendes, intérêts, abondements. Sorties : dépenses, frais, impôts.
        Les mouvements entre vos comptes (virements, paiements de la carte, retraits déposés ailleurs, achats de titres) ne comptent pas.
      </p>
      <div className="grille-2">
        <section className="carte">
          <h2>Par mois</h2>
          <div className="tableau-conteneur">
            <table>
              <thead><tr><th>Mois</th><th className="n">Entrées</th><th className="n">dont salaire</th><th className="n">Sorties</th><th className="n">Épargne du mois</th><th className="n">Taux d&apos;épargne</th></tr></thead>
              <tbody>
                {lignes.map(([m, e]) => {
                  const ep = e.entrees + e.sorties;
                  return (
                    <tr key={m} style={!plageActive && m === choisi ? { background: 'var(--info-fond)' } : undefined}>
                      <td><Link href={`/flux?${paramsFiltre(filtre, { mois: m })}`}>{MOIS.format(new Date(`${m}-01T00:00:00Z`))}</Link></td>
                      <td className="n positif">{euros(e.entrees, 0)}</td>
                      <td className="n">{e.salaire ? euros(e.salaire, 0) : ''}</td>
                      <td className="n">{euros(e.sorties, 0)}</td>
                      <td className={`n ${ep >= 0 ? 'positif' : 'negatif'}`}>{euros(ep, 0)}</td>
                      <td className="n">{e.entrees > 0 ? `${Math.round((ep / e.entrees) * 100)} %` : '—'}</td>
                    </tr>
                  );
                })}
                <tr className="total"><td>Total</td><td className="n">{euros(tot.entrees, 0)}</td><td /><td className="n">{euros(tot.sorties, 0)}</td><td className="n">{euros(tot.entrees + tot.sorties, 0)}</td><td /></tr>
              </tbody>
            </table>
          </div>
        </section>
        <section className="carte">
          <h2>{plageActive ? `Période ${libellePeriode(filtre)}` : choisi ? MOIS.format(new Date(`${choisi}-01T00:00:00Z`)) : ''}</h2>
          <h3>Sorties par catégorie</h3>
          <div className="barres">
            {cats.map(([c, v]) => (
              <div className="barre" key={c}>
                <div className="etiquette"><Link href={plageActive ? `/transactions?${paramsFiltre(filtre, { categorie: c })}` : `/transactions?${paramsFiltre(filtre, { mois: choisi ?? '', categorie: c })}`}>{c}</Link><span>{euros(-v, 0)}</span></div>
                <div className="piste"><div className="plein" style={{ width: `${(-v / maxCat) * 100}%`, background: 'var(--serie-2)' }} /></div>
              </div>
            ))}
          </div>
          <h3 style={{ marginTop: '1.2rem' }}>Entrées</h3>
          {[...detailEntrees.entries()].map(([c, v]) => <p key={c} style={{ display: 'flex', justifyContent: 'space-between' }}><span>{c}</span><span>{euros(v, 0)}</span></p>)}
        </section>
      </div>
    </>
  );
}
