import Link from 'next/link';
import { and, desc, eq, gte, inArray, ne, sql, type SQL } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { drapeau } from '@/lib/geo';
import { dateHeure } from '@/lib/format';
import { ECHECS_MAX } from '@/lib/securite';

export const dynamic = 'force-dynamic';

const EVT: Record<string, [string, string]> = {
  page: ['page vue', 'neutre'], connexion_ok: ['connexion réussie', 'bon'], connexion_echec: ['échec de connexion', 'alerte'],
  bloque_geo: ['refusé (hors zone)', 'grave'], bloque_banni: ['refusé (banni)', 'critique'], bannissement: ['bannissement', 'critique'], deconnexion: ['déconnexion', 'neutre'],
};
const FILTRES = [
  ['', 'Tout'], ['connexions', 'Connexions'], ['refus', 'Refus et bannissements'], ['pages', 'Pages vues'], ['etranger', 'Hors Canada'],
] as const;

export default async function Journal({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const { f = '' } = await searchParams;
  const db = await getDb();
  const j = schema.journal;
  const conds: SQL[] = [];
  if (f === 'connexions') conds.push(inArray(j.evenement, ['connexion_ok', 'connexion_echec', 'deconnexion']));
  if (f === 'refus') conds.push(inArray(j.evenement, ['bloque_geo', 'bloque_banni', 'bannissement']));
  if (f === 'pages') conds.push(eq(j.evenement, 'page'));
  if (f === 'etranger') conds.push(and(ne(j.pays, 'CA'), ne(j.pays, 'LOCAL'))!);
  const lignes = await db.select().from(j).where(conds.length ? and(...conds) : undefined).orderBy(desc(j.id)).limit(500);
  const depuis30 = new Date(Date.now() - 30 * 86400_000);
  const stats = await db.select({ e: j.evenement, n: sql<number>`count(*)::int` }).from(j).where(gte(j.instant, depuis30)).groupBy(j.evenement);
  const s = Object.fromEntries(stats.map((x) => [x.e, x.n]));
  const bannis = await db.select().from(schema.bannis).orderBy(desc(schema.bannis.depuis));
  const echecs = await db.select().from(schema.echecs).orderBy(desc(schema.echecs.dernier)).limit(20);
  const derniereOk = await db.select().from(j).where(eq(j.evenement, 'connexion_ok')).orderBy(desc(j.id)).limit(1);

  const lieu = (x: { pays: string; region: string; ville: string }) =>
    x.pays === 'LOCAL' ? 'Réseau local' : [x.ville, x.region, x.pays].filter(Boolean).join(', ') || 'inconnu';
  const etranger = (pays: string) => pays !== 'CA' && pays !== 'LOCAL';

  return (
    <>
      <h1>Journal des accès</h1>
      <div className="grille">
        <div className="carte"><div className="discret">Connexions réussies (30 j)</div><div style={{ fontSize: '1.6rem', fontWeight: 650 }}>{s.connexion_ok ?? 0}</div>
          {derniereOk[0] && <small className="discret">dernière : {dateHeure(derniereOk[0].instant)} — {drapeau(derniereOk[0].pays)} {lieu(derniereOk[0])}</small>}</div>
        <div className="carte"><div className="discret">Échecs de connexion (30 j)</div><div style={{ fontSize: '1.6rem', fontWeight: 650 }}>{s.connexion_echec ?? 0}</div>
          <small className="discret">bannissement à vie après {ECHECS_MAX} échecs consécutifs</small></div>
        <div className="carte"><div className="discret">Accès refusés (30 j)</div><div style={{ fontSize: '1.6rem', fontWeight: 650 }}>{(s.bloque_geo ?? 0) + (s.bloque_banni ?? 0)}</div>
          <small className="discret">hors zone : {s.bloque_geo ?? 0} · bannis : {s.bloque_banni ?? 0}</small></div>
        <div className="carte"><div className="discret">Adresses bannies</div><div style={{ fontSize: '1.6rem', fontWeight: 650 }}>{bannis.length}</div>
          <small className="discret">déblocage uniquement sur le serveur : <code>patrimoine-debloquer</code></small></div>
      </div>

      <section className="carte bloc">
        <div className="periodes" style={{ marginBottom: '.8rem' }}>
          {FILTRES.map(([k, v]) => <Link key={k} href={k ? `/journal?f=${k}` : '/journal'} className={k === f ? 'actif' : undefined}>{v}</Link>)}
        </div>
        <p className="discret" style={{ fontSize: '.8rem' }}>Les lignes en rouge viennent d&apos;une adresse située hors du Canada. 500 dernières lignes.</p>
        <div className="tableau-conteneur">
          <table>
            <thead><tr><th>Date</th><th>Événement</th><th>Adresse IP</th><th>Lieu</th><th>Page</th><th>Navigateur</th></tr></thead>
            <tbody>
              {lignes.map((x) => {
                const [lib, cls] = EVT[x.evenement] ?? [x.evenement, 'neutre'];
                return (
                  <tr key={x.id} className={etranger(x.pays) ? 'etranger' : undefined}>
                    <td style={{ whiteSpace: 'nowrap' }}>{dateHeure(x.instant)}</td>
                    <td><span className={`badge ${cls}`}>{lib}</span></td>
                    <td><code>{x.ip}</code></td>
                    <td style={{ whiteSpace: 'nowrap' }}><span aria-hidden>{drapeau(x.pays)}</span> {lieu(x)}</td>
                    <td>{x.chemin}</td>
                    <td><small title={x.agent}>{x.agent.slice(0, 60)}</small></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {(bannis.length > 0 || echecs.length > 0) && (
        <div className="grille-2 bloc">
          <section className="carte">
            <h2>Adresses bannies</h2>
            {bannis.length ? (
              <table><thead><tr><th>Adresse</th><th>Pays</th><th>Depuis</th><th>Raison</th></tr></thead>
                <tbody>{bannis.map((b) => <tr key={b.ip} className={etranger(b.pays) ? 'etranger' : undefined}><td><code>{b.ip}</code></td><td>{drapeau(b.pays)} {b.pays}</td><td>{dateHeure(b.depuis)}</td><td>{b.raison}</td></tr>)}</tbody>
              </table>
            ) : <p className="discret">Aucune.</p>}
          </section>
          <section className="carte">
            <h2>Échecs en cours</h2>
            {echecs.length ? (
              <table><thead><tr><th>Adresse</th><th className="n">Échecs</th><th>Dernier</th></tr></thead>
                <tbody>{echecs.map((e) => <tr key={e.ip}><td><code>{e.ip}</code></td><td className="n">{e.nombre} / {ECHECS_MAX}</td><td>{dateHeure(e.dernier)}</td></tr>)}</tbody>
              </table>
            ) : <p className="discret">Aucun.</p>}
          </section>
        </div>
      )}

      <p className="discret bloc" style={{ fontSize: '.75rem' }}>
        Localisation des adresses : <a href="https://db-ip.com" rel="noreferrer noopener">IP Geolocation by DB-IP</a> (licence CC BY 4.0), base téléchargée chaque mois sur le serveur.
      </p>
    </>
  );
}
