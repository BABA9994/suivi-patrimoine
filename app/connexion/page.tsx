// Page de connexion volontairement nue : aucun nom, aucun logo, aucun indice sur le contenu du site.
export const dynamic = 'force-dynamic';

export default async function Connexion({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  const { erreur } = await searchParams;
  return (
    <div className="connexion">
      <form method="post" action="/api/connexion" autoComplete="on">
        <input name="utilisateur" aria-label="Identifiant" autoComplete="username" required autoFocus />
        <input name="mot_de_passe" type="password" aria-label="Mot de passe" autoComplete="current-password" required />
        <button type="submit">→</button>
        {erreur ? <small className="negatif">✕</small> : null}
      </form>
    </div>
  );
}
