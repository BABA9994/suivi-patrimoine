/**
 * Veille automatique sur les titres détenus — sans avoir à télécharger de document :
 * 1. Annonces officielles des sociétés (AMF, « info-financière », données publiques gratuites) :
 *    augmentation de capital, droits préférentiels (DPS), BSA, attribution gratuite, offre publique, division…
 *    → une carte « Actions à faire » avec le lien vers le communiqué.
 * 2. Dividendes et divisions (Yahoo Finance) :
 *    → une division est appliquée automatiquement aux quantités ; un dividende est ajouté comme « estimé (brut) »
 *      dans le compte espèces, en attendant le relevé réel.
 * Seuls des codes ISIN et des symboles boursiers publics sont envoyés.
 */
import { and, eq, gte, lte } from 'drizzle-orm';
import { getDb, schema } from './db';
import { yahoo } from './cours';
import { chargerDonnees, positions, taux } from './valorisation';

const AMF = 'https://www.info-financiere.gouv.fr/api/explore/v2.1/catalog/datasets/flux-amf-new-prod/records';

/** Mots-clés d'une annonce qui demande (ou peut demander) une décision de l'actionnaire. */
const A_FAIRE = /augmentation de capital|droits? pr[ée]f[ée]rentiels?|\bDPS\b|\bBSA\b|bons? de souscription|attribution gratuite|offre publique|\bOPA\b|\bOPE\b|\bOPRA\b|offre de rachat|dividende (?:payable )?en actions|option (?:pour le )?paiement du dividende|retrait obligatoire|radiation|regroupement|division (?:du )?(?:nominal|de l'action)|scission|souscription/i;
const INFO = /dividende|coupon|r[ée]sultats? annuels?|assembl[ée]e g[ée]n[ée]rale/i;

const ajouterJours = (d: Date, n: number) => new Date(+d + n * 86400_000);
const iso = (d: Date) => d.toISOString().slice(0, 10);

export async function veilleAmf(joursEnArriere = 30) {
  const db = await getDb();
  const d = await chargerDonnees();
  const isins = [...new Set(positions(d).filter((p) => /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(p.isin) && ['action', 'droit'].includes(p.type)).map((p) => p.isin))];
  const depuis = iso(ajouterJours(new Date(), -joursEnArriere));
  let nouvelles = 0;
  for (const isin of isins) {
    const q = new URLSearchParams({
      where: `identificationsociete_iso_cd_isi="${isin}" and informationdeposee_inf_dat_emt >= date'${depuis}'`,
      order_by: 'informationdeposee_inf_dat_emt desc', limit: '50',
    });
    try {
      const r = await fetch(`${AMF}?${q}`, { signal: AbortSignal.timeout(20_000) });
      if (!r.ok) continue;
      const j = await r.json();
      for (const a of j.results ?? []) {
        const titre: string = a.informationdeposee_inf_tit_inf ?? '';
        const nature = A_FAIRE.test(titre) ? 'a_faire' : INFO.test(titre) ? 'info' : null;
        if (!nature) continue;
        const nom = d.instruments.get(isin)?.nom ?? a.identificationsociete_iso_nom_soc ?? isin;
        const res = await db.insert(schema.actions).values({
          id: `amf:${a.uin_idt_uin}`, source: 'amf', isin, nature,
          titre: `${nom} — ${titre}`.slice(0, 300),
          detail: nature === 'a_faire'
            ? "Annonce officielle pouvant demander une réponse (droits à exercer ou vendre, offre…). Vérifiez dans votre espace bancaire, rubrique des opérations sur titres : la date limite de la banque est en général 1 à 2 jours avant la date officielle."
            : 'Information de la société.',
          dateEvenement: String(a.informationdeposee_inf_dat_emt ?? '').slice(0, 10) || null,
          lien: a.url_de_recuperation ?? null,
        }).onConflictDoNothing().returning();
        nouvelles += res.length;
      }
    } catch (e) {
      console.error(`AMF ${isin} :`, e);
    }
  }
  console.log(`${new Date().toISOString()} Veille AMF : ${isins.length} titres, ${nouvelles} nouvelle(s) annonce(s)`);
  return nouvelles;
}

export async function veilleDividendesDivisions() {
  const db = await getDb();
  const d = await chargerDonnees();
  const comptesBourse = new Set(d.comptes.filter((c) => ['pea', 'pea_pme', 'cto'].includes(c.type)).map((c) => c.id));
  const pos = positions(d).filter((p) => p.ticker && ['action', 'etf'].includes(p.type) && comptesBourse.has(p.compteId));
  let divisions = 0, dividendes = 0;
  for (const p of pos) {
    let r;
    try { r = await yahoo(p.ticker!, { plage: '3mo', intervalle: '1d' }); } catch { continue; }
    // Divisions postérieures à l'entrée en portefeuille et pas encore enregistrées
    for (const s of r.divisions) {
      const date = iso(new Date(s.t));
      if (date <= p.dateEntree) continue;
      const deja = await db.select({ id: schema.operationsTitres.id }).from(schema.operationsTitres).where(and(
        eq(schema.operationsTitres.compteId, p.compteId), eq(schema.operationsTitres.isin, p.isin), eq(schema.operationsTitres.type, 'split'),
        gte(schema.operationsTitres.date, iso(ajouterJours(new Date(s.t), -5))), lte(schema.operationsTitres.date, iso(ajouterJours(new Date(s.t), 5)))));
      if (deja.length) continue;
      const qAvant = positions(d, s.t - 86400_000, p.compteId).find((x) => x.isin === p.isin)?.quantite ?? 0;
      if (!qAvant) continue;
      const delta = qAvant * (s.num / s.den - 1);
      await db.insert(schema.operationsTitres).values({
        id: `auto-split-${p.compteId}-${p.isin}-${date}`, compteId: p.compteId, date, type: 'split', isin: p.isin, nom: p.nom,
        quantite: delta, source: 'yahoo', notes: `Division ${s.num}:${s.den} appliquée automatiquement`,
      }).onConflictDoNothing();
      await db.insert(schema.actions).values({
        id: `yahoo:split:${p.isin}:${date}`, source: 'yahoo', isin: p.isin, nature: 'info', dateEvenement: date,
        titre: `${p.nom} — division ${s.num} pour ${s.den}`, detail: `Quantité ajustée automatiquement (${qAvant} → ${qAvant + delta}).`,
      }).onConflictDoNothing();
      divisions++;
    }
    // Dividendes (date de détachement) : ajout estimé si aucun dividende réel n'est déjà enregistré autour de cette date
    for (const v of r.dividendes) {
      const date = iso(new Date(v.t));
      if (date < p.dateEntree) continue;
      const q = positions(d, v.t - 86400_000, p.compteId).find((x) => x.isin === p.isin)?.quantite ?? 0;
      if (q <= 0) continue;
      const deja = await db.select({ id: schema.transactions.id }).from(schema.transactions).where(and(
        eq(schema.transactions.compteId, p.compteId), eq(schema.transactions.isin, p.isin), eq(schema.transactions.type, 'dividende'),
        gte(schema.transactions.date, iso(ajouterJours(new Date(v.t), -10))), lte(schema.transactions.date, iso(ajouterJours(new Date(v.t), 45)))));
      if (deja.length) continue;
      const fx = taux(d, r.devise === 'GBp' ? 'GBP' : r.devise, v.t) ?? 1;
      const brut = Math.round((q * v.montant / fx / (r.devise === 'GBp' ? 100 : 1)) * 100) / 100;
      if (brut < 0.01) continue;
      await db.insert(schema.transactions).values({
        id: `auto-div-${p.compteId}-${p.isin}-${date}`, compteId: p.compteId, date, montant: brut, devise: 'EUR', montantEur: brut,
        type: 'dividende', libelle: `Dividende estimé ${p.nom} (brut)`, libelleBrut: `${q} × ${v.montant} ${r.devise}`,
        isin: p.isin, source: 'yahoo', estime: true,
      }).onConflictDoNothing();
      dividendes++;
    }
  }
  console.log(`${new Date().toISOString()} Veille Yahoo : ${divisions} division(s), ${dividendes} dividende(s) estimé(s)`);
  return { divisions, dividendes };
}
