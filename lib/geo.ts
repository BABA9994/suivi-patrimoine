/**
 * Localisation des adresses IP avec la base libre « IP to City Lite » de DB-IP (https://db-ip.com, licence CC BY 4.0),
 * téléchargée chaque mois sur le serveur (scripts/geo-maj.ts) : aucune requête vers un service extérieur par visite.
 *
 * Règle d'accès (variable GEO_AUTORISE) : liste séparée par des virgules de « PAYS » ou « PAYS:Région »,
 * ex. « CA:Quebec » (défaut) ou « CA:Quebec,CA:Ontario,FR ». « * » désactive le filtre.
 * Sans base de localisation, tout est refusé en production (sauf adresses locales) : on ne laisse jamais passer par défaut.
 */
import { existsSync, statSync } from 'node:fs';
import { estLocale } from './reseau';

export type Lieu = { pays: string; region: string; ville: string };
type Lecteur = { get(ip: string): any };

const FICHIER = () => process.env.GEO_BASE ?? '.data/geo/dbip-city-lite.mmdb';
const g = globalThis as unknown as { __geo?: { lecteur: Lecteur | null; mtime: number; cache: Map<string, Lieu> } };

async function lecteur(): Promise<Lecteur | null> {
  const f = FICHIER();
  const mtime = existsSync(f) ? statSync(f).mtimeMs : 0;
  if (g.__geo && g.__geo.mtime === mtime) return g.__geo.lecteur;
  let l: Lecteur | null = null;
  if (mtime) {
    const maxmind = await import('maxmind');
    l = await maxmind.default.open(f);
  }
  g.__geo = { lecteur: l, mtime, cache: new Map() };
  return l;
}

export async function localiser(ip: string): Promise<Lieu> {
  if (estLocale(ip)) return { pays: 'LOCAL', region: '', ville: '' };
  const l = await lecteur();
  const cache = g.__geo!.cache;
  const deja = cache.get(ip);
  if (deja) return deja;
  let lieu: Lieu = { pays: '', region: '', ville: '' };
  try {
    const r = l?.get(ip);
    if (r) lieu = {
      pays: r.country?.iso_code ?? '',
      region: r.subdivisions?.[0]?.names?.en ?? r.subdivisions?.[0]?.names?.fr ?? '',
      ville: r.city?.names?.en ?? r.city?.names?.fr ?? '',
    };
  } catch { /* adresse invalide */ }
  if (cache.size > 5000) cache.clear();
  cache.set(ip, lieu);
  return lieu;
}

/** Règles d'accès lues depuis GEO_AUTORISE. */
function regles() {
  return (process.env.GEO_AUTORISE ?? 'CA:Quebec').split(',').map((s) => s.trim()).filter(Boolean);
}

export async function geoAutorise(ip: string, lieu: Lieu): Promise<boolean> {
  if (lieu.pays === 'LOCAL') return true;
  const r = regles();
  if (r.includes('*')) return true;
  if (!(await lecteur())) return process.env.NODE_ENV !== 'production';
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return r.some((regle) => {
    const [pays, region] = regle.split(':');
    if (norm(pays) !== norm(lieu.pays)) return false;
    return !region || norm(region) === norm(lieu.region);
  });
}

/** Drapeau emoji d'un code pays ISO (« CA » → 🇨🇦). */
export function drapeau(pays: string) {
  if (!/^[A-Z]{2}$/.test(pays)) return pays === 'LOCAL' ? '🖥️' : '🏳️';
  return String.fromCodePoint(...[...pays].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}
