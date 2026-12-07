/**
 * Génère l'empreinte (argon2id, encodée en base64) d'un mot de passe pour ADMIN_MOT_DE_PASSE_HASH, sans jamais l'écrire en clair.
 *   npm run mdp                              → demande le mot de passe au clavier
 *   echo 'secret' | npm run mdp -- --stdin   → le lit sur l'entrée standard
 */
import { hash } from '@node-rs/argon2';
import { createInterface } from 'node:readline';

async function lireMotDePasse() {
  if (process.argv.includes('--stdin')) {
    let s = '';
    for await (const c of process.stdin) s += c;
    return s.replace(/\r?\n$/, '');
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise<string>((ok) => rl.question('Nouveau mot de passe : ', (r) => { rl.close(); ok(r); }));
}

const mdp = await lireMotDePasse();
if (mdp.length < 12) { console.error('Mot de passe trop court (12 caractères minimum).'); process.exit(1); }
const empreinte = await hash(mdp, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 });
// Encodée en base64 : aucun « $ » à échapper dans le fichier .env.
console.log(Buffer.from(empreinte).toString('base64'));
