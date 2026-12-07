/**
 * Processus de collecte (conteneur « collecte », tourne en permanence) :
 * - toutes les 30 min, du lundi au vendredi de 3 h à 17 h (heure de l'Est nord-américain = 9 h à 23 h à Paris, bourses de Paris et New York) :
 *   relevé des cours et des taux, valeur actuelle des comptes ;
 * - chaque nuit à 3 h 30 (heure de l'Est) : tâches de nuit (voir scripts/taches.ts).
 * Une erreur n'arrête jamais la boucle ; tout est écrit dans la sortie du conteneur.
 */
import { releveIntrajournalier, reglage } from '../lib/collecte';
import { tachesDeNuit } from './taches';

try { process.loadEnvFile('.env'); } catch { /* environnement du conteneur */ }

const heureLocale = () => {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto', hour: 'numeric', minute: 'numeric', weekday: 'short', hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return { h: Number(g('hour')) % 24, min: Number(g('minute')), jourSemaine: g('weekday'), date: `${g('year')}-${g('month')}-${g('day')}` };
};

async function tour() {
  const m = heureLocale();
  const ouvre = !['Sat', 'Sun'].includes(m.jourSemaine) && m.h >= 3 && m.h < 17;
  if (ouvre || process.argv.includes('--maintenant')) {
    try { await releveIntrajournalier(); } catch (e) { console.error('Relevé en échec :', e); }
  }
  const apres330 = m.h > 3 || (m.h === 3 && m.min >= 30);
  if (apres330 && (await reglage<string>('taches_nuit_date')) !== m.date) {
    await reglage('taches_nuit_date', m.date);
    try { await tachesDeNuit(); } catch (e) { console.error('Tâches de nuit en échec :', e); }
  }
}

async function boucle() {
  await tour();
  if (process.argv.includes('--une-fois')) process.exit(0);
  // Prochain multiple de 30 min (+ 2 min : laisse le temps aux cours de se mettre à jour)
  const attente = 30 * 60_000 - (Date.now() % (30 * 60_000)) + 2 * 60_000;
  setTimeout(boucle, attente);
}
boucle();
