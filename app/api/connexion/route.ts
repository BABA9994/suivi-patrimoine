/** Connexion : identifiant + mot de passe. Trop d'échecs depuis une adresse = bannissement à vie de cette adresse. */
import { ipClient } from '@/lib/reseau';
import { localiser } from '@/lib/geo';
import { enregistrerEchec, reinitialiserEchecs, journaliser, estBanni } from '@/lib/securite';
import { creerSession, cookieSession, verifierIdentifiants } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const ip = ipClient(req.headers);
  const lieu = await localiser(ip);
  const agent = req.headers.get('user-agent') ?? '';
  if (await estBanni(ip)) return new Response(null, { status: 404 });

  const form = await req.formData().catch(() => null);
  const utilisateur = String(form?.get('utilisateur') ?? '');
  const motDePasse = String(form?.get('mot_de_passe') ?? '');

  const ok = utilisateur && motDePasse && (await verifierIdentifiants(utilisateur, motDePasse));
  if (!ok) {
    await journaliser({ ip, lieu, evenement: 'connexion_echec', chemin: '/connexion', agent });
    const banni = await enregistrerEchec(ip, lieu);
    if (banni) return new Response(null, { status: 404 });
    return new Response(null, { status: 303, headers: { Location: '/connexion?erreur=1' } });
  }
  await reinitialiserEchecs(ip);
  await journaliser({ ip, lieu, evenement: 'connexion_ok', chemin: '/connexion', agent });
  const jeton = await creerSession(utilisateur.trim().toLowerCase());
  return new Response(null, { status: 303, headers: { Location: '/', 'Set-Cookie': cookieSession(jeton) } });
}
