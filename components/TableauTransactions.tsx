import type { Compte, Transaction } from '@/lib/valorisation';
import { dateCourte, euros } from '@/lib/format';

export const TYPES_TX: Record<string, string> = {
  salaire: 'Salaire', revenu_autre: 'Autre revenu', depense: 'Dépense', virement_interne: 'Virement interne', retrait_especes: 'Retrait espèces',
  depot_especes: 'Dépôt espèces', remboursement_carte: 'Paiement carte', achat_titres: 'Achat de titres', vente_titres: 'Vente de titres',
  dividende: 'Dividende', interets: 'Intérêts', frais: 'Frais', impots: 'Impôts', versement_epargne: 'Versement épargne', abondement: 'Abondement',
  participation: 'Participation', interessement: 'Intéressement', rachat_epargne: 'Rachat épargne', apport_initial: 'Apport initial',
  remboursement: 'Remboursement', autre: 'Autre',
};

export default function TableauTransactions({ lignes, comptes, sansCompte }: { lignes: Transaction[]; comptes: Compte[]; sansCompte?: boolean }) {
  const noms = new Map(comptes.map((c) => [c.id, c.nom]));
  if (!lignes.length) return <p className="discret">Aucune opération.</p>;
  return (
    <div className="tableau-conteneur">
      <table>
        <thead>
          <tr><th>Date</th>{!sansCompte && <th>Compte</th>}<th>Libellé</th><th>Type</th><th>Catégorie</th><th className="n">Montant</th><th className="n">En €</th></tr>
        </thead>
        <tbody>
          {lignes.map((t) => {
            const m = Number(t.montant);
            return (
              <tr key={t.id} className={t.estime ? 'estime' : undefined} title={t.libelleBrut || undefined}>
                <td style={{ whiteSpace: 'nowrap' }}>{dateCourte(t.date)}</td>
                {!sansCompte && <td>{noms.get(t.compteId) ?? t.compteId}</td>}
                <td>
                  {t.libelle}
                  {t.contrepartieCompteId && noms.has(t.contrepartieCompteId) && <small className="discret"> ↔ {noms.get(t.contrepartieCompteId)}</small>}
                  {t.estime && <> <span className="badge alerte">estimé</span></>}
                  {t.saisieManuelle && <> <span className="badge neutre">saisie</span></>}
                </td>
                <td>{TYPES_TX[t.type] ?? t.type}</td>
                <td>{t.categorie}</td>
                <td className={`n ${m >= 0 ? 'positif' : ''}`}>{m.toLocaleString('fr-CA', { style: 'currency', currency: t.devise })}</td>
                <td className="n">{t.devise !== 'EUR' ? euros(Number(t.montantEur)) : ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
