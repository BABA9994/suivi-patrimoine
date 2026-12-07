/**
 * Charge (ou recharge) la base à partir d'un dossier de fichiers normalisés (format décrit dans docs/format-donnees.md) :
 *   npm run importer -- <dossier>        (défaut : DOSSIER_DONNEES ou ./exemple)
 * Fichiers lus s'ils existent : comptes.csv, instruments.csv, transactions*.csv, operations_titres.csv,
 * valeurs_parts.csv, revenus_reguliers.csv, documents_attendus.csv, taux_bce.csv.
 * Remplace entièrement les comptes, transactions et opérations importés (les saisies manuelles faites sur le site sont conservées),
 * puis recalcule l'historique des valorisations.
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { eq, sql } from 'drizzle-orm';
import { getDb, schema } from '../lib/db';
import { migrate } from '../lib/db/migrate';
import { lireCsv } from '../lib/csv';

try { process.loadEnvFile('.env'); } catch { /* environnement du conteneur */ }

const dossier = process.argv[2] ?? process.env.DOSSIER_DONNEES ?? 'exemple';
const lire = (f: string) => (existsSync(join(dossier, f)) ? lireCsv(readFileSync(join(dossier, f), 'utf8')) : null);
const num = (s: string | undefined) => (s == null || s === '' ? null : Number(s));
const bool = (s: string | undefined) => s === '1' || s?.toLowerCase() === 'true' || s?.toLowerCase() === 'oui';
const vide = (s: string | undefined) => (s ? s : null);

async function main() {
  await migrate();
  const db = await getDb();
  console.log(`Import depuis ${dossier}`);

  const comptes = lire('comptes.csv');
  if (!comptes) throw new Error('comptes.csv manquant');
  const ordreTypes = ['courant', 'carte_credit', 'livret', 'pea', 'pea_pme', 'cto', 'assurance_vie', 'pee', 'percol', 'externe'];

  await db.transaction(async (tx) => {
    // Vider ce qui vient de l'import (on garde les saisies manuelles, les cours, le journal, les bannis)
    await tx.delete(schema.transactions).where(eq(schema.transactions.saisieManuelle, false));
    await tx.delete(schema.operationsTitres).where(sql`${schema.operationsTitres.source} <> 'manuel'`);
    await tx.delete(schema.valeursParts);

    for (const c of comptes) {
      const v = {
        id: c.id, nom: c.nom, institution: c.institution ?? '', type: c.type, devise: c.devise || 'EUR',
        dateOuverture: vide(c.date_ouverture), dateCloture: vide(c.date_cloture), dansPatrimoine: c.dans_patrimoine === '' ? true : bool(c.dans_patrimoine),
        notes: c.notes ?? '', ordre: (ordreTypes.indexOf(c.type) + 1) * 10 || 100,
      };
      await tx.insert(schema.comptes).values(v).onConflictDoUpdate({ target: schema.comptes.id, set: v });
    }

    for (const i of lire('instruments.csv') ?? []) {
      const v = { isin: i.isin, nom: i.nom, type: i.type, devise: i.devise || 'EUR', tickerYahoo: vide(i.ticker_yahoo), place: i.place ?? '', proxyTicker: vide(i.proxy_ticker), notes: i.notes ?? '' };
      await tx.insert(schema.instruments).values(v).onConflictDoUpdate({ target: schema.instruments.isin, set: v });
    }

    const fichiersTx = readdirSync(dossier).filter((f) => /^transactions.*\.csv$/.test(f)).sort();
    let nTx = 0;
    for (const f of fichiersTx) {
      const lignes = lire(f)!;
      const valeurs = lignes.map((t) => ({
        id: t.id, compteId: t.compte_id, date: t.date, dateValeur: vide(t.date_valeur), montant: Number(t.montant), devise: t.devise || 'EUR',
        montantEur: Number(t.montant_eur || t.montant), tauxEur: num(t.taux_eur), type: t.type, categorie: t.categorie ?? '',
        libelle: t.libelle || t.libelle_brut || '', libelleBrut: t.libelle_brut ?? '', contrepartieCompteId: vide(t.contrepartie_compte_id),
        groupeTransfert: vide(t.groupe_transfert), isin: vide(t.isin), source: t.source ?? '', sourceLigne: t.source_ligne ?? '', estime: bool(t.estime),
      }));
      for (let i = 0; i < valeurs.length; i += 500) await tx.insert(schema.transactions).values(valeurs.slice(i, i + 500)).onConflictDoNothing();
      nTx += valeurs.length;
    }

    const ops = lire('operations_titres.csv') ?? [];
    // Instruments cités mais absents d'instruments.csv : créés au minimum
    for (const o of ops) await tx.insert(schema.instruments).values({ isin: o.isin, nom: o.nom || o.isin, type: 'action' }).onConflictDoNothing();
    const vOps = ops.map((o) => ({
      id: o.id, compteId: o.compte_id, date: o.date, type: o.type, isin: o.isin, nom: o.nom ?? '', quantite: Number(o.quantite),
      prixUnitaire: num(o.prix_unitaire), devisePrix: o.devise_prix || 'EUR', montantBrutEur: num(o.montant_brut_eur), fraisEur: num(o.frais_eur),
      montantNetEur: num(o.montant_net_eur), tauxEur: num(o.taux_eur), source: o.source ?? '', notes: o.notes ?? '',
    }));
    for (let i = 0; i < vOps.length; i += 500) await tx.insert(schema.operationsTitres).values(vOps.slice(i, i + 500)).onConflictDoNothing();

    const vps = (lire('valeurs_parts.csv') ?? []).map((v) => ({ isin: v.isin_ou_code || v.isin, date: v.date, valeur: Number(v.valeur), source: v.source ?? '' }));
    for (let i = 0; i < vps.length; i += 500) await tx.insert(schema.valeursParts).values(vps.slice(i, i + 500)).onConflictDoNothing();

    for (const r of lire('revenus_reguliers.csv') ?? []) {
      await tx.insert(schema.revenusReguliers).values({ libelle: r.libelle, compteId: r.compte_id, montant: Number(r.montant), devise: r.devise || 'EUR',
        jourDuMois: Number(r.jour_du_mois), type: r.type || 'salaire', actif: r.actif === '' ? true : bool(r.actif), depuis: vide(r.depuis), notes: r.notes ?? '' });
    }
    for (const doc of lire('documents_attendus.csv') ?? []) {
      const v = { id: doc.id, compteId: vide(doc.compte_id), libelle: doc.libelle, frequence: doc.frequence, regle: doc.regle, conseil: doc.conseil ?? '',
        dernierRecu: vide(doc.dernier_recu), actif: doc.actif === '' ? true : bool(doc.actif), ordre: Number(doc.ordre || 100) };
      await tx.insert(schema.documentsAttendus).values(v).onConflictDoUpdate({ target: schema.documentsAttendus.id, set: v });
    }
    console.log(`${comptes.length} comptes, ${nTx} transactions, ${vOps.length} opérations sur titres, ${vps.length} valeurs de parts`);
  });

  // Taux BCE fournis avec les données (évite de les retélécharger)
  const taux = lire('taux_bce.csv');
  if (taux?.length) {
    const lignes = taux.map((t) => ({ symbole: `FX:${t.devise}`, instant: new Date(`${t.date}T15:00:00Z`), valeur: Number(t.taux), devise: t.devise, resolution: 'jour', source: 'bce' }));
    for (let i = 0; i < lignes.length; i += 500) await db.insert(schema.cours).values(lignes.slice(i, i + 500)).onConflictDoNothing();
    console.log(`${lignes.length} taux de change`);
  }

  if (!process.argv.includes('--sans-cours')) {
    const { completerHistoriqueCours, calculerHistoriqueValorisations } = await import('../lib/collecte');
    await completerHistoriqueCours();
    await calculerHistoriqueValorisations(true);
  }
  console.log('Import terminé');
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
