// Vérifications d'une fabrication, l'une après l'autre : chacune dit son nom, son résultat et son bilan, jamais une
// couleur seule.
import { Icone, type NomIcone } from '../../atelier/Icone';

export interface Verification { court: string; etat: string; bilan?: string }
const ICONES: Record<string, NomIcone> = { reussi: 'coche', reserve: 'info', echoue: 'fermer' };
const LUS: Record<string, string> = { reussi: 'réussi', reserve: 'avec réserve', echoue: 'en échec', 'en-cours': 'en cours', attente: 'en attente', 'non-fait': 'non fait' };

export const Frise = ({ rangs }: { rangs: Verification[] }) => (
  <ol className="frise" aria-label="Vérifications">
    {rangs.map((r, i) => (
      <li key={r.court} className={`est-${r.etat}`} aria-current={r.etat === 'en-cours' ? 'step' : undefined}>
        <span className="etape-rang">{ICONES[r.etat] ? <Icone nom={ICONES[r.etat]!} taille={14} /> : <span aria-hidden="true">{i + 1}</span>}</span>
        <span><strong>{r.court}</strong><span className="sr"> : {LUS[r.etat] ?? r.etat}</span>{r.bilan && <small>{r.bilan}</small>}</span>
      </li>
    ))}
  </ol>
);

/** Ce qui a échoué, nommé ; un scénario tenu à l'écart le dit. */
export const Echecs = ({ echecs, au = 50 }: { echecs: { rang: number; lignes: { titre: string; detail?: string; tenuAEcart?: boolean }[]; total?: number }; au?: number }) => {
  const lignes = echecs.lignes.slice(0, au);
  const reste = (echecs.total ?? echecs.lignes.length) - lignes.length;
  return (
    <>
      <ul className="lignes">{lignes.map((l, i) => <li key={i}><strong>{l.titre}</strong>{l.tenuAEcart && <small> (tenu à l'écart)</small>}{l.detail && <small className="sous-ligne">{l.detail}</small>}</li>)}</ul>
      {reste > 0 && <p className="aide">et {reste} de plus, dans le bon détaillé.</p>}
      {echecs.rang === 0 ? <p><a href="#/anomalies">Voir les anomalies</a></p> : [1, 3].includes(echecs.rang) && <p><a href="#/modele/scenarios">Ouvrir les scénarios</a></p>}
    </>
  );
};
