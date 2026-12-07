/**
 * Porte d'entrée de TOUTES les requêtes (pages, API, fichiers) :
 * 1. adresse bannie → 404 vide ;
 * 2. adresse hors de la zone autorisée (GEO_AUTORISE, Québec par défaut) → 404 vide ;
 *    une réponse vide et banale : rien n'indique qu'un site existe ici ;
 * 3. sinon : sans session valide, seules la page de connexion et la vérification de santé répondent.
 * Toutes les pages vues et tous les refus sont écrits dans le journal (page « Journal » du site).
 */
import { NextResponse, type NextRequest } from 'next/server';
import { ipClient } from './lib/reseau';
import { localiser, geoAutorise } from './lib/geo';
import { estBanni, journaliser } from './lib/securite';
import { COOKIE, lireSession } from './lib/session';

const PUBLIC = ['/connexion', '/api/connexion', '/api/sante'];
const rien = () => new NextResponse(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });

export async function proxy(req: NextRequest) {
  const ip = ipClient(req.headers);
  const lieu = await localiser(ip);
  const chemin = req.nextUrl.pathname;
  const agent = req.headers.get('user-agent') ?? '';
  const estPage = req.method === 'GET' && !chemin.startsWith('/_next/') && !chemin.startsWith('/api/')
    && (req.headers.get('sec-fetch-dest') === 'document' || (req.headers.get('accept') ?? '').includes('text/html'));

  if (await estBanni(ip)) {
    await journaliser({ ip, lieu, evenement: 'bloque_banni', chemin, agent });
    return rien();
  }
  if (!(await geoAutorise(ip, lieu))) {
    await journaliser({ ip, lieu, evenement: 'bloque_geo', chemin, agent });
    return rien();
  }

  if (estPage) await journaliser({ ip, lieu, evenement: 'page', chemin, agent });

  if (PUBLIC.includes(chemin) || chemin.startsWith('/_next/') || chemin === '/favicon.ico' || chemin === '/icon.svg') {
    return NextResponse.next();
  }
  const session = await lireSession(req.cookies.get(COOKIE)?.value);
  if (!session) {
    if (chemin.startsWith('/api/')) return new NextResponse(null, { status: 401 });
    return NextResponse.redirect(new URL('/connexion', req.url));
  }
  return NextResponse.next();
}

export const config = {
  // Toutes les requêtes, y compris les fichiers statiques.
  matcher: '/:path*',
};
