/**
 * Calendrier des documents à récupérer.
 * Règle de disponibilité (colonne « regle ») :
 *   « fin+N »     : la période (mois, trimestre, semestre, année) se termine en fin de période ; document disponible N jours après ;
 *   « jour:J+N »  : période mensuelle arrêtée le J du mois (cartes de crédit) ; disponible N jours après ;
 *   « JJ/MM »     : document annuel disponible chaque année à cette date (ex. IFU le 15/03), pour l'année précédente.
 * « dernier_recu » = date de fin de la dernière période déjà récupérée.
 */
export type DocAttendu = { id: string; libelle: string; frequence: string; regle: string; dernierRecu: string | null };
export type EtatDoc = { aRecuperer: string[]; prochaine: { periode: string; dispo: string } | null };

const iso = (d: Date) => d.toISOString().slice(0, 10);
const finDeMois = (a: number, m: number) => new Date(Date.UTC(a, m + 1, 0)); // m : 0-11
const plusJours = (d: Date, n: number) => new Date(+d + n * 86400_000);
const MOIS_PAR_PERIODE: Record<string, number> = { mensuel: 1, trimestriel: 3, semestriel: 6, annuel: 12 };

/** Fins de période successives (au plus 40) après « apres » ; dispo = date de disponibilité. */
function periodes(doc: DocAttendu, apres: string): { periode: string; dispo: string }[] {
  const out: { periode: string; dispo: string }[] = [];
  const debut = new Date(`${apres}T00:00:00Z`);
  const fixe = doc.regle.match(/^(\d{2})\/(\d{2})$/);
  if (fixe) {
    for (let a = debut.getUTCFullYear() + (iso(debut).endsWith('12-31') ? 1 : 0); out.length < 5; a++) {
      const fin = new Date(Date.UTC(a, 11, 31));
      if (iso(fin) <= apres) continue;
      out.push({ periode: iso(fin), dispo: `${a + 1}-${fixe[2]}-${fixe[1]}` });
    }
    return out;
  }
  const jour = doc.regle.match(/^jour:(\d+)\+(\d+)$/);
  if (jour) {
    const j = Number(jour[1]), n = Number(jour[2]);
    for (let k = 0; out.length < 40 && k < 60; k++) {
      const p = new Date(Date.UTC(debut.getUTCFullYear(), debut.getUTCMonth() + k, j));
      if (iso(p) <= apres) continue;
      out.push({ periode: iso(p), dispo: iso(plusJours(p, n)) });
    }
    return out;
  }
  const n = Number(doc.regle.match(/^fin\+(\d+)$/)?.[1] ?? 0);
  const pas = MOIS_PAR_PERIODE[doc.frequence] ?? 1;
  for (let k = 0; out.length < 40 && k < 60 * pas; k++) {
    const m = debut.getUTCMonth() + k;
    if ((((m % 12) + 12) % 12 + 1) % pas !== 0) continue; // fins de trimestre / semestre / année
    const fin = finDeMois(debut.getUTCFullYear(), m);
    if (iso(fin) <= apres) continue;
    out.push({ periode: iso(fin), dispo: iso(plusJours(fin, n)) });
  }
  return out;
}

export function etatDocument(doc: DocAttendu, aujourdhui = iso(new Date())): EtatDoc {
  if (doc.frequence === 'evenement') return { aRecuperer: [], prochaine: null };
  const depuis = doc.dernierRecu ?? iso(plusJours(new Date(`${aujourdhui}T00:00:00Z`), -45));
  const ps = periodes(doc, depuis);
  return {
    aRecuperer: ps.filter((p) => p.dispo <= aujourdhui).map((p) => p.periode),
    prochaine: ps.find((p) => p.dispo > aujourdhui) ?? null,
  };
}
