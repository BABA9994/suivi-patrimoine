/** Lectures communes aux pages (séries pour les graphiques, compteurs du menu, périodes). */
import { and, asc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { getDb, schema } from './db';
import { etatDocument } from './documents';

export const PERIODES = [
  { id: '1s', libelle: '1 sem.', jours: 7 },
  { id: '1m', libelle: '1 mois', jours: 31 },
  { id: '3m', libelle: '3 mois', jours: 92 },
  { id: '1a', libelle: '1 an', jours: 366 },
  { id: 'tout', libelle: 'Tout', jours: 365 * 30 },
] as const;
export const periode = (id?: string) => PERIODES.find((p) => p.id === id) ?? PERIODES[3];

/** Somme des valorisations (comptes du patrimoine, ou les comptes donnés) à chaque instant depuis « depuis ». */
/**
 * Début du suivi détaillé (DEBUT_SUIVI, AAAA-MM-JJ) : ouverture des comptes courants suivis. Avant cette date, les pages
 * de détail des dépenses et revenus (transactions, entrées et sorties) n'affichent rien (relevés absents).
 * Les courbes, elles, partent de l'ouverture de chaque compte. Les avoirs détenus ailleurs et arrivés après cette date
 * (ancienne banque) sont comptés dès cette date (voir enTransfert).
 */
export const DEBUT_SUIVI = /^\d{4}-\d{2}-\d{2}$/.test(process.env.DEBUT_SUIVI ?? '') ? process.env.DEBUT_SUIVI! : '1900-01-01';
export const T_DEBUT_SUIVI = Date.parse(`${DEBUT_SUIVI}T00:00:00Z`);

export async function serieValorisations(depuis: Date, comptes?: string[], jusqua?: Date, ajout?: (t: number) => number) {
  const db = await getDb();
  const v = schema.valorisations, c = schema.comptes;
  const filtre = comptes?.length ? inArray(v.compteId, comptes) : eq(c.dansPatrimoine, true);
  const lignes = await db.select({
    instant: v.instant,
    valeur: sql<number>`sum(${v.valeurEur})::float8`,
    investi: sql<number>`sum(coalesce(${v.investiEur}, 0))::float8`,
    perso: sql<number | null>`sum(${v.apportPersoEur})::float8`,
    apports: sql<number | null>`sum(${v.apportTotalEur})::float8`,
  }).from(v).innerJoin(c, eq(c.id, v.compteId))
    .where(and(gte(v.instant, depuis), jusqua ? lte(v.instant, jusqua) : undefined, filtre))
    .groupBy(v.instant).orderBy(asc(v.instant));
  return lignes.map((l) => ({
    t: +new Date(l.instant), valeur: Number(l.valeur) + (ajout ? ajout(+new Date(l.instant)) : 0), investi: Number(l.investi),
    perso: l.perso == null ? null : Number(l.perso), apports: l.apports == null ? null : Number(l.apports),
  }));
}

/** Valeur totale la plus proche (avant ou à) l'instant t, pour les variations. */
export function valeurAvant(serie: { t: number; valeur: number }[], t: number) {
  let r: number | null = null;
  for (const p of serie) { if (p.t <= t) r = p.valeur; else break; }
  return r;
}

/** Compteurs du menu : actions à faire non traitées, documents à récupérer. */
export async function compteurs() {
  const db = await getDb();
  const [a] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.actions)
    .where(and(eq(schema.actions.nature, 'a_faire'), inArray(schema.actions.statut, ['nouveau', 'vu'])));
  const docs = await db.select().from(schema.documentsAttendus).where(eq(schema.documentsAttendus.actif, true));
  const nDocs = docs.reduce((s, d) => s + (etatDocument(d).aRecuperer.length ? 1 : 0), 0);
  return { actions: Number(a?.n ?? 0), documents: nDocs };
}
