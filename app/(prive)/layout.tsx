import Link from 'next/link';
import { compteurs } from '@/lib/lecture';
import Menu from './Menu';
import { VERSION, derniersChangements } from '@/lib/version';

export const dynamic = 'force-dynamic';

export default async function LayoutPrive({ children }: { children: React.ReactNode }) {
  const n = await compteurs();
  return (
    <>
      <header className="entete">
        <Link href="/" className="marque">Patrimoine</Link>
        <Menu actions={n.actions} documents={n.documents} />
        <form method="post" action="/api/deconnexion"><button className="secondaire petit" type="submit">Déconnexion</button></form>
      </header>
      <main>{children}</main>
      <footer className="pied">
        <div>
          <Link href="/changelog">Version {VERSION}</Link>
          <span className="discret"> · <Link href="/changelog">journal des versions</Link></span>
        </div>
        <ul aria-label="Derniers changements">
          {derniersChangements(3).map((c, i) => <li key={i}><span className="badge neutre">{c.version}</span> {c.texte}</li>)}
        </ul>
      </footer>
    </>
  );
}
