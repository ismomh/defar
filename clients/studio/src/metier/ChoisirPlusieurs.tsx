// Cases d'un réglage appliqué à plusieurs : ceux qu'il changerait se cochent, les autres sont dits avec la raison.
import { Case } from '../atelier/champs';
import type { Candidat } from './plusieurs';

export function ChoisirPlusieurs({ legende, candidats, choisis, erreur, changer }: { legende: string; candidats: Candidat[]; choisis: string[]; erreur?: string; changer: (cles: string[]) => void }) {
  const libres = candidats.filter((c) => !c.empeche);
  const ecartes = candidats.filter((c) => c.empeche);
  const pris = libres.filter((c) => choisis.includes(c.cle));
  return (
    <fieldset className="choisir-plusieurs">
      <legend>{legende}</legend>
      {libres.length > 1 && <Case label="Tous" valeur={pris.length === libres.length} partielle={pris.length > 0 && pris.length < libres.length} changer={() => changer(pris.length === libres.length ? [] : libres.map((c) => c.cle))} />}
      {libres.length ? <ul>{libres.map((c) => <li key={c.cle}><Case label={<>{c.label}{c.detail && <small> · {c.detail}</small>}</>} valeur={choisis.includes(c.cle)} changer={(oui) => changer(oui ? [...choisis, c.cle] : choisis.filter((x) => x !== c.cle))} /></li>)}</ul> : <p className="aide">Ce réglage ne changerait rien ici.</p>}
      {ecartes.length > 0 && <p className="aide">Laissés de côté : {ecartes.map((c) => `${c.label} (${c.empeche})`).join(', ')}.</p>}
      {erreur && !pris.length && <p className="champ-erreur">{erreur}</p>}
    </fieldset>
  );
}
