'use server';
/** Actions des formulaires (exécutées sur le serveur ; le proxy a déjà vérifié la session). */
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { getDb, schema } from '@/lib/db';
import { COOKIE, lireSession } from '@/lib/session';
import { calculerHistoriqueValorisations } from '@/lib/collecte';
import { veilleAmf, veilleDividendesDivisions } from '@/lib/veille';
import { etatDocument } from '@/lib/documents';
import { chargerDonnees, taux } from '@/lib/valorisation';

// Double vérification : une action serveur peut être appelée directement, on revérifie la session.
async function exigerSession() {
  const s = await lireSession((await cookies()).get(COOKIE)?.value);
  if (!s) redirect('/connexion');
}
const texte = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

export async function changerStatutAction(f: FormData) {
  await exigerSession();
  const db = await getDb();
  const statut = texte(f, 'statut');
  if (!['nouveau', 'vu', 'fait', 'ignore'].includes(statut)) return;
  await db.update(schema.actions).set({ statut }).where(eq(schema.actions.id, texte(f, 'id')));
  revalidatePath('/', 'layout');
}

export async function ajouterAction(f: FormData) {
  await exigerSession();
  const db = await getDb();
  const titre = texte(f, 'titre');
  if (!titre) return;
  await db.insert(schema.actions).values({
    id: `manuel:${Date.now()}`, source: 'manuel', nature: 'a_faire', titre, detail: texte(f, 'detail'),
    echeance: texte(f, 'echeance') || null, dateEvenement: new Date().toISOString().slice(0, 10),
  });
  revalidatePath('/', 'layout');
}

export async function lancerVeille() {
  await exigerSession();
  await veilleDividendesDivisions();
  await veilleAmf(60);
  revalidatePath('/', 'layout');
}

export async function documentRecu(f: FormData) {
  await exigerSession();
  const db = await getDb();
  const id = texte(f, 'id');
  const [doc] = await db.select().from(schema.documentsAttendus).where(eq(schema.documentsAttendus.id, id));
  if (!doc) return;
  const e = etatDocument(doc);
  const periode = texte(f, 'periode') || e.aRecuperer.at(-1);
  if (!periode) return;
  await db.update(schema.documentsAttendus).set({ dernierRecu: periode }).where(eq(schema.documentsAttendus.id, id));
  revalidatePath('/', 'layout');
}

export async function ajouterTransaction(f: FormData) {
  await exigerSession();
  const db = await getDb();
  const compteId = texte(f, 'compte');
  const date = texte(f, 'date');
  const montant = Number(texte(f, 'montant').replace(',', '.').replace(/\s/g, ''));
  if (!compteId || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(montant) || !montant) redirect('/saisie?erreur=1');
  const [compte] = await db.select().from(schema.comptes).where(eq(schema.comptes.id, compteId));
  if (!compte) redirect('/saisie?erreur=1');
  const d = await chargerDonnees();
  const fx = compte.devise === 'EUR' ? 1 : taux(d, compte.devise, Date.parse(`${date}T12:00:00Z`)) ?? 1;
  await db.insert(schema.transactions).values({
    id: `manuel-${compteId}-${date}-${Date.now()}`, compteId, date, montant, devise: compte.devise,
    montantEur: Math.round((montant / fx) * 100) / 100, tauxEur: compte.devise === 'EUR' ? null : fx,
    type: texte(f, 'type') || 'autre', categorie: texte(f, 'categorie'), libelle: texte(f, 'libelle') || 'Saisie manuelle',
    source: 'manuel', saisieManuelle: true,
  });
  await calculerHistoriqueValorisations(Date.now() - Date.parse(date) > 9 * 86400_000);
  revalidatePath('/', 'layout');
  redirect('/saisie?ok=1');
}

export async function supprimerTransaction(f: FormData) {
  await exigerSession();
  const db = await getDb();
  const id = texte(f, 'id');
  const [t] = await db.select().from(schema.transactions).where(eq(schema.transactions.id, id));
  if (!t?.saisieManuelle) return; // seules les saisies manuelles se suppriment ici
  await db.delete(schema.transactions).where(eq(schema.transactions.id, id));
  await calculerHistoriqueValorisations(true);
  revalidatePath('/', 'layout');
}

export async function ajouterRevenu(f: FormData) {
  await exigerSession();
  const db = await getDb();
  const montant = Number(texte(f, 'montant').replace(',', '.').replace(/\s/g, ''));
  const jour = Number(texte(f, 'jour'));
  if (!texte(f, 'libelle') || !Number.isFinite(montant) || !(jour >= 1 && jour <= 31)) redirect('/saisie?erreur=1');
  await db.insert(schema.revenusReguliers).values({
    libelle: texte(f, 'libelle'), compteId: texte(f, 'compte'), montant, devise: texte(f, 'devise') || 'EUR',
    jourDuMois: jour, type: texte(f, 'type') || 'salaire', depuis: texte(f, 'depuis') || null,
  });
  revalidatePath('/', 'layout');
}

export async function basculerRevenu(f: FormData) {
  await exigerSession();
  const db = await getDb();
  const id = Number(texte(f, 'id'));
  const [r] = await db.select().from(schema.revenusReguliers).where(eq(schema.revenusReguliers.id, id));
  if (r) await db.update(schema.revenusReguliers).set({ actif: !r.actif }).where(eq(schema.revenusReguliers.id, id));
  revalidatePath('/', 'layout');
}
