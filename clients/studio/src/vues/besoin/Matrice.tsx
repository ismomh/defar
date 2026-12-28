// « Matrice » : chaque exigence face aux fonctionnalités. Une ligne vide n'est pas faite, une case sans scénario n'est pas
// prouvée. Une case mène à l'exigence.
import { useIndex } from '../../api/requetes';
import { Marque, pluriel } from '../../atelier/base';
import { VERDICTS, type Exigence } from '../../metier/besoin';
import { ligneDeMatrice, motDeCase, type Colonne } from '../../metier/texteBesoin';

export function Matrice({ exigences, ouvrir }: { exigences: Exigence[]; ouvrir: (id: string) => void }) {
  const { data: index } = useIndex();
  const modules = (index?.modules ?? []).map((m) => ({ nom: m.nom, label: m.label, colonnes: (m.fonctionnalites ?? []).map((f: any): Colonne => ({ cle: `${m.nom}/${f.nom}`, module: m.nom, nom: f.nom, label: f.label })) })).filter((m) => m.colonnes.length);
  const colonnes = modules.flatMap((m) => m.colonnes);
  if (!index || !exigences.length) return null;
  const lignes = exigences.map((e) => ({ e, ...ligneDeMatrice(e) }));
  const horsFonctionnalite = lignes.some((l) => l.communs > 0);
  const legende = 'Exigences et fonctionnalités';
  return (
    <>
      <p className="aide">Combien de scénarios de chaque fonctionnalité vérifient l'exigence. Une case s'ouvre sur son exigence.</p>
      <div className="tableau-cadre est-matrice" tabIndex={0} role="region" aria-label={legende}>
        <table className="tableau est-matrice matrice-besoin">
          <caption className="sr">{legende}</caption>
          <thead>
            {modules.length > 1 && <tr><td />{modules.map((m) => <th key={m.nom} scope="colgroup" colSpan={m.colonnes.length}>{m.label}</th>)}{horsFonctionnalite && <td />}<td /></tr>}
            <tr><th scope="col">Exigence</th>{colonnes.map((c) => <th key={c.cle} scope="col">{c.label}</th>)}{horsFonctionnalite && <th scope="col">Partagé</th>}<th scope="col">État</th></tr>
          </thead>
          <tbody>
            {lignes.map(({ e, cases, communs }) => (
              <tr key={e.id}>
                <th scope="row"><button type="button" className="lien-bouton" onClick={() => ouvrir(e.id)}>{e.id}</button> {e.texte}</th>
                {colonnes.map((c) => { const { mot, etat } = motDeCase(cases.get(c.cle)); return <td key={c.cle}>{mot ? <button type="button" className={`besoin-case est-${etat}`} aria-label={`${e.id}, ${c.label} : ${mot}`} onClick={() => ouvrir(e.id)}>{mot}</button> : null}</td>; })}
                {horsFonctionnalite && <td>{communs > 0 && <span className="aide" title="Objets, rôles et paramètres, qui ne sont à aucune fonctionnalité">{pluriel(communs, 'élément')}</span>}</td>}
                <td><Marque ton={VERDICTS[e.verdict].ton}>{VERDICTS[e.verdict].libelle}</Marque></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
