/**
 * Liste ou retire les adresses bannies (commande serveur « patrimoine-debloquer »).
 *   npx tsx scripts/debloquer.ts            → liste des adresses bannies
 *   npx tsx scripts/debloquer.ts <ip>       → débloque cette adresse
 *   npx tsx scripts/debloquer.ts --tout     → débloque tout
 */
import { eq } from 'drizzle-orm';
import { getDb, schema } from '../lib/db';

try { process.loadEnvFile('.env'); } catch { /* environnement du conteneur */ }
const db = await getDb();
const arg = process.argv[2];
if (!arg) {
  const b = await db.select().from(schema.bannis);
  if (!b.length) console.log('Aucune adresse bannie.');
  for (const x of b) console.log(`${x.ip}\t${x.pays || '?'}\t${x.depuis.toISOString()}\t${x.raison}`);
} else if (arg === '--tout') {
  await db.delete(schema.bannis);
  await db.delete(schema.echecs);
  console.log('Toutes les adresses sont débloquées.');
} else {
  await db.delete(schema.bannis).where(eq(schema.bannis.ip, arg));
  await db.delete(schema.echecs).where(eq(schema.echecs.ip, arg));
  console.log(`${arg} débloquée.`);
}
process.exit(0);
