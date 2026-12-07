/** Version du site (package.json) et journal des versions (CHANGELOG.md, lu au démarrage). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import pkg from '../package.json';

export const VERSION: string = pkg.version;

export type Version = { version: string; date: string; changements: string[] };

let cache: Version[] | null = null;

/** Sections « ## [x.y.z] — AAAA-MM-JJ » suivies de lignes « - … ». */
export function journalVersions(): Version[] {
  if (cache) return cache;
  let texte = '';
  try { texte = readFileSync(join(process.cwd(), 'CHANGELOG.md'), 'utf8'); } catch { return (cache = []); }
  const out: Version[] = [];
  for (const ligne of texte.split(/\r?\n/)) {
    const v = /^##\s*\[([^\]]+)\]\s*[—-]\s*(\S+)/.exec(ligne);
    if (v) { out.push({ version: v[1], date: v[2], changements: [] }); continue; }
    const c = /^\s*-\s+(.*)$/.exec(ligne);
    if (c && out.length) out.at(-1)!.changements.push(c[1]);
  }
  return (cache = out);
}

/** Les n derniers changements, toutes versions confondues (les plus récents d'abord). */
export const derniersChangements = (n = 3) =>
  journalVersions().flatMap((v) => v.changements.map((texte) => ({ version: v.version, texte }))).slice(0, n);
