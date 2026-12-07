/**
 * Adresse IP du visiteur.
 * En production le site est derrière un Caddy (proxy inverse) qui écrit l'adresse réelle dans X-Forwarded-For :
 * on ne fait confiance à cet en-tête que si CONFIANCE_PROXY=1 (sinon n'importe qui pourrait s'inventer une adresse).
 * On prend la DERNIÈRE adresse de la liste : c'est celle ajoutée par notre propre proxy.
 */
export function ipClient(headers: Headers): string {
  if (process.env.CONFIANCE_PROXY === '1') {
    const xff = headers.get('x-forwarded-for');
    if (xff) {
      const parts = xff.split(',').map((s) => s.trim()).filter(Boolean);
      if (parts.length) return normaliser(parts[parts.length - 1]);
    }
  }
  return 'local';
}

function normaliser(ip: string) {
  return ip.startsWith('::ffff:') ? ip.slice(7) : ip;
}

/** Adresse du poste local ou d'un réseau privé (développement, vérifications internes du conteneur). */
export function estLocale(ip: string) {
  if (ip === 'local' || ip === '::1' || ip === '127.0.0.1') return true;
  if (/^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)) return true;
  if (/^f[cd][0-9a-f]{2}:/i.test(ip) || /^fe80:/i.test(ip)) return true;
  return false;
}
