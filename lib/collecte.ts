/**
 * Collecte des cours et des taux, calcul de la valeur des comptes, et rétention progressive :
 *   moins de 7 jours  : un point toutes les 30 min (heures de bourse) ;
 *   7 jours à 3 mois  : un point par heure ;
 *   3 mois à 1 an     : un point par jour (clôture) ;
 *   1 à 5 ans         : un point par semaine ;
 *   au-delà de 5 ans  : un point par mois.
 * Les cours de clôture quotidiens sont récupérés depuis la première opération de chaque titre (jamais avant).
 */
import { eq, max, sql } from 'drizzle-orm';
import { getDb, schema } from './db';
import { yahoo, tauxBce } from './cours';
import { bilan, chargerDonnees, historiqueQuotidien, positions } from './valorisation';

type Ligne = typeof schema.cours.$inferInsert;
type LigneVal = typeof schema.valorisations.$inferInsert;
const DEMI_HEURE = 30 * 60_000;
const journalCollecte = (m: string) => console.log(`${new Date().toISOString()} ${m}`);

async function enregistrerCours(lignes: Ligne[]) {
  const db = await getDb();
  for (let i = 0; i < lignes.length; i += 500) {
    await db.insert(schema.cours).values(lignes.slice(i, i + 500)).onConflictDoUpdate({
      target: [schema.cours.symbole, schema.cours.instant],
      set: { valeur: sql`excluded.valeur`, devise: sql`excluded.devise`, resolution: sql`excluded.resolution`, source: sql`excluded.source` },
    });
  }
}
async function enregistrerValorisations(lignes: LigneVal[]) {
  const db = await getDb();
  for (let i = 0; i < lignes.length; i += 500) {
    await db.insert(schema.valorisations).values(lignes.slice(i, i + 500)).onConflictDoUpdate({
      target: [schema.valorisations.compteId, schema.valorisations.instant],
      set: { valeurEur: sql`excluded.valeur_eur`, investiEur: sql`excluded.investi_eur`, apportPersoEur: sql`excluded.apport_perso_eur`, apportTotalEur: sql`excluded.apport_total_eur`, resolution: sql`excluded.resolution` },
    });
  }
}

/** Symboles à suivre : titres détenus (ou détenus un jour), leurs proxys, et les devises utiles. */
async function symboles() {
  const d = await chargerDonnees();
  const premiers = new Map<string, string>(); // ticker -> première date utile
  const noter = (tk: string | null | undefined, date: string) => { if (tk && (!premiers.has(tk) || date < premiers.get(tk)!)) premiers.set(tk, date); };
  for (const o of d.ops) {
    const ins = d.instruments.get(o.isin);
    noter(ins?.tickerYahoo, o.date);
    noter(ins?.proxyTicker, o.date);
  }
  const actuels = new Set(positions(d).flatMap((p) => { const i = d.instruments.get(p.isin); return [i?.tickerYahoo, i?.proxyTicker].filter(Boolean) as string[]; }));
  const devises = new Set<string>(['CAD', 'USD']);
  for (const c of d.comptes) if (c.devise !== 'EUR') devises.add(c.devise);
  for (const i of d.instruments.values()) if (i.devise && i.devise !== 'EUR') devises.add(i.devise === 'GBp' ? 'GBP' : i.devise);
  const premiereDate = [...d.transactions.map((t) => t.date), ...d.ops.map((o) => o.date)].sort()[0] ?? new Date().toISOString().slice(0, 10);
  return { premiers, actuels, devises: [...devises], premiereDate };
}

/** Relevé intrajournalier (toutes les 30 min) : derniers cours + valeur actuelle des comptes. */
export async function releveIntrajournalier() {
  const { actuels, devises } = await symboles();
  const instant = new Date(Math.floor(Date.now() / DEMI_HEURE) * DEMI_HEURE);
  const lignes: Ligne[] = [];
  const erreurs: string[] = [];
  for (const s of actuels) {
    try {
      const r = await yahoo(s, { plage: '1d', intervalle: '30m' });
      if (r.prix != null) lignes.push({ symbole: s, instant, valeur: r.prix, devise: r.devise, resolution: '30min', source: 'yahoo' });
    } catch (e) { erreurs.push(String(e)); }
  }
  for (const dv of devises) {
    try {
      const r = await yahoo(`EUR${dv}=X`, { plage: '1d', intervalle: '30m' });
      if (r.prix != null) lignes.push({ symbole: `FX:${dv}`, instant, valeur: r.prix, devise: dv, resolution: '30min', source: 'yahoo' });
    } catch (e) { erreurs.push(String(e)); }
  }
  await enregistrerCours(lignes);
  const d = await chargerDonnees();
  const b = bilan(d);
  const vals: LigneVal[] = b.filter((x) => x.compte.dansPatrimoine && (!x.compte.dateCloture))
    .map((x) => ({ compteId: x.compte.id, instant, valeurEur: x.totalEur, investiEur: x.investiEur, apportPersoEur: x.apportPerso, apportTotalEur: x.apportTotal, resolution: '30min' }));
  await enregistrerValorisations(vals);
  journalCollecte(`Relevé : ${lignes.length} cours, ${vals.length} comptes${erreurs.length ? `, ${erreurs.length} erreur(s) : ${erreurs.slice(0, 3).join(' | ')}` : ''}`);
  return { cours: lignes.length, erreurs };
}

/** Cours de clôture quotidiens manquants (depuis la première opération de chaque titre) et taux BCE. */
export async function completerHistoriqueCours() {
  const db = await getDb();
  const { premiers, devises, premiereDate } = await symboles();
  const derniers = new Map((await db.select({ s: schema.cours.symbole, m: max(schema.cours.instant) }).from(schema.cours)
    .where(eq(schema.cours.resolution, 'jour')).groupBy(schema.cours.symbole)).map((r) => [r.s, r.m]));
  let n = 0;
  const erreurs: string[] = [];
  for (const [s, date] of premiers) {
    const dernier = derniers.get(s);
    const debut = dernier ? +new Date(dernier) - 7 * 86400_000 : Date.parse(`${date}T00:00:00Z`) - 7 * 86400_000;
    try {
      const r = await yahoo(s, { debut: debut / 1000, intervalle: '1d' });
      const lignes = r.bougies.map((b) => ({ symbole: s, instant: new Date(b.t), valeur: b.close, devise: r.devise, resolution: 'jour', source: 'yahoo' }));
      await enregistrerCours(lignes);
      n += lignes.length;
    } catch (e) { erreurs.push(String(e)); }
  }
  // Taux BCE (une valeur par jour ouvré, publiée vers 16 h, heure de Francfort)
  const derFx = [...derniers.entries()].filter(([s]) => s.startsWith('FX:')).map(([, m]) => +new Date(m!)).sort((a, b) => a - b)[0];
  const debutFx = derFx ? new Date(derFx - 10 * 86400_000).toISOString().slice(0, 10) : premiereDate;
  try {
    const t = await tauxBce(devises, debutFx, new Date().toISOString().slice(0, 10));
    await enregistrerCours(t.map((x) => ({ symbole: `FX:${x.devise}`, instant: new Date(`${x.date}T15:00:00Z`), valeur: x.taux, devise: x.devise, resolution: 'jour', source: 'bce' })));
    n += t.length;
  } catch (e) { erreurs.push(String(e)); }
  journalCollecte(`Historique des cours : ${n} points${erreurs.length ? `, ${erreurs.length} erreur(s) : ${erreurs.slice(0, 3).join(' | ')}` : ''}`);
  return { points: n, erreurs };
}

/** Valeur quotidienne des comptes. complet=true : tout l'historique (après un import) ; sinon les 10 derniers jours. */
export async function calculerHistoriqueValorisations(complet = false) {
  const db = await getDb();
  const d = await chargerDonnees();
  let depuis: string | undefined;
  if (complet) {
    await db.delete(schema.valorisations).where(sql`${schema.valorisations.resolution} in ('jour','semaine','mois')`);
  } else {
    const [r] = await db.select({ m: max(schema.valorisations.instant) }).from(schema.valorisations).where(eq(schema.valorisations.resolution, 'jour'));
    if (r?.m) depuis = new Date(+new Date(r.m) - 10 * 86400_000).toISOString().slice(0, 10);
  }
  const h = historiqueQuotidien(d, depuis);
  await enregistrerValorisations(h.map((x) => ({ compteId: x.compteId, instant: new Date(`${x.date}T23:59:00Z`), valeurEur: x.valeurEur, investiEur: x.investiEur, apportPersoEur: x.apportPerso, apportTotalEur: x.apportTotal, resolution: 'jour' })));
  journalCollecte(`Historique des valorisations : ${h.length} points${complet ? ' (recalcul complet)' : ''}`);
  if (complet) await compacter();
  return h.length;
}

/** Rétention progressive (voir en-tête). Même règle pour les cours et pour les valorisations. */
export async function compacter() {
  const db = await getDb();
  for (const [table, cle] of [['cours', 'symbole'], ['valorisations', 'compte_id']] as const) {
    const etape = async (de: string, vers: string, age: string, bucket: string) => {
      await db.execute(sql.raw(`
        delete from ${table} t using (
          select ${cle} k, instant, row_number() over (partition by ${cle}, ${bucket} order by instant desc) rn
          from ${table} where resolution = '${de}' and instant < now() - interval '${age}'
        ) x where t.${cle} = x.k and t.instant = x.instant and x.rn > 1`));
      await db.execute(sql.raw(`update ${table} set resolution = '${vers}' where resolution = '${de}' and instant < now() - interval '${age}'`));
    };
    await etape('30min', 'heure', '7 days', "date_trunc('hour', instant)");
    await db.execute(sql.raw(`delete from ${table} where resolution = 'heure' and instant < now() - interval '90 days'`));
    await etape('jour', 'semaine', '365 days', "date_trunc('week', instant)");
    await etape('semaine', 'mois', '5 years', "date_trunc('month', instant)");
  }
  journalCollecte('Rétention appliquée');
}

/** Réglage générique (dernière exécution, etc.). */
export async function reglage<T>(cle: string, valeur?: T): Promise<T | null> {
  const db = await getDb();
  if (valeur !== undefined) {
    await db.insert(schema.reglages).values({ cle, valeur: valeur as any }).onConflictDoUpdate({ target: schema.reglages.cle, set: { valeur: valeur as any, majLe: new Date() } });
    return valeur;
  }
  const [r] = await db.select().from(schema.reglages).where(eq(schema.reglages.cle, cle));
  return (r?.valeur as T) ?? null;
}

