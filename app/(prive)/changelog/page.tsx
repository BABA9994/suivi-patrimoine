import { VERSION, journalVersions } from '@/lib/version';
import { dateCourte } from '@/lib/format';

export default function PageChangelog() {
  const versions = journalVersions();
  return (
    <>
      <h1>Journal des versions</h1>
      <p className="discret">Version en ligne : <b>{VERSION}</b></p>
      {versions.length === 0 && <p className="discret">Journal indisponible.</p>}
      {versions.map((v) => (
        <section key={v.version} className="carte">
          <h2>
            {v.version} <span className="discret" style={{ fontWeight: 400 }}>— {dateCourte(v.date)}</span>
            {v.version === VERSION && <span className="badge bon" style={{ marginLeft: '.5rem' }}>En ligne</span>}
          </h2>
          <ul style={{ margin: 0, paddingLeft: '1.2rem' }}>
            {v.changements.map((c, i) => <li key={i}>{c}</li>)}
          </ul>
        </section>
      ))}
    </>
  );
}
