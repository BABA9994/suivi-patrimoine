import { asc } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { etatDocument } from '@/lib/documents';
import { dateCourte } from '@/lib/format';
import { documentRecu } from '../operations';

export const dynamic = 'force-dynamic';

const FREQ: Record<string, string> = { mensuel: 'mensuel', trimestriel: 'trimestriel', semestriel: 'semestriel', annuel: 'annuel', evenement: 'à chaque opération' };

export default async function Documents() {
  const db = await getDb();
  const docs = await db.select().from(schema.documentsAttendus).orderBy(asc(schema.documentsAttendus.ordre));
  const comptes = new Map((await db.select().from(schema.comptes)).map((c) => [c.id, c.nom]));
  const lignes = docs.filter((d) => d.actif).map((d) => ({ d, e: etatDocument(d) }));
  const aFaire = lignes.filter((x) => x.e.aRecuperer.length);
  const prochains = lignes.filter((x) => x.e.prochaine).sort((a, b) => a.e.prochaine!.dispo.localeCompare(b.e.prochaine!.dispo));

  return (
    <>
      <h1>Documents à récupérer</h1>
      <p className="discret">
        Chaque relevé a sa fréquence et sa date habituelle de mise à disposition. Quand un document est récupéré et ajouté aux données,
        cliquez « Reçu » : le compteur passe à la période suivante.
      </p>
      <div className="grille">
        <div className="carte"><div className="discret">À récupérer maintenant</div><div style={{ fontSize: '1.6rem', fontWeight: 650 }}>{aFaire.length}</div></div>
        <div className="carte"><div className="discret">Prochain document disponible</div>
          <div style={{ fontSize: '1.1rem', fontWeight: 600 }}>{prochains[0] ? dateCourte(prochains[0].e.prochaine!.dispo) : '—'}</div>
          <small className="discret">{prochains[0]?.d.libelle}</small>
        </div>
      </div>
      <section className="carte bloc">
        <div className="tableau-conteneur">
          <table>
            <thead><tr><th>Document</th><th>Compte</th><th>Fréquence</th><th>Dernier reçu</th><th>État</th><th>Prochain</th><th /></tr></thead>
            <tbody>
              {lignes.map(({ d, e }) => (
                <tr key={d.id}>
                  <td>{d.libelle}{d.conseil && <><br /><small className="discret">{d.conseil}</small></>}</td>
                  <td>{d.compteId ? comptes.get(d.compteId) ?? d.compteId : 'Tous'}</td>
                  <td>{FREQ[d.frequence] ?? d.frequence}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{dateCourte(d.dernierRecu)}</td>
                  <td>{e.aRecuperer.length
                    ? <span className="badge grave">{e.aRecuperer.length} à récupérer</span>
                    : <span className="badge bon">à jour</span>}
                    {e.aRecuperer.length > 0 && <><br /><small className="discret">période{e.aRecuperer.length > 1 ? 's' : ''} : {e.aRecuperer.map((p) => dateCourte(p)).join(', ')}</small></>}
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>{e.prochaine ? <>dispo. le {dateCourte(e.prochaine.dispo)}</> : '—'}</td>
                  <td>{e.aRecuperer.length > 0 && (
                    <form action={documentRecu}><input type="hidden" name="id" value={d.id} /><button className="petit" type="submit">Reçu</button></form>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
