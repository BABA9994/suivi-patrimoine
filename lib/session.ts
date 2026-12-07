/**
 * Session : cookie signé (JWT HS256) avec SESSION_SECRET. Identifiant et empreinte du mot de passe dans le .env :
 * ADMIN_UTILISATEUR, ADMIN_MOT_DE_PASSE_HASH (argon2id, générer avec « npm run mdp »).
 */
import { SignJWT, jwtVerify } from 'jose';
import { timingSafeEqual } from 'node:crypto';

export const COOKIE = 'sp_session';
const DUREE_JOURS = Number(process.env.SESSION_JOURS ?? 30);

function cle() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) {
    if (process.env.NODE_ENV === 'production') throw new Error('SESSION_SECRET manquant ou trop court');
    return new TextEncoder().encode('developpement-uniquement-pas-pour-la-production-0000');
  }
  return new TextEncoder().encode(s);
}

export async function creerSession(utilisateur: string) {
  return new SignJWT({ u: utilisateur })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${DUREE_JOURS}d`)
    .sign(cle());
}

export async function lireSession(jeton: string | undefined | null) {
  if (!jeton) return null;
  try {
    const { payload } = await jwtVerify(jeton, cle(), { algorithms: ['HS256'] });
    return typeof payload.u === 'string' ? { utilisateur: payload.u } : null;
  } catch {
    return null;
  }
}

export function cookieSession(jeton: string) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${COOKIE}=${jeton}; Path=/; Max-Age=${DUREE_JOURS * 86400}; HttpOnly; SameSite=Strict${secure}`;
}
export const cookieEfface = () => `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict`;

export async function verifierIdentifiants(utilisateur: string, motDePasse: string) {
  const attendu = process.env.ADMIN_UTILISATEUR ?? '';
  // Empreinte encodée en base64 (sans « $ », que Next.js et Docker Compose interpréteraient) ; la forme brute « $argon2id$… » reste acceptée.
  const brut = (process.env.ADMIN_MOT_DE_PASSE_HASH ?? '').trim();
  const hash = brut.startsWith('$') ? brut : Buffer.from(brut, 'base64').toString('utf8');
  if (!attendu || !hash) return false;
  const a = Buffer.from(utilisateur.trim().toLowerCase()), b = Buffer.from(attendu.trim().toLowerCase());
  const okUtilisateur = a.length === b.length && timingSafeEqual(a, b);
  const { verify } = await import('@node-rs/argon2');
  const okMdp = await verify(hash, motDePasse).catch(() => false);
  return okUtilisateur && okMdp;
}
