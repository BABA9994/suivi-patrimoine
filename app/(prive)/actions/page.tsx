import { asc, desc, sql } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { dateCourte } from '@/lib/format';
import { changerStatutAction, ajouterAction, lancerVeille } from '../operations';

export const dynamic = 'force-dynamic';

const STATUTS: Record<string, [string, string]> = { nouveau: ['nouveau', 'critique'], vu: ['vu', 'alerte'], fait: ['fait', 'bon'], ignore: ['ignoré', 'neutre'] };
const SOURCES: Record<string, string> = { amf: 'Annonce officielle (AMF)', yahoo: 'Dividendes et divisions', manuel: 'Ajout manuel' };

export default async function Actions() {
  const db = await getDb();
  const a = schema.actions;
  const toutes = await db.select().from(a).orderBy(
    sql`case ${a.statut} when 'nouveau' then 0 when 'vu' then 1 else 2 end`,
    sql`case ${a.nature} when 'a_faire' then 0 else 1 end`,
    desc(a.dateEvenement), asc(a.titre),
  ).limit(300);
  const ouvertes = toutes.filter((x) => x.statut === 'nouveau' || x.statut === 'vu');
  const closes = toutes.filter((x) => !(x.statut === 'nouveau' || x.statut === 'vu'));

  const Carte = ({ x }: { x: (typeof toutes)[number] }) => {
    const [lib, cls] = STATUTS[x.statut] ?? ['?', 'neutre'];
    return (
      <div className="carte" style={{ marginTop: '.75rem' }}>
        <div style={{ display: 'flex', gap: '.5rem', alignItems: 'baseline', flexWrap: 'wrap' }}>
          <span className={`badge ${x.nature === 'a_faire' ? 'grave' : 'neutre'}`}>{x.nature === 'a_faire' ? 'à faire' : 'info'}</span>
          <span className={`badge ${cls}`}>{lib}</span>
          <b style={{ flex: 1 }}>{x.titre}</b>
          <small className="discret">{dateCourte(x.dateEvenement)}{x.echeance ? ` · échéance ${dateCourte(x.echeance)}` : ''}</small>
        </div>
        {x.detail && <p style={{ marginTop: '.4rem' }}>{x.detail}</p>}
        <div style={{ display: 'flex', gap: '.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <small className="discret">{SOURCES[x.source] ?? x.source}{x.isin ? ` · ${x.isin}` : ''}</small>
          {x.lien && <a href={x.lien} target="_blank" rel="noreferrer noopener">Lire l&apos;annonce ↗</a>}
          <span style={{ flex: 1 }} />
          {(['vu', 'fait', 'ignore', 'nouveau'] as const).filter((s) => s !== x.statut).map((s) => (
            <form key={s} action={changerStatutAction}>
              <input type="hidden" name="id" value={x.id} /><input type="hidden" name="statut" value={s} />
              <button className="secondaire petit" type="submit">{s === 'nouveau' ? 'Rouvrir' : s === 'vu' ? 'Vu' : s === 'fait' ? 'Fait' : 'Ignorer'}</button>
            </form>
          ))}
        </div>
      </div>
    );
  };

  return (
    <>
      <h1>Actions à faire</h1>
      <p className="discret">
        Détection automatique chaque nuit, sans document à télécharger : annonces officielles des sociétés dont vous détenez des titres
        (augmentations de capital, droits préférentiels, offres publiques, divisions…) et dividendes ou divisions relevés sur Yahoo Finance.
        Une division est appliquée d&apos;elle-même aux quantités ; un dividende est ajouté comme « estimé » en attendant le relevé.
      </p>
      <form action={lancerVeille}><button className="secondaire" type="submit">Vérifier maintenant</button></form>
      <h2 className="bloc">En cours ({ouvertes.length})</h2>
      {ouvertes.length ? ouvertes.map((x) => <Carte key={x.id} x={x} />) : <p className="discret">Rien en attente.</p>}

      <section className="carte bloc">
        <h2>Ajouter un rappel</h2>
        <form className="ligne" action={ajouterAction}>
          <label style={{ flex: 1 }}>Titre<input name="titre" required /></label>
          <label>Échéance<input name="echeance" type="date" /></label>
          <label style={{ flex: 2 }}>Détail<input name="detail" /></label>
          <button type="submit">Ajouter</button>
        </form>
      </section>

      {closes.length > 0 && (
        <details className="bloc"><summary>Traitées ou ignorées ({closes.length})</summary>{closes.map((x) => <Carte key={x.id} x={x} />)}</details>
      )}
    </>
  );
}
