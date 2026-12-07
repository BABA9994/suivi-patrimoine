/**
 * Calculs du patrimoine : soldes des comptes, positions en titres, prix, change, et historique.
 *
 * Principes :
 * - un compte en devise (CAD) est converti en EUR au dernier taux connu (ou au taux du jour pour l'historique) ;
 * - la carte de crédit est une dette : son solde (négatif) diminue le patrimoine ;
 * - prix d'un titre : dernier cours connu de son ticker ; à défaut, pour un fonds sans cours public (FCPE),
 *   cours d'un titre « proxy » (ex. action de l'entreprise) multiplié par un coefficient recalé sur chaque valeur de part
 *   connue (relevés) ; à défaut, dernière valeur de part connue ; un fonds euros vaut 1 € par unité ;
 * - l'historique ne commence jamais avant la première opération d'un compte (pas de données avant l'ouverture).
 */
import { asc } from 'drizzle-orm';
import { getDb, schema } from './db';

export type Compte = typeof schema.comptes.$inferSelect;
export type Instrument = typeof schema.instruments.$inferSelect;
export type Transaction = typeof schema.transactions.$inferSelect;
export type OpTitre = typeof schema.operationsTitres.$inferSelect;

type Point = { t: number; v: number }; // t = ms epoch
/** Série triée par date, recherche du dernier point <= t (dichotomie). */
export class Serie {
  constructor(public points: Point[] = []) { this.points.sort((a, b) => a.t - b.t); }
  avant(t: number): Point | null {
    const p = this.points; let lo = 0, hi = p.length - 1, r = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (p[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; }
    return r >= 0 ? p[r] : null;
  }
  apres(t: number): Point | null {
    const p = this.points; let lo = 0, hi = p.length - 1, r = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (p[m].t >= t) { r = m; hi = m - 1; } else lo = m + 1; }
    return r >= 0 ? p[r] : null;
  }
  get dernier() { return this.points.at(-1) ?? null; }
}

const jour = (d: string) => Date.parse(`${d}T23:59:59Z`);

/** Toutes les données utiles chargées une fois (quelques milliers de lignes : tout tient en mémoire). */
export async function chargerDonnees() {
  const db = await getDb();
  const [comptes, instruments, transactions, ops, vps, cours] = await Promise.all([
    db.select().from(schema.comptes).orderBy(asc(schema.comptes.ordre), asc(schema.comptes.nom)),
    db.select().from(schema.instruments),
    db.select().from(schema.transactions).orderBy(asc(schema.transactions.date)),
    db.select().from(schema.operationsTitres).orderBy(asc(schema.operationsTitres.date)),
    db.select().from(schema.valeursParts),
    db.select({ symbole: schema.cours.symbole, instant: schema.cours.instant, valeur: schema.cours.valeur, devise: schema.cours.devise }).from(schema.cours),
  ]);
  const series = new Map<string, Serie>();
  const devisesCours = new Map<string, string>();
  for (const c of cours) {
    if (!series.has(c.symbole)) series.set(c.symbole, new Serie());
    series.get(c.symbole)!.points.push({ t: +new Date(c.instant), v: c.valeur });
    if (c.devise) devisesCours.set(c.symbole, c.devise);
  }
  for (const s of series.values()) s.points.sort((a, b) => a.t - b.t);
  const parts = new Map<string, Serie>();
  for (const v of vps) {
    if (!parts.has(v.isin)) parts.set(v.isin, new Serie());
    parts.get(v.isin)!.points.push({ t: jour(v.date), v: v.valeur });
  }
  for (const s of parts.values()) s.points.sort((a, b) => a.t - b.t);
  return { comptes, instruments: new Map(instruments.map((i) => [i.isin, i])), transactions, ops, series, devisesCours, parts };
}
export type Donnees = Awaited<ReturnType<typeof chargerDonnees>>;

/** Unités de devise pour 1 EUR à l'instant t (BCE quotidien + relevés intrajournaliers). */
export function taux(d: Donnees, devise: string, t: number): number | null {
  if (!devise || devise === 'EUR') return 1;
  if (devise === 'GBp' || devise === 'GBX') { const g = taux(d, 'GBP', t); return g ? g * 100 : null; }
  const s = d.series.get(`FX:${devise}`);
  return (s?.avant(t) ?? s?.apres(t))?.v ?? null;
}

/** Prix d'une part en EUR à l'instant t, et sa provenance. */
export function prixEur(d: Donnees, isin: string, t: number): { prix: number | null; source: 'cours' | 'estimation' | 'releve' | 'fonds_euros' | 'aucun'; instant?: number } {
  const ins = d.instruments.get(isin);
  if (!ins) return { prix: null, source: 'aucun' };
  if (ins.type === 'fonds_euros') {
    const p = d.parts.get(isin)?.avant(t);
    return { prix: p?.v ?? 1, source: 'fonds_euros' };
  }
  if (ins.type === 'droit') return { prix: 0, source: 'aucun' };
  if (ins.tickerYahoo) {
    const p = d.series.get(ins.tickerYahoo)?.avant(t);
    if (p) {
      const dev = d.devisesCours.get(ins.tickerYahoo) ?? ins.devise;
      const fx = taux(d, dev, t);
      if (fx) return { prix: p.v / fx, source: 'cours', instant: p.t };
    }
  }
  const parts = d.parts.get(isin);
  if (ins.proxyTicker) {
    const est = estimationProxy(d, ins.proxyTicker, parts, t);
    if (est) return est;
  }
  const p = parts?.avant(t) ?? parts?.apres(t);
  if (p) return { prix: p.v, source: 'releve', instant: p.t };
  return { prix: null, source: 'aucun' };
}

/**
 * Fonds sans cours public estimé par un titre proxy : coefficient = valeur de part / cours du proxy, calculé à chaque
 * valeur de part connue, interpolé linéairement entre deux relevés et prolongé après le dernier.
 */
function estimationProxy(d: Donnees, proxy: string, parts: Serie | undefined, t: number) {
  const s = d.series.get(proxy);
  const cp = s?.avant(t);
  if (!s || !cp || !parts?.points.length) return null;
  const coef = (p: Point) => { const c = s.avant(p.t) ?? s.apres(p.t); return c ? p.v / c.v : null; };
  const a = parts.avant(t), b = parts.apres(t);
  let k: number | null = null;
  if (a && b && b.t !== a.t) {
    const ka = coef(a), kb = coef(b);
    if (ka && kb) k = ka + ((kb - ka) * (t - a.t)) / (b.t - a.t);
  } else if (a) k = coef(a);
  else if (b) k = coef(b);
  if (!k) return null;
  const dev = d.devisesCours.get(proxy) ?? 'EUR';
  const fx = taux(d, dev, t) ?? 1;
  return { prix: (cp.v * k) / fx, source: 'estimation' as const, instant: cp.t };
}

export type Position = {
  compteId: string; isin: string; nom: string; type: string; quantite: number;
  investiEur: number; pru: number | null; dateEntree: string; prixEur: number | null; valeurEur: number | null;
  sourcePrix: string; plusValueEur: number | null; performance: number | null; ticker: string | null;
};

/**
 * Positions à la date t. PRU = coût moyen pondéré (achats, transferts entrants valorisés au PRU d'origine,
 * souscriptions et réinvestissements), frais compris ; une vente/un rachat réduit le coût au prorata.
 */
export function positions(d: Donnees, t = Date.now(), compteId?: string): Position[] {
  const res = new Map<string, Position>();
  for (const o of d.ops) {
    if (jour(o.date) > t) break;
    if (compteId && o.compteId !== compteId) continue;
    const k = `${o.compteId}|${o.isin}`;
    let p = res.get(k);
    const ins = d.instruments.get(o.isin);
    if (!p) {
      p = { compteId: o.compteId, isin: o.isin, nom: ins?.nom ?? o.nom, type: ins?.type ?? '', quantite: 0, investiEur: 0, pru: null,
        dateEntree: o.date, prixEur: null, valeurEur: null, sourcePrix: '', plusValueEur: null, performance: null, ticker: ins?.tickerYahoo ?? null };
      res.set(k, p);
    }
    const q = Number(o.quantite);
    if (q > 0 && ['achat', 'transfert_entrant', 'souscription', 'reinvestissement'].includes(o.type)) {
      // Transfert entrant : aucun flux d'espèces (montant net = 0), le coût est le prix de revient d'origine (montant brut).
      const net = o.type === 'transfert_entrant' ? null : o.montantNetEur;
      const cout = net != null && Number(net) !== 0 ? Math.abs(Number(net))
        : o.montantBrutEur != null && Number(o.montantBrutEur) !== 0 ? Math.abs(Number(o.montantBrutEur))
        : (o.prixUnitaire ?? 0) * q / (o.tauxEur && o.devisePrix !== 'EUR' ? o.tauxEur : 1);
      if (p.quantite <= 1e-9) p.dateEntree = o.date;
      p.investiEur += cout;
      p.quantite += q;
    } else if (q < 0 && p.quantite > 0 && ['vente', 'rachat', 'frais_parts'].includes(o.type)) {
      p.investiEur *= (p.quantite + q) / p.quantite;
      p.quantite += q;
    } else if (o.type === 'ost' && q < 0 && p.quantite > 0) {
      p.investiEur *= Math.max(0, p.quantite + q) / p.quantite; // ligne convertie ou retirée : son coût part avec elle
      p.quantite += q;
    } else {
      // Division, droits : quantité seule. OST entrante : reprend le coût de la ligne convertie (montant brut).
      if (o.type === 'ost' && q > 0 && o.montantBrutEur != null) p.investiEur += Math.abs(Number(o.montantBrutEur));
      p.quantite += q;
    }
  }
  const out: Position[] = [];
  for (const p of res.values()) {
    if (Math.abs(p.quantite) < 1e-6) continue;
    const pr = prixEur(d, p.isin, t);
    p.prixEur = pr.prix;
    p.sourcePrix = pr.source;
    p.pru = p.quantite > 0 ? p.investiEur / p.quantite : null;
    p.valeurEur = pr.prix == null ? null : pr.prix * p.quantite;
    p.plusValueEur = p.valeurEur == null ? null : p.valeurEur - p.investiEur;
    p.performance = p.valeurEur == null || !p.investiEur ? null : p.valeurEur / p.investiEur - 1;
    out.push(p);
  }
  return out.sort((a, b) => (b.valeurEur ?? 0) - (a.valeurEur ?? 0));
}

/** Solde espèces de chaque compte à la date t, dans sa devise. */
export function soldes(d: Donnees, t = Date.now()) {
  const s = new Map<string, number>();
  for (const tr of d.transactions) {
    if (jour(tr.date) > t) break;
    s.set(tr.compteId, (s.get(tr.compteId) ?? 0) + Number(tr.montant));
  }
  return s;
}

/**
 * Épargne salariale (PEE, PERCOL) : d'où vient l'argent placé ?
 *   perso     = versements volontaires prélevés sur votre salaire ;
 *   employeur = abondement (net de CSG-CRDS), participation, intéressement.
 * Les dividendes réinvestis n'en font pas partie : ce sont des gains.
 * Un rachat retire la même proportion des deux (part du compte vendue).
 */
export type Apports = { perso: number; employeur: number };
const TYPES_SALARIALE = new Set(['pee', 'percol']);
const cacheRachats = new WeakMap<Donnees, Map<string, number>>();

function fractionRachat(d: Donnees, tr: Transaction) {
  let cache = cacheRachats.get(d);
  if (!cache) { cache = new Map(); cacheRachats.set(d, cache); }
  const deja = cache.get(tr.id);
  if (deja != null) return deja;
  const fin = jour(tr.date);
  // Ventes de parts liées au rachat (jusqu'à 7 jours avant le versement) : montant brut et date de la vente
  const ventes = d.transactions.filter((x) => x.compteId === tr.compteId && x.type === 'vente_titres'
    && jour(x.date) <= fin && jour(x.date) >= fin - 7 * 86400_000);
  const brut = ventes.length ? ventes.reduce((s, x) => s + Number(x.montantEur), 0) : Math.abs(Number(tr.montantEur));
  const avant = (ventes.length ? Math.min(...ventes.map((x) => jour(x.date))) : fin) - 86400_000;
  const valeur = positions(d, avant, tr.compteId).reduce((s, p) => s + (p.valeurEur ?? 0), 0);
  const f = valeur > 0 ? Math.min(1, brut / valeur) : 0;
  cache.set(tr.id, f);
  return f;
}

export function apports(d: Donnees, t = Date.now()): Map<string, Apports> {
  const comptes = new Set(d.comptes.filter((c) => TYPES_SALARIALE.has(c.type)).map((c) => c.id));
  const res = new Map<string, Apports>();
  for (const tr of d.transactions) {
    if (jour(tr.date) > t) break;
    if (!comptes.has(tr.compteId)) continue;
    const a = res.get(tr.compteId) ?? { perso: 0, employeur: 0 };
    const m = Number(tr.montantEur);
    if (tr.type === 'versement_epargne') a.perso += m;
    else if (['abondement', 'participation', 'interessement'].includes(tr.type)) a.employeur += m;
    else if (tr.type === 'rachat_epargne') { const f = fractionRachat(d, tr); a.perso *= 1 - f; a.employeur *= 1 - f; }
    res.set(tr.compteId, a);
  }
  return res;
}

/**
 * Avoirs « en cours de transfert » à l'instant t : patrimoine déjà détenu au début du suivi mais arrivé plus tard
 * sur les comptes suivis (virements de l'ancienne banque, titres transférés, espèces apportées).
 * Compté dès le début du suivi (au montant d'arrivée, prix de revient pour les titres) pour que leur arrivée ne crée pas de saut.
 */
export function enTransfert(d: Donnees, t: number, debutSuivi: string, comptes?: Set<string>) {
  if (t < Date.parse(`${debutSuivi}T00:00:00Z`)) return 0; // avant le début du suivi : avoirs hors périmètre
  let s = 0;
  for (const tr of d.transactions) {
    if (tr.type !== 'apport_initial' || tr.date < debutSuivi || jour(tr.date) <= t) continue;
    if (comptes && !comptes.has(tr.compteId)) continue;
    s += Number(tr.montantEur);
  }
  for (const o of d.ops) {
    if (o.type !== 'transfert_entrant' || o.date < debutSuivi || jour(o.date) <= t) continue;
    if (comptes && !comptes.has(o.compteId)) continue;
    s += Math.abs(Number(o.montantBrutEur ?? 0));
  }
  return s;
}

export type BilanCompte = {
  compte: Compte; especes: number; especesEur: number; titresEur: number; totalEur: number; investiEur: number;
  apportPerso: number | null; apportTotal: number | null;
};

/** Valeur de chaque compte (espèces + titres) en EUR à la date t. */
export function bilan(d: Donnees, t = Date.now()): BilanCompte[] {
  const sol = soldes(d, t);
  const pos = positions(d, t);
  const app = apports(d, t);
  return d.comptes.filter((c) => c.type !== 'externe').map((c) => {
    const especes = sol.get(c.id) ?? 0;
    const fx = taux(d, c.devise, t) ?? 1;
    const especesEur = especes / fx;
    const ps = pos.filter((p) => p.compteId === c.id);
    const titresEur = ps.reduce((a, p) => a + (p.valeurEur ?? 0), 0);
    const investiEur = ps.reduce((a, p) => a + p.investiEur, 0);
    const ap = app.get(c.id);
    return { compte: c, especes, especesEur, titresEur, totalEur: especesEur + titresEur, investiEur,
      apportPerso: ap ? ap.perso : null, apportTotal: ap ? ap.perso + ap.employeur : null };
  });
}

/** Grandes familles pour la répartition. */
export const FAMILLES: Record<string, string> = {
  courant: 'Comptes courants', livret: 'Épargne réglementée', pea: 'Bourse', pea_pme: 'Bourse', cto: 'Bourse',
  assurance_vie: 'Assurance vie', pee: 'Épargne salariale', percol: 'Épargne salariale', carte_credit: 'Dettes',
};
/** Identifiant d'URL d'une famille (« Épargne salariale » → « epargne-salariale »). */
export const slugFamille = (f: string) => f.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');

/** Première date utile de chaque compte (ouverture ou première opération). */
export function debutCompte(d: Donnees, compteId: string) {
  const c = d.comptes.find((x) => x.id === compteId);
  const dates = [c?.dateOuverture, d.transactions.find((t) => t.compteId === compteId)?.date, d.ops.find((o) => o.compteId === compteId)?.date]
    .filter(Boolean) as string[];
  return dates.sort()[0] ?? null;
}

/**
 * Valeur quotidienne (clôture) de chaque compte, du premier jour d'activité à aujourd'hui.
 * Utilisé pour remplir l'historique (« valorisations ») ; les relevés intrajournaliers s'y ajoutent ensuite.
 */
export function historiqueQuotidien(d: Donnees, depuis?: string) {
  const premier = [...d.transactions.map((t) => t.date), ...d.ops.map((o) => o.date)].sort()[0];
  if (!premier) return [];
  const debut = depuis && depuis > premier ? depuis : premier;
  const out: { compteId: string; date: string; valeurEur: number; investiEur: number; apportPerso: number | null; apportTotal: number | null }[] = [];
  const debuts = new Map(d.comptes.map((c) => [c.id, debutCompte(d, c.id)]));
  const fin = new Date().toISOString().slice(0, 10);
  for (let x = new Date(`${debut}T00:00:00Z`); x.toISOString().slice(0, 10) <= fin; x.setUTCDate(x.getUTCDate() + 1)) {
    const dj = x.toISOString().slice(0, 10);
    for (const b of bilan(d, jour(dj))) {
      const db = debuts.get(b.compte.id);
      if (!db || dj < db) continue;
      if (b.compte.dateCloture && dj > b.compte.dateCloture) continue;
      out.push({ compteId: b.compte.id, date: dj, valeurEur: b.totalEur, investiEur: b.investiEur, apportPerso: b.apportPerso, apportTotal: b.apportTotal });
    }
  }
  return out;
}
