'use client';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';

const LIENS = [
  ['/', 'Accueil'], ['/comptes', 'Comptes'], ['/placements', 'Placements'], ['/flux', 'Entrées et sorties'],
  ['/transactions', 'Transactions'], ['/actions', 'Actions à faire'], ['/documents', 'Documents'], ['/saisie', 'Saisie'], ['/journal', 'Journal'],
] as const;
// Pages qui reprennent le filtre posé sur la courbe (dates et type de compte)
const AVEC_FILTRE = new Set(['/', '/flux', '/transactions']);

export default function Menu({ actions, documents }: { actions: number; documents: number }) {
  const p = usePathname();
  const sp = useSearchParams();
  const filtre = new URLSearchParams();
  for (const k of ['du', 'au', 'f']) { const v = sp.get(k); if (v) filtre.set(k, v); }
  const actif = filtre.has('du') || filtre.has('au');
  return (
    <nav>
      {LIENS.map(([href, libelle]) => {
        const courant = href === '/' ? p === '/' : p.startsWith(href);
        const n = href === '/actions' ? actions : href === '/documents' ? documents : 0;
        const cible = actif && AVEC_FILTRE.has(href) ? `${href}?${filtre}` : href;
        return (
          <Link key={href} href={cible} className={courant ? 'actif' : undefined}>
            {libelle}{n > 0 && <span className="pastille" aria-label={`${n} en attente`}>{n}</span>}
          </Link>
        );
      })}
      {actif && (
        <span className="badge alerte" style={{ alignSelf: 'center', marginLeft: '.4rem' }} title="Période choisie sur la courbe, reprise par Accueil, Entrées et sorties et Transactions">
          Période {sp.get('du')} → {sp.get('au')}{' '}
          <Link href={p} style={{ color: 'inherit' }} aria-label="Retirer le filtre">✕</Link>
        </span>
      )}
    </nav>
  );
}
