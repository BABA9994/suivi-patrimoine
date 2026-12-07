import type { Position } from '@/lib/valorisation';
import { euros, eurosSigne, pct, nombre, dateCourte } from '@/lib/format';

const SOURCE: Record<string, [string, string]> = {
  cours: ['cours', 'bon'], estimation: ['estimé', 'alerte'], releve: ['dernier relevé', 'neutre'], fonds_euros: ['fonds euros', 'neutre'], aucun: ['sans cours', 'critique'],
};

export default function TableauPositions({ positions, avecCompte, noms }: { positions: Position[]; avecCompte?: boolean; noms?: Map<string, string> }) {
  const total = positions.reduce((s, p) => s + (p.valeurEur ?? 0), 0);
  const investi = positions.reduce((s, p) => s + p.investiEur, 0);
  return (
    <div className="tableau-conteneur">
      <table>
        <thead>
          <tr>
            <th>Titre</th>{avecCompte && <th>Compte</th>}<th className="n">Quantité</th><th className="n">PRU</th><th className="n">Cours</th>
            <th className="n">Valeur</th><th className="n">+/- value</th><th className="n">Perf.</th><th>Depuis</th>
          </tr>
        </thead>
        <tbody>
          {positions.map((p) => {
            const [lib, cls] = SOURCE[p.sourcePrix] ?? ['?', 'neutre'];
            return (
              <tr key={`${p.compteId}|${p.isin}`}>
                <td>{p.nom}<br /><small className="discret">{p.isin}{p.ticker ? ` · ${p.ticker}` : ''}</small></td>
                {avecCompte && <td>{noms?.get(p.compteId) ?? p.compteId}</td>}
                <td className="n">{nombre(p.quantite, p.quantite % 1 ? 3 : 0)}</td>
                <td className="n">{p.pru != null ? euros(p.pru, p.pru < 10 ? 3 : 2) : '—'}</td>
                <td className="n">{p.prixEur != null ? euros(p.prixEur, p.prixEur < 10 ? 3 : 2) : '—'}<br /><span className={`badge ${cls}`}>{lib}</span></td>
                <td className="n">{euros(p.valeurEur)}</td>
                <td className={`n ${(p.plusValueEur ?? 0) >= 0 ? 'positif' : 'negatif'}`}>{p.plusValueEur != null ? eurosSigne(p.plusValueEur) : '—'}</td>
                <td className={`n ${(p.performance ?? 0) >= 0 ? 'positif' : 'negatif'}`}>{pct(p.performance)}</td>
                <td>{dateCourte(p.dateEntree)}</td>
              </tr>
            );
          })}
          <tr className="total">
            <td>Total</td>{avecCompte && <td />}<td /><td /><td />
            <td className="n">{euros(total)}</td>
            <td className={`n ${total - investi >= 0 ? 'positif' : 'negatif'}`}>{eurosSigne(total - investi)}</td>
            <td className="n">{pct(investi ? total / investi - 1 : null)}</td><td />
          </tr>
        </tbody>
      </table>
    </div>
  );
}
