import { asc, desc, eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { TYPES_TX } from '@/components/TableauTransactions';
import { dateCourte, euros } from '@/lib/format';
import { ajouterTransaction, supprimerTransaction, ajouterRevenu, basculerRevenu } from '../operations';

export const dynamic = 'force-dynamic';

export default async function Saisie({ searchParams }: { searchParams: Promise<{ ok?: string; erreur?: string }> }) {
  const { ok, erreur } = await searchParams;
  const db = await getDb();
  const comptes = (await db.select().from(schema.comptes).orderBy(asc(schema.comptes.ordre))).filter((c) => c.type !== 'externe' && !c.dateCloture);
  const manuelles = await db.select().from(schema.transactions).where(eq(schema.transactions.saisieManuelle, true)).orderBy(desc(schema.transactions.date)).limit(50);
  const revenus = await db.select().from(schema.revenusReguliers).orderBy(asc(schema.revenusReguliers.id));
  const categories = (await db.selectDistinct({ c: schema.transactions.categorie }).from(schema.transactions)).map((x) => x.c).filter(Boolean).sort();
  const noms = new Map(comptes.map((c) => [c.id, c.nom]));
  const aujourdhui = new Date().toISOString().slice(0, 10);

  return (
    <>
      <h1>Saisie</h1>
      {ok && <div className="message">Opération enregistrée.</div>}
      {erreur && <div className="message erreur">Saisie incomplète ou invalide.</div>}

      <section className="carte">
        <h2>Ajouter une opération</h2>
        <p className="discret">Montant négatif pour une sortie, positif pour une entrée, dans la devise du compte. Pour un virement entre deux de vos comptes, saisissez les deux côtés avec le type « Virement interne ».</p>
        <form className="ligne" action={ajouterTransaction}>
          <label>Compte<select name="compte" required>{comptes.map((c) => <option key={c.id} value={c.id}>{c.nom} ({c.devise})</option>)}</select></label>
          <label>Date<input name="date" type="date" defaultValue={aujourdhui} required /></label>
          <label>Montant<input name="montant" inputMode="decimal" required size={10} placeholder="-12,50" /></label>
          <label>Type<select name="type" defaultValue="depense">{Object.entries(TYPES_TX).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Catégorie<input name="categorie" list="categories" size={14} /></label>
          <datalist id="categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
          <label style={{ flex: 1 }}>Libellé<input name="libelle" /></label>
          <button type="submit">Enregistrer</button>
        </form>
      </section>

      <section className="carte bloc">
        <h2>Revenus réguliers</h2>
        <p className="discret">Utilisés pour annoncer le prochain versement sur l&apos;accueil.</p>
        {revenus.length > 0 && (
          <div className="tableau-conteneur">
            <table>
              <thead><tr><th>Libellé</th><th>Compte</th><th className="n">Montant</th><th>Jour du mois</th><th>État</th><th /></tr></thead>
              <tbody>
                {revenus.map((r) => (
                  <tr key={r.id} className={r.actif ? undefined : 'estime'}>
                    <td>{r.libelle}</td><td>{noms.get(r.compteId) ?? r.compteId}</td>
                    <td className="n">{Number(r.montant).toLocaleString('fr-CA', { style: 'currency', currency: r.devise })}</td>
                    <td>le {r.jourDuMois}</td><td>{r.actif ? <span className="badge bon">actif</span> : <span className="badge neutre">arrêté</span>}</td>
                    <td><form action={basculerRevenu}><input type="hidden" name="id" value={r.id} /><button className="secondaire petit" type="submit">{r.actif ? 'Arrêter' : 'Réactiver'}</button></form></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <form className="ligne bloc" action={ajouterRevenu}>
          <label style={{ flex: 1 }}>Libellé<input name="libelle" required placeholder="Salaire" /></label>
          <label>Compte<select name="compte">{comptes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}</select></label>
          <label>Montant net<input name="montant" inputMode="decimal" required size={9} /></label>
          <label>Devise<select name="devise"><option>EUR</option><option>CAD</option></select></label>
          <label>Jour<input name="jour" type="number" min={1} max={31} required style={{ width: '4.5rem' }} /></label>
          <button type="submit">Ajouter</button>
        </form>
      </section>

      <section className="carte bloc">
        <h2>Dernières saisies manuelles</h2>
        {manuelles.length ? (
          <div className="tableau-conteneur">
            <table>
              <thead><tr><th>Date</th><th>Compte</th><th>Libellé</th><th>Type</th><th className="n">Montant</th><th /></tr></thead>
              <tbody>
                {manuelles.map((t) => (
                  <tr key={t.id}>
                    <td>{dateCourte(t.date)}</td><td>{noms.get(t.compteId) ?? t.compteId}</td><td>{t.libelle}</td><td>{TYPES_TX[t.type] ?? t.type}</td>
                    <td className="n">{t.devise === 'EUR' ? euros(Number(t.montant)) : Number(t.montant).toLocaleString('fr-CA', { style: 'currency', currency: t.devise })}</td>
                    <td><form action={supprimerTransaction}><input type="hidden" name="id" value={t.id} /><button className="secondaire petit" type="submit">Supprimer</button></form></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="discret">Aucune.</p>}
      </section>
    </>
  );
}
