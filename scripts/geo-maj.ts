/**
 * Télécharge la base libre de localisation des IP « IP to City Lite » de DB-IP (licence CC BY 4.0, https://db-ip.com),
 * publiée chaque mois. Le fichier n'est remplacé qu'une fois entièrement téléchargé et vérifié.
 */
import { createWriteStream, mkdirSync, renameSync, statSync, unlinkSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { Readable } from 'node:stream';

export async function mettreAJourGeo() {
  const cible = process.env.GEO_BASE ?? '.data/geo/dbip-city-lite.mmdb';
  mkdirSync(dirname(cible), { recursive: true });
  const mois = [0, 1].map((k) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - k); return d.toISOString().slice(0, 7); });
  for (const m of mois) {
    const r = await fetch(`https://download.db-ip.com/free/dbip-city-lite-${m}.mmdb.gz`, { signal: AbortSignal.timeout(300_000) });
    if (!r.ok || !r.body) continue;
    const tmp = `${cible}.tmp`;
    await pipeline(Readable.fromWeb(r.body as never), createGunzip(), createWriteStream(tmp));
    if (statSync(tmp).size < 10_000_000) { unlinkSync(tmp); throw new Error('fichier de localisation trop petit'); }
    const maxmind = await import('maxmind');
    await maxmind.default.open(tmp); // vérifie que le fichier est lisible
    if (existsSync(cible)) unlinkSync(cible);
    renameSync(tmp, cible);
    console.log(`${new Date().toISOString()} Base de localisation ${m} installée`);
    return m;
  }
  throw new Error('base de localisation introuvable');
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/geo-maj.ts')) {
  try { process.loadEnvFile('.env'); } catch { /* environnement du conteneur */ }
  mettreAJourGeo().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
}
