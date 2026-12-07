import { ipClient } from '@/lib/reseau';
import { localiser } from '@/lib/geo';
import { journaliser } from '@/lib/securite';
import { cookieEfface } from '@/lib/session';

export async function POST(req: Request) {
  const ip = ipClient(req.headers);
  await journaliser({ ip, lieu: await localiser(ip), evenement: 'deconnexion', chemin: '/', agent: req.headers.get('user-agent') ?? '' });
  return new Response(null, { status: 303, headers: { Location: '/connexion', 'Set-Cookie': cookieEfface() } });
}
