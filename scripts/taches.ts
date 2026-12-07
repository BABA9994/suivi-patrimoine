/**
 * Tâches de nuit (lancées par la collecte, ou à la main : npm run taches) :
 * historique des cours et des taux, valeur quotidienne des comptes, rétention, veille AMF et Yahoo,
 * nettoyage du journal (2 ans), base de localisation des IP (1 fois par mois).
 */
import { lt } from 'drizzle-orm';
import { completerHistoriqueCours, calculerHistoriqueValorisations, compacter, reglage } from '../lib/collecte';
import { veilleAmf, veilleDividendesDivisions } from '../lib/veille';
import { getDb, schema } from '../lib/db';
import { mettreAJourGeo } from './geo-maj';

export async function tachesDeNuit() {
  const etapes: [string, () => Promise<unknown>][] = [
    ['historique des cours', completerHistoriqueCours],
    ['veille dividendes et divisions', veilleDividendesDivisions],
    ['valorisations', () => calculerHistoriqueValorisations(false)],
    ['rétention', compacter],
    ['veille AMF', () => veilleAmf(30)],
    ['nettoyage du journal', async () => {
      const db = await getDb();
      await db.delete(schema.journal).where(lt(schema.journal.instant, new Date(Date.now() - 730 * 86400_000)));
    }],
    ['localisation des IP', async () => {
      const mois = new Date().toISOString().slice(0, 7);
      if ((await reglage<string>('geo_mois')) !== mois) { await mettreAJourGeo(); await reglage('geo_mois', mois); }
    }],
  ];
  const bilan: Record<string, string> = {};
  for (const [nom, f] of etapes) {
    try { await f(); bilan[nom] = 'ok'; } catch (e) { bilan[nom] = `erreur : ${e}`; console.error(`Tâche « ${nom} » en échec :`, e); }
  }
  await reglage('taches_nuit_bilan', { instant: new Date().toISOString(), ...bilan });
  console.log(`${new Date().toISOString()} Tâches de nuit terminées`, bilan);
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/taches.ts')) {
  try { process.loadEnvFile('.env'); } catch { /* environnement du conteneur */ }
  tachesDeNuit().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
}
