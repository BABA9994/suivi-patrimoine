import Link from 'next/link';
import { and, asc, desc, eq, gte, ilike, inArray, like, lte, or, sql, type SQL } from 'drizzle-orm';
import { DEBUT_SUIVI } from '@/lib/lecture';
import { comptesDeFamille, libellePeriode, lireFiltre, nomFamille } from '@/lib/filtre';
import TableauTransactions, { TYPES_TX } from '@/components/TableauTransactions';
import { getDb, schema } from '@/lib/db';

export const dynamic = 'force-dynamic';
const PAR_PAGE = 200;

type Filtres = { compte?: string; type?: string; categorie?: string; mois?: string; q?: string; page?: string; du?: string; au?: string; f?: string };

export default async function Transactions({ searchParams }: { searchParams: Promise<Filtres> }) {
  const f = await searchParams;
  const db = await getDb();
  const t = schema.transactions;
  const filtre = lireFiltre(f);
  const tousComptes = await db.select().from(schema.comptes).orderBy(asc(schema.comptes.ordre));
  const famille = comptesDeFamille(tousComptes, filtre.famille);
  // Rien avant le début du suivi (relevés absents)
  const conds: SQL[] = [gte(t.date, filtre.du && filtre.du > DEBUT_SUIVI ? filtre.du : DEBUT_SUIVI)];
  if (filtre.au) conds.push(lte(t.date, filtre.au));
  if (famille && !f.compte) conds.push(inArray(t.compteId, famille));
  if (f.compte) conds.push(eq(t.compteId, f.compte));
  if (f.type) conds.push(eq(t.type, f.type));
  if (f.categorie) conds.push(eq(t.categorie, f.categorie));
  if (f.mois && /^\d{4}(-\d{2})?$/.test(f.mois)) conds.push(like(sql`${t.date}::text`, `${f.mois}%`));
  if (f.q) conds.push(or(ilike(t.libelle, `%${f.q}%`), ilike(t.libelleBrut, `%${f.q}%`))!);
  const where = conds.length ? and(...conds) : undefined;
  const page = Math.max(1, Number(f.page) || 1);
  const comptes = tousComptes;
  const [lignes, [{ n, somme }], categories] = await Promise.all([
    db.select().from(t).where(where).orderBy(desc(t.date), desc(t.id)).limit(PAR_PAGE).offset((page - 1) * PAR_PAGE),
    db.select({ n: sql<number>`count(*)::int`, somme: sql<number>`coalesce(sum(${t.montantEur}),0)::float8` }).from(t).where(where),
    db.selectDistinct({ c: t.categorie }).from(t).where(sql`${t.categorie} <> ''`).orderBy(t.categorie),
  ]);
  const pages = Math.ceil(n / PAR_PAGE);
  const lien = (p: number) => `/transactions?${new URLSearchParams({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), page: String(p) })}`;

  return (
    <>
      <h1>Transactions</h1>
      {(filtre.du || filtre.au || famille) && (
        <div className="message">
          Filtre : {libellePeriode(filtre)}{famille && !f.compte ? ` · ${nomFamille(filtre.famille)}` : ''}
          {' '}<Link href={`/transactions?${new URLSearchParams(Object.fromEntries(Object.entries(f).filter(([k, v]) => v && !['du', 'au', 'f', 'page'].includes(k))))}`}>✕ retirer</Link>
        </div>
      )}
      <section className="carte">
        <form className="ligne" method="get">
          <label>Compte
            <select name="compte" defaultValue={f.compte ?? ''}>
              <option value="">Tous</option>
              {comptes.filter((c) => c.type !== 'externe').map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
            </select>
          </label>
          <label>Type
            <select name="type" defaultValue={f.type ?? ''}>
              <option value="">Tous</option>
              {Object.entries(TYPES_TX).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label>Catégorie
            <select name="categorie" defaultValue={f.categorie ?? ''}>
              <option value="">Toutes</option>
              {categories.map((c) => <option key={c.c} value={c.c}>{c.c}</option>)}
            </select>
          </label>
          <label>Mois (AAAA-MM)<input name="mois" defaultValue={f.mois ?? ''} placeholder="2026-11" size={8} /></label>
          <label>Recherche<input name="q" defaultValue={f.q ?? ''} placeholder="libellé" /></label>
          {filtre.du && <input type="hidden" name="du" value={filtre.du} />}
          {filtre.au && <input type="hidden" name="au" value={filtre.au} />}
          {filtre.famille && <input type="hidden" name="f" value={filtre.famille} />}
          <button type="submit">Filtrer</button>
          <Link href="/transactions" className="bouton secondaire">Effacer</Link>
        </form>
        <p className="discret" style={{ marginTop: '.8rem' }}>{n} opération(s) — somme {sum(somme)}</p>
        <TableauTransactions lignes={lignes} comptes={comptes} sansCompte={!!f.compte} />
        {pages > 1 && (
          <p className="periodes" style={{ marginTop: '.8rem' }}>
            {Array.from({ length: pages }, (_, i) => i + 1).map((p) => <Link key={p} href={lien(p)} className={p === page ? 'actif' : undefined}>{p}</Link>)}
          </p>
        )}
      </section>
    </>
  );
}

const sum = (v: number) => v.toLocaleString('fr-CA', { style: 'currency', currency: 'EUR' }) + ' (en euros)';
