import Link from 'next/link';
import { desc, eq, inArray, and } from 'drizzle-orm';
import Courbe from '@/components/Courbe';
import AnalysePeriode from '@/components/AnalysePeriode';
import { lireFiltre } from '@/lib/filtre';
import { getDb, schema } from '@/lib/db';
import { bilan, chargerDonnees, debutCompte, enTransfert, positions, FAMILLES, slugFamille } from '@/lib/valorisation';
import SelectCompte from './SelectCompte';
import { DEBUT_SUIVI, T_DEBUT_SUIVI, PERIODES, periode, serieValorisations, valeurAvant, compteurs } from '@/lib/lecture';
import { euros, eurosSigne, pct, dateHeure, dateCourte } from '@/lib/format';
import { reglage } from '@/lib/collecte';

export const dynamic = 'force-dynamic';

function Variation({ libelle, de, a }: { libelle: string; de: number | null; a: number }) {
  if (de == null) return null;
  const v = a - de;
  return (
    <div className="variation">
      <span className="discret">{libelle}</span>
      <b className={v >= 0 ? 'positif' : 'negatif'}>{eurosSigne(v, 0)}</b>
      <small className="discret">{pct(de ? v / Math.abs(de) : null)}</small>
    </div>
  );
}

export default async function Accueil({ searchParams }: { searchParams: Promise<{ p?: string; f?: string; c?: string; du?: string; au?: string }> }) {
  const sp = await searchParams;
  const { p, f: fam, c: compteId } = sp;
  const filtre = lireFiltre(sp);
  const per = periode(p);
  const db = await getDb();
  const d = await chargerDonnees();
  const b = bilan(d).filter((x) => x.compte.dansPatrimoine && !x.compte.dateCloture);
  const total = b.reduce((s, x) => s + x.totalEur, 0);
  const placements = positions(d).filter((x) => x.valeurEur != null);
  const valeurPlacements = placements.reduce((s, x) => s + (x.valeurEur ?? 0), 0);
  const investiPlacements = placements.reduce((s, x) => s + x.investiEur, 0);

  // Familles de comptes (Comptes courants, Bourse…) et sélection pour la courbe
  const famille = (c: { type: string }) => FAMILLES[c.type] ?? 'Autres';
  const nomsFamilles = [...new Set(d.comptes.filter((c) => c.dansPatrimoine && c.type !== 'externe').sort((a, c) => a.ordre - c.ordre).map(famille))];
  // Un compte précis (?c=) prime sur la famille (?f=)
  const compte = d.comptes.find((c) => c.id === compteId && c.dansPatrimoine && c.type !== 'externe') ?? null;
  const choisie = compte ? null : nomsFamilles.find((x) => slugFamille(x) === fam) ?? null;
  const comptesChoisis = compte ? [compte.id] : choisie ? d.comptes.filter((c) => c.dansPatrimoine && famille(c) === choisie).map((c) => c.id) : undefined;
  const bTous = bilan(d).filter((x) => x.compte.dansPatrimoine && x.compte.type !== 'externe');
  const bChoisi = compte ? bTous.filter((x) => x.compte.id === compte.id) : choisie ? b.filter((x) => famille(x.compte) === choisie) : b;
  const nomChoisi = compte?.nom ?? choisie;
  const totalChoisi = bChoisi.reduce((s, x) => s + x.totalEur, 0);
  const investiChoisi = bChoisi.reduce((s, x) => s + x.investiEur, 0);

  const maintenant = Date.now();
  // Avoirs déjà détenus au début du suivi mais arrivés plus tard (ancienne banque) : comptés dès le début
  const scope = comptesChoisis ? new Set(comptesChoisis) : undefined;
  const serie = await serieValorisations(new Date(maintenant - per.jours * 86400_000), comptesChoisis, undefined, (t) => enTransfert(d, t, DEBUT_SUIVI, scope));
  const serieLongue = await serieValorisations(new Date(maintenant - 400 * 86400_000), undefined, undefined, (t) => enTransfert(d, t, DEBUT_SUIVI));
  const seriesCourbe = [{ nom: nomChoisi ?? 'Patrimoine net', couleur: 'var(--serie-1)', points: [...serie.map((x) => [x.t, x.valeur] as [number, number]), [maintenant, totalChoisi] as [number, number]] }];
  const salariale = nomChoisi != null && bChoisi.length > 0 && bChoisi.every((x) => x.apportTotal != null);
  if (nomChoisi && investiChoisi > 0) {
    seriesCourbe.push({ nom: 'Montant investi en titres', couleur: 'var(--serie-2)', points: [...serie.map((x) => [x.t, x.investi] as [number, number]), [maintenant, investiChoisi] as [number, number]] });
  }
  if (salariale) {
    // Épargne salariale : distinguer votre argent de celui de l'employeur (abondement, participation, intéressement)
    const perso = bChoisi.reduce((s, x) => s + (x.apportPerso ?? 0), 0);
    const tot = bChoisi.reduce((s, x) => s + (x.apportTotal ?? 0), 0);
    seriesCourbe.push(
      { nom: 'Versé avec abondement et primes', couleur: 'var(--serie-3)', points: [...serie.filter((x) => x.apports != null).map((x) => [x.t, x.apports!] as [number, number]), [maintenant, tot] as [number, number]] },
      { nom: 'Mes versements (salaire)', couleur: 'var(--serie-4)', points: [...serie.filter((x) => x.perso != null).map((x) => [x.t, x.perso!] as [number, number]), [maintenant, perso] as [number, number]] },
    );
  }
  const debutPeriode = serie[0]?.valeur ?? null;
  /** Lien de l'accueil en gardant période, famille et sélection de dates (f: null = toutes ; sel: false = sans sélection). */
  const lien = (o: { p?: string; f?: string | null; c?: string | null; sel?: boolean }) => {
    const q = new URLSearchParams({ p: o.p ?? per.id });
    const cc = o.c !== undefined ? o.c : o.f !== undefined ? null : compte?.id ?? null;
    const ff = cc ? null : o.f === undefined ? (choisie ? slugFamille(choisie) : null) : o.f;
    if (ff) q.set('f', ff);
    if (cc) q.set('c', cc);
    if (o.sel !== false && filtre.du && filtre.au) { q.set('du', filtre.du); q.set('au', filtre.au); }
    return `/?${q}`;
  };
  const plage: [number, number] | null = filtre.du && filtre.au ? [Date.parse(`${filtre.du}T00:00:00Z`), Date.parse(`${filtre.au}T23:59:59Z`)] : null;
  // Repères sur la courbe : ouverture des comptes du périmètre (regroupés s'ils sont proches), arrivée des avoirs de l'ancienne banque
  const reperesBruts = d.comptes.filter((c) => c.dansPatrimoine && c.type !== 'externe' && (!comptesChoisis || comptesChoisis.includes(c.id)))
    .map((c) => ({ t: Date.parse(`${c.dateOuverture ?? debutCompte(d, c.id) ?? '2999-01-01'}T12:00:00Z`), libelle: `Ouverture : ${c.nom}` }))
    .filter((r) => r.t < maintenant);
  if (enTransfert(d, T_DEBUT_SUIVI - 1, DEBUT_SUIVI, scope) > 0) reperesBruts.push({ t: T_DEBUT_SUIVI, libelle: "Avoirs de l'ancienne banque comptés à partir d'ici" });
  const reperes: { t: number; libelle: string }[] = [];
  for (const r of reperesBruts.sort((a, c) => a.t - c.t)) {
    const der = reperes.at(-1);
    if (der && r.t - der.t < 25 * 86400_000) der.libelle += `
${r.libelle}`; else reperes.push({ ...r });
  }
  const perimetre = comptesChoisis ?? d.comptes.filter((c) => c.dansPatrimoine && c.type !== 'externe').map((c) => c.id);
  const decomposition = salariale ? (() => {
    const tx = d.transactions.filter((t) => comptesChoisis!.includes(t.compteId));
    const s = (types: string[]) => tx.filter((t) => types.includes(t.type)).reduce((a, t) => a + Number(t.montantEur), 0);
    return { versements: s(['versement_epargne']), abondement: s(['abondement']), primes: s(['participation', 'interessement']), dividendes: s(['dividende']), rachats: s(['rachat_epargne']) };
  })() : null;

  // Répartition par famille, avec le détail des comptes pour l'infobulle
  const familles = new Map<string, { total: number; comptes: typeof b }>();
  for (const x of b) {
    const f = famille(x.compte);
    const e = familles.get(f) ?? { total: 0, comptes: [] };
    e.total += x.totalEur;
    if (Math.abs(x.totalEur) > 0.5) e.comptes.push(x);
    familles.set(f, e);
  }
  const rep = [...familles.entries()].filter(([, v]) => v.total > 0.5).sort((a, c) => c[1].total - a[1].total);
  const maxRep = Math.max(...rep.map(([, v]) => v.total), 1);
  const dettes = b.filter((x) => x.totalEur < 0).reduce((s, x) => s + x.totalEur, 0);
  const posActuelles = positions(d);

  const n = await compteurs();
  const actions = await db.select().from(schema.actions)
    .where(and(eq(schema.actions.nature, 'a_faire'), inArray(schema.actions.statut, ['nouveau', 'vu'])))
    .orderBy(desc(schema.actions.dateEvenement)).limit(3);
  const revenus = await db.select().from(schema.revenusReguliers).where(eq(schema.revenusReguliers.actif, true));
  const derniereCollecte = await db.select({ i: schema.cours.instant }).from(schema.cours).orderBy(desc(schema.cours.instant)).limit(1);
  const bilanNuit = await reglage<Record<string, string>>('taches_nuit_bilan');

  const prochainRevenu = revenus.map((r) => {
    const a = new Date();
    let x = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), r.jourDuMois));
    if (x < new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate()))) x = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + 1, r.jourDuMois));
    return { ...r, date: x.toISOString().slice(0, 10) };
  }).sort((x, y) => x.date.localeCompare(y.date))[0];

  return (
    <>
      <div className="heros">
        <div>
          <div className="discret">Patrimoine net</div>
          <div className="montant">{euros(total, 0)}</div>
        </div>
        <div className="variations">
          <Variation libelle="Depuis hier" de={valeurAvant(serieLongue, maintenant - 86400_000)} a={total} />
          <Variation libelle="30 jours" de={valeurAvant(serieLongue, maintenant - 30 * 86400_000)} a={total} />
          <Variation libelle="1 an" de={valeurAvant(serieLongue, maintenant - 365 * 86400_000)} a={total} />
        </div>
      </div>

      <div className="grille-2">
        <section className="carte">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.5rem', gap: '1rem', flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0 }}>Évolution {nomChoisi ? `— ${nomChoisi}` : 'du patrimoine'}</h2>
            <div className="periodes">
              {PERIODES.map((x) => <Link key={x.id} href={lien({ p: x.id })} className={x.id === per.id ? 'actif' : undefined}>{x.libelle}</Link>)}
            </div>
          </div>
          <div className="periodes selecteur" role="group" aria-label="Type de compte">
            <Link href={lien({ f: null })} className={!choisie && !compte ? 'actif' : undefined}>Tout</Link>
            {nomsFamilles.map((x) => <Link key={x} href={lien({ f: slugFamille(x) })} className={x === choisie ? 'actif' : undefined}>{x}</Link>)}
            <SelectCompte valeur={compte?.id ?? ''} options={bTous.sort((a, c) => a.compte.ordre - c.compte.ordre).map((x) => ({ id: x.compte.id, nom: x.compte.nom, href: lien({ c: x.compte.id }) }))} tous={lien({ c: null, f: null })} />
          </div>
          <p className="discret" style={{ margin: '.5rem 0 .6rem', fontSize: '.85rem' }}>
            <b style={{ color: 'var(--texte)' }}>{euros(totalChoisi, 0)}</b>
            {debutPeriode != null && <> · <span className={totalChoisi - debutPeriode >= 0 ? 'positif' : 'negatif'}>{eurosSigne(totalChoisi - debutPeriode, 0)}</span> sur la période</>}
            {choisie && <> · {bChoisi.filter((x) => Math.abs(x.totalEur) > 0.5).map((x) => x.compte.nom).join(', ')}</>}
            {compte && <> · ouvert le {dateCourte(compte.dateOuverture ?? debutCompte(d, compte.id))}{compte.dateCloture ? `, clôturé le ${dateCourte(compte.dateCloture)}` : ''} · <Link href={`/comptes/${compte.id}`}>fiche du compte</Link></>}
          </p>
          <Courbe series={seriesCourbe} selectionnable plage={plage} reperes={reperes}
            reference={salariale ? 'Mes versements (salaire)' : nomChoisi && investiChoisi > 0 ? 'Montant investi en titres' : undefined} />
          {decomposition && (
            <p className="discret" style={{ fontSize: '.8rem', marginTop: '.6rem' }}>
              Depuis l&apos;ouverture : {euros(decomposition.versements, 0)} versés depuis votre salaire,
              {' '}{euros(decomposition.abondement, 0)} d&apos;abondement de l&apos;employeur (net de CSG-CRDS),
              {' '}{euros(decomposition.primes, 0)} de participation et d&apos;intéressement,
              {' '}{euros(decomposition.dividendes, 0)} de dividendes réinvestis
              {decomposition.rachats ? `, ${euros(-decomposition.rachats, 0)} retirés (rachat)` : ''}.
              Un rachat retire la même part de vos versements et de ceux de l&apos;employeur.
            </p>
          )}
        </section>

        <section className="carte">
          <h2>Répartition</h2>
          <div className="barres">
            {rep.map(([f, v]) => (
              <Link href={lien({ f: slugFamille(f) })} className={`barre${f === choisie ? ' choisie' : ''}`} key={f} aria-describedby={`detail-${slugFamille(f)}`}>
                <div className="etiquette"><span>{f} <small className="discret">ⓘ</small></span><span>{euros(v.total, 0)} <small className="discret">{pct(v.total / total, 0).replace('+', '')}</small></span></div>
                <div className="piste"><div className="plein" style={{ width: `${(v.total / maxRep) * 100}%`, background: 'var(--serie-1)' }} /></div>
                <div className="detail" role="tooltip" id={`detail-${slugFamille(f)}`}>
                  <b>{f}</b>
                  <table>
                    <tbody>
                      {[...v.comptes].sort((a, c) => c.totalEur - a.totalEur).map((x) => {
                        const pos = posActuelles.filter((p) => p.compteId === x.compte.id);
                        return (
                          <tr key={x.compte.id}>
                            <td>
                              {x.compte.nom}<br />
                              <small className="discret">
                                {x.compte.institution}
                                {x.compte.devise !== 'EUR' && ` · ${x.especes.toLocaleString('fr-CA', { style: 'currency', currency: x.compte.devise, maximumFractionDigits: 0 })}`}
                                {pos.length > 0 && ` · ${pos.length} ligne${pos.length > 1 ? 's' : ''}${pos.length <= 3 ? ` : ${pos.map((p) => p.nom).join(', ')}` : ''}`}
                                {pos.some((p) => p.sourcePrix === 'estimation') && ' (valeur estimée)'}
                              </small>
                            </td>
                            <td className="n">{euros(x.totalEur, 0)}<br /><small className="discret">{pct(x.totalEur / v.total, 0).replace('+', '')}</small></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <small className="discret">Cliquer pour voir son évolution</small>
                </div>
              </Link>
            ))}
          </div>
          {dettes < -0.5 && <p className="discret" style={{ marginTop: '.8rem' }}>Dettes (cartes de crédit) : {euros(dettes, 0)}</p>}
        </section>
      </div>

      {filtre.du && filtre.au && <AnalysePeriode d={d} comptes={perimetre} filtre={{ ...filtre, famille: choisie ? slugFamille(choisie) : null }} compte={compte?.id ?? null} effacer={lien({ sel: false })} />}

      <div className="grille bloc">
        <Link href="/placements" className="carte tuile">
          <div className="discret">Placements</div>
          <div className="valeur">{euros(valeurPlacements, 0)}</div>
          <small className={valeurPlacements - investiPlacements >= 0 ? 'positif' : 'negatif'}>
            {eurosSigne(valeurPlacements - investiPlacements, 0)} ({pct(investiPlacements ? valeurPlacements / investiPlacements - 1 : null)}) sur {euros(investiPlacements, 0)} investis
          </small>
        </Link>
        <Link href="/actions" className="carte tuile">
          <div className="discret">Actions à faire</div>
          <div className="valeur">{n.actions}</div>
          {actions.length ? actions.map((a) => <small key={a.id} style={{ display: 'block' }}>• {a.titre.slice(0, 70)}</small>) : <small className="discret">Rien en attente</small>}
        </Link>
        <Link href="/documents" className="carte tuile">
          <div className="discret">Documents à récupérer</div>
          <div className="valeur">{n.documents}</div>
          <small className="discret">{n.documents ? 'Relevés disponibles à télécharger' : 'Tout est à jour'}</small>
        </Link>
        <div className="carte">
          <div className="discret">Prochain revenu</div>
          {prochainRevenu ? (
            <>
              <div className="valeur" style={{ fontSize: '1.6rem', fontWeight: 650, margin: '.2rem 0' }}>{euros(Number(prochainRevenu.montant), 0)}</div>
              <small className="discret">{prochainRevenu.libelle} — vers le {dateCourte(prochainRevenu.date)}</small>
            </>
          ) : <small className="discret"><Link href="/saisie">Configurer un revenu régulier</Link></small>}
        </div>
      </div>

      <section className="carte bloc">
        <h2>Comptes</h2>
        <div className="tableau-conteneur">
          <table>
            <thead><tr><th>Compte</th><th className="n">Espèces</th><th className="n">Titres</th><th className="n">Total</th></tr></thead>
            <tbody>
              {b.sort((x, y) => x.compte.ordre - y.compte.ordre).map((x) => (
                <tr key={x.compte.id}>
                  <td><Link href={`/comptes/${x.compte.id}`}>{x.compte.nom}</Link></td>
                  <td className="n">{x.compte.devise === 'EUR' ? euros(x.especesEur) : `${x.especes.toLocaleString('fr-CA', { style: 'currency', currency: x.compte.devise })} (${euros(x.especesEur, 0)})`}</td>
                  <td className="n">{x.titresEur ? euros(x.titresEur) : ''}</td>
                  <td className="n">{euros(x.totalEur)}</td>
                </tr>
              ))}
              <tr className="total"><td>Total</td><td /><td /><td className="n">{euros(total)}</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <p className="discret bloc" style={{ fontSize: '.8rem' }}>
        Derniers cours : {derniereCollecte[0] ? dateHeure(derniereCollecte[0].i) : 'aucun'}
        {bilanNuit?.instant ? ` · Tâches de nuit : ${dateHeure(bilanNuit.instant)}${Object.values(bilanNuit).some((v) => String(v).startsWith('erreur')) ? ' (avec erreurs)' : ''}` : ''}
      </p>
    </>
  );
}
