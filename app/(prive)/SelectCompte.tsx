'use client';
/** Liste déroulante « Compte » de l'accueil : affiche la courbe d'un compte précis depuis son ouverture. */
import { useRouter } from 'next/navigation';

export default function SelectCompte({ valeur, options, tous }: { valeur: string; options: { id: string; nom: string; href: string }[]; tous: string }) {
  const router = useRouter();
  return (
    <select aria-label="Compte" value={valeur} style={{ padding: '.1rem .4rem', fontSize: '.8rem', borderRadius: 999 }}
      onChange={(e) => router.push(e.target.value ? options.find((o) => o.id === e.target.value)!.href : tous, { scroll: false })}>
      <option value="">Un compte précis…</option>
      {options.map((o) => <option key={o.id} value={o.id}>{o.nom}</option>)}
    </select>
  );
}
