// Schéma de la base : un seul utilisateur, données purement informatives (le site n'agit jamais sur les comptes).
import {
  pgTable, text, integer, boolean, date, timestamp, numeric, doublePrecision, serial, bigserial, index, primaryKey, jsonb,
} from 'drizzle-orm/pg-core';

const montant = (nom: string) => numeric(nom, { precision: 16, scale: 4, mode: 'number' });

/** Comptes suivis (courant, livret, PEA, CTO, assurance vie, PEE, carte de crédit…). */
export const comptes = pgTable('comptes', {
  id: text('id').primaryKey(),
  nom: text('nom').notNull(),
  institution: text('institution').notNull().default(''),
  type: text('type').notNull(), // courant | livret | pea | pea_pme | cto | assurance_vie | pee | percol | carte_credit | externe
  devise: text('devise').notNull().default('EUR'),
  dateOuverture: date('date_ouverture'),
  dateCloture: date('date_cloture'),
  dansPatrimoine: boolean('dans_patrimoine').notNull().default(true),
  ordre: integer('ordre').notNull().default(100),
  couleur: text('couleur'),
  notes: text('notes').notNull().default(''),
});

/** Mouvements d'argent (espèces). Montant signé du point de vue du compte. */
export const transactions = pgTable('transactions', {
  id: text('id').primaryKey(),
  compteId: text('compte_id').notNull().references(() => comptes.id),
  date: date('date').notNull(),
  dateValeur: date('date_valeur'),
  montant: montant('montant').notNull(),
  devise: text('devise').notNull(),
  montantEur: montant('montant_eur').notNull(),
  tauxEur: doublePrecision('taux_eur'),
  type: text('type').notNull(),
  categorie: text('categorie').notNull().default(''),
  libelle: text('libelle').notNull(),
  libelleBrut: text('libelle_brut').notNull().default(''),
  contrepartieCompteId: text('contrepartie_compte_id'),
  groupeTransfert: text('groupe_transfert'),
  isin: text('isin'),
  source: text('source').notNull().default(''),
  sourceLigne: text('source_ligne').notNull().default(''),
  estime: boolean('estime').notNull().default(false),
  saisieManuelle: boolean('saisie_manuelle').notNull().default(false),
  creeLe: timestamp('cree_le', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('transactions_compte_date').on(t.compteId, t.date),
  index('transactions_date').on(t.date),
  index('transactions_groupe').on(t.groupeTransfert),
]);

/** Titres et fonds (actions, ETF, FCPE, unités de compte, fonds euros, droits). */
export const instruments = pgTable('instruments', {
  isin: text('isin').primaryKey(), // ISIN, ou code interne pour un fonds sans ISIN
  nom: text('nom').notNull(),
  type: text('type').notNull(),
  devise: text('devise').notNull().default('EUR'),
  tickerYahoo: text('ticker_yahoo'),
  place: text('place').notNull().default(''),
  proxyTicker: text('proxy_ticker'), // fonds sans cours public : cours d'un autre titre servant d'estimation
  notes: text('notes').notNull().default(''),
});

/** Mouvements de titres / parts (quantité signée). */
export const operationsTitres = pgTable('operations_titres', {
  id: text('id').primaryKey(),
  compteId: text('compte_id').notNull().references(() => comptes.id),
  date: date('date').notNull(),
  type: text('type').notNull(), // achat | vente | transfert_entrant | split | ost | souscription | rachat | reinvestissement | frais_parts
  isin: text('isin').notNull().references(() => instruments.isin),
  nom: text('nom').notNull().default(''),
  quantite: numeric('quantite', { precision: 20, scale: 6, mode: 'number' }).notNull(),
  prixUnitaire: doublePrecision('prix_unitaire'),
  devisePrix: text('devise_prix').notNull().default('EUR'),
  montantBrutEur: montant('montant_brut_eur'),
  fraisEur: montant('frais_eur'),
  montantNetEur: montant('montant_net_eur'),
  tauxEur: doublePrecision('taux_eur'),
  source: text('source').notNull().default(''),
  notes: text('notes').notNull().default(''),
}, (t) => [index('ops_titres_compte_isin').on(t.compteId, t.isin, t.date)]);

/** Valeurs de part connues (relevés) des fonds sans cours public : sert à caler les estimations. */
export const valeursParts = pgTable('valeurs_parts', {
  isin: text('isin').notNull(),
  date: date('date').notNull(),
  valeur: doublePrecision('valeur').notNull(),
  source: text('source').notNull().default(''),
}, (t) => [primaryKey({ columns: [t.isin, t.date] })]);

/** Cours des titres (Yahoo) et taux de change, à résolution décroissante avec l'âge (voir lib/retention.ts). */
export const cours = pgTable('cours', {
  symbole: text('symbole').notNull(), // ticker Yahoo, ou « FX:CAD » (unités de devise pour 1 EUR)
  instant: timestamp('instant', { withTimezone: true }).notNull(),
  valeur: doublePrecision('valeur').notNull(),
  devise: text('devise').notNull().default(''),
  resolution: text('resolution').notNull(), // 30min | heure | jour | semaine | mois
  source: text('source').notNull().default(''),
}, (t) => [primaryKey({ columns: [t.symbole, t.instant] }), index('cours_symbole_res').on(t.symbole, t.resolution, t.instant)]);

/** Valeur du patrimoine par compte dans le temps (pour les graphiques), même rétention que les cours. */
export const valorisations = pgTable('valorisations', {
  compteId: text('compte_id').notNull(),
  instant: timestamp('instant', { withTimezone: true }).notNull(),
  valeurEur: doublePrecision('valeur_eur').notNull(),
  investiEur: doublePrecision('investi_eur'),
  // Épargne salariale : argent versé de votre poche, et total versé (avec abondement, participation, intéressement)
  apportPersoEur: doublePrecision('apport_perso_eur'),
  apportTotalEur: doublePrecision('apport_total_eur'),
  resolution: text('resolution').notNull(),
}, (t) => [primaryKey({ columns: [t.compteId, t.instant] })]);

/** Revenus réguliers configurés (salaires…), pour l'affichage des prochains versements et les prévisions. */
export const revenusReguliers = pgTable('revenus_reguliers', {
  id: serial('id').primaryKey(),
  libelle: text('libelle').notNull(),
  compteId: text('compte_id').notNull().references(() => comptes.id),
  montant: montant('montant').notNull(),
  devise: text('devise').notNull().default('EUR'),
  jourDuMois: integer('jour_du_mois').notNull(),
  type: text('type').notNull().default('salaire'),
  actif: boolean('actif').notNull().default(true),
  depuis: date('depuis'),
  notes: text('notes').notNull().default(''),
});

/** Documents à récupérer régulièrement (relevés…) : fréquence et date de disponibilité, pour le compteur de l'accueil. */
export const documentsAttendus = pgTable('documents_attendus', {
  id: text('id').primaryKey(),
  compteId: text('compte_id'),
  libelle: text('libelle').notNull(),
  frequence: text('frequence').notNull(), // mensuel | trimestriel | annuel | evenement
  regle: text('regle').notNull(), // ex. « dernier_jour_ouvre+2 », « jour:22+1 », « 31/03 »
  conseil: text('conseil').notNull().default(''),
  dernierRecu: date('dernier_recu'),
  actif: boolean('actif').notNull().default(true),
  ordre: integer('ordre').notNull().default(100),
});

/** Actions à faire détectées automatiquement (annonces AMF, dividendes, divisions) ou ajoutées à la main. */
export const actions = pgTable('actions', {
  id: text('id').primaryKey(), // source + identifiant de l'annonce (évite les doublons)
  source: text('source').notNull(), // amf | yahoo | manuel
  isin: text('isin'),
  titre: text('titre').notNull(),
  detail: text('detail').notNull().default(''),
  nature: text('nature').notNull().default('info'), // a_faire | info
  dateEvenement: date('date_evenement'),
  echeance: date('echeance'),
  lien: text('lien'),
  statut: text('statut').notNull().default('nouveau'), // nouveau | vu | fait | ignore
  creeLe: timestamp('cree_le', { withTimezone: true }).notNull().defaultNow(),
});

/** Journal de toutes les requêtes et tentatives de connexion. */
export const journal = pgTable('journal', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  instant: timestamp('instant', { withTimezone: true }).notNull().defaultNow(),
  ip: text('ip').notNull(),
  pays: text('pays').notNull().default(''),
  region: text('region').notNull().default(''),
  ville: text('ville').notNull().default(''),
  evenement: text('evenement').notNull(), // page | connexion_ok | connexion_echec | bloque_geo | bloque_banni | bannissement | deconnexion
  chemin: text('chemin').notNull().default(''),
  agent: text('agent').notNull().default(''),
}, (t) => [index('journal_instant').on(t.instant), index('journal_ip').on(t.ip)]);

/** Adresses bannies (à vie : seule la commande serveur « patrimoine-debloquer » les retire). */
export const bannis = pgTable('bannis', {
  ip: text('ip').primaryKey(),
  depuis: timestamp('depuis', { withTimezone: true }).notNull().defaultNow(),
  raison: text('raison').notNull().default(''),
  pays: text('pays').notNull().default(''),
});

/** Échecs de connexion consécutifs par adresse (remis à zéro après une connexion réussie). */
export const echecs = pgTable('echecs', {
  ip: text('ip').primaryKey(),
  nombre: integer('nombre').notNull().default(0),
  dernier: timestamp('dernier', { withTimezone: true }).notNull().defaultNow(),
});

/** Réglages et états divers (dernière collecte, etc.). */
export const reglages = pgTable('reglages', {
  cle: text('cle').primaryKey(),
  valeur: jsonb('valeur').notNull(),
  majLe: timestamp('maj_le', { withTimezone: true }).notNull().defaultNow(),
});
