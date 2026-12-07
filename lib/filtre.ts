/**
 * Filtre partagé entre les pages, porté par l'adresse : ?du=AAAA-MM-JJ&au=AAAA-MM-JJ&f=<famille>.
 * Il est posé en glissant sur la courbe de l'accueil, puis repris par les transactions et les entrées et sorties.
 */
import { FAMILLES, slugFamille, type Compte } from './valorisation';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export type Filtre = { du: string | null; au: string | null; famille: string | null };

export function lireFiltre(p: { du?: string; au?: string; f?: string }): Filtre {
  let du = p.du && DATE.test(p.du) ? p.du : null;
  let au = p.au && DATE.test(p.au) ? p.au : null;
  if (du && au && du > au) [du, au] = [au, du];
  return { du, au, famille: p.f && /^[a-z0-9-]+$/.test(p.f) ? p.f : null };
}

export const familleDe = (c: { type: string }) => FAMILLES[c.type] ?? 'Autres';

/** Comptes d'une famille (identifiant d'URL), ou null si aucune famille choisie / inconnue. */
export function comptesDeFamille(comptes: Compte[], famille: string | null) {
  if (!famille) return null;
  const ids = comptes.filter((c) => c.dansPatrimoine && c.type !== 'externe' && slugFamille(familleDe(c)) === famille).map((c) => c.id);
  return ids.length ? ids : null;
}

export function nomFamille(famille: string | null) {
  if (!famille) return null;
  return Object.values(FAMILLES).find((x) => slugFamille(x) === famille) ?? null;
}

/** Paramètres d'adresse du filtre (pour construire des liens). */
export function paramsFiltre(f: Filtre, extra: Record<string, string> = {}) {
  const q = new URLSearchParams();
  if (f.du) q.set('du', f.du);
  if (f.au) q.set('au', f.au);
  if (f.famille) q.set('f', f.famille);
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  return q.toString();
}

const df = new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const libellePeriode = (f: Filtre) =>
  f.du && f.au ? `du ${df.format(new Date(`${f.du}T00:00:00Z`))} au ${df.format(new Date(`${f.au}T00:00:00Z`))}`
    : f.du ? `depuis le ${df.format(new Date(`${f.du}T00:00:00Z`))}` : f.au ? `jusqu'au ${df.format(new Date(`${f.au}T00:00:00Z`))}` : '';
