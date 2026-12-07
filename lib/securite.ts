/**
 * Bannissement à vie après trop d'échecs de connexion, et journal de toutes les visites.
 * Seule la commande du serveur « patrimoine-debloquer <ip> » (scripts/debloquer.ts) retire une adresse bannie.
 */
import { eq, sql } from 'drizzle-orm';
import { getDb, schema } from './db';
import type { Lieu } from './geo';

export const ECHECS_MAX = Number(process.env.ECHECS_MAX ?? 5);

export async function estBanni(ip: string) {
  const db = await getDb();
  const r = await db.select({ ip: schema.bannis.ip }).from(schema.bannis).where(eq(schema.bannis.ip, ip)).limit(1);
  return r.length > 0;
}

/** Enregistre un échec ; renvoie true si l'adresse vient d'être bannie. */
export async function enregistrerEchec(ip: string, lieu: Lieu) {
  const db = await getDb();
  const [r] = await db.insert(schema.echecs).values({ ip, nombre: 1 })
    .onConflictDoUpdate({ target: schema.echecs.ip, set: { nombre: sql`${schema.echecs.nombre} + 1`, dernier: new Date() } })
    .returning();
  if (r.nombre >= ECHECS_MAX) {
    await db.insert(schema.bannis).values({ ip, raison: `${r.nombre} échecs de connexion`, pays: lieu.pays }).onConflictDoNothing();
    await journaliser({ ip, lieu, evenement: 'bannissement', chemin: '/connexion', agent: '' });
    return true;
  }
  return false;
}

export async function reinitialiserEchecs(ip: string) {
  const db = await getDb();
  await db.delete(schema.echecs).where(eq(schema.echecs.ip, ip));
}

export type Evenement = 'page' | 'connexion_ok' | 'connexion_echec' | 'bloque_geo' | 'bloque_banni' | 'bannissement' | 'deconnexion';

export async function journaliser(e: { ip: string; lieu: Lieu; evenement: Evenement; chemin: string; agent: string }) {
  try {
    const db = await getDb();
    await db.insert(schema.journal).values({
      ip: e.ip, pays: e.lieu.pays, region: e.lieu.region, ville: e.lieu.ville,
      evenement: e.evenement, chemin: e.chemin.slice(0, 300), agent: e.agent.slice(0, 300),
    });
  } catch (err) {
    console.error('journal impossible', err);
  }
}
