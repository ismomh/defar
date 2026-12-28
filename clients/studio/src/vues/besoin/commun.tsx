// Ce que partagent les parties de la page « Besoin » : l'élément gardé par ses saisies, ce qu'une phrase cite, sa lecture.
import type { Element } from '../../api/types';
import { useWeb } from '../../api/etat';
import { BoutonIcone, type Action } from '../../atelier/base';
import { useLecture, useSaisie } from '../../atelier/saisie';
import { creerMagasin } from '../../magasin';
import { confierALAssistant, type Mode } from '../../metier/assistant';
import { elementDuScenario, etatCite, libelleCite, type Citante, type Lecture, type ScenarioCite } from '../../metier/besoin';
import { LienElement, useCopieAgent } from '../../metier/Liens';

export const BESOIN: Element = { sorte: 'besoin' };
/** Recherche, filtre et ordre : gardés tant que le studio reste ouvert, pour retrouver sa place en revenant d'une fiche. */
export const lecture = creerMagasin<Lecture>({ q: '', montre: 'toutes', ordre: 'urgence' });

export const EtatCite = ({ s }: { s: ScenarioCite }) => { const etat = etatCite(s); return <small className={etat === 'rouge' || etat === 'introuvable' ? 'est-rouge' : etat === 'vert' ? 'est-vert' : undefined}>{[etat, s.holdout && 'tenu à l\'écart'].filter(Boolean).join(', ')}</small>; };
export const LienScenario = ({ s }: { s: ScenarioCite }) => { const e = elementDuScenario(s); return e ? <LienElement element={e}>{s.label}</LienElement> : <>{s.label}</>; };

/** Ce qui réalise et ce qui vérifie une phrase du besoin, avec de quoi délier. */
export function Traces({ e }: { e: Citante }) {
  const fermee = useLecture();
  const { occupe, saisir } = useSaisie(BESOIN);
  const retirer = (nom: string, quoi: Record<string, string>) => !fermee && <BoutonIcone petit nom={`Délier ${nom} de ${e.id}`} icone="fermer" isDisabled={occupe} onPress={() => void saisir({ op: 'delierExigence', identifiant: e.id, ...quoi })} />;
  return (
    <>
      {e.elements.length > 0 && <div><dt>Réalisée par</dt><dd><ul>{e.elements.map((x) => { const libelle = libelleCite(x.libelle); return <li key={x.reference}>{x.element ? <LienElement element={x.element}>{libelle}</LienElement> : libelle}{retirer(libelle, { element: x.reference })}</li>; })}</ul></dd></div>}
      {e.scenarios.length > 0 && <div><dt>Vérifiée par</dt><dd><ul>{e.scenarios.map((s) => <li key={s.id}><LienScenario s={s} /> <EtatCite s={s} />{retirer(s.label, { scenario: s.id })}</li>)}</ul></dd></div>}
    </>
  );
}

/** Confier une demande rédigée : à l'assistant du studio, ou copiée pour l'agent de la personne. Rien ne part sans elle. */
export function useConfier(): (libelle: string, demande: string, e: Element, mode?: Mode) => Action[] {
  const w = useWeb();
  const copier = useCopieAgent();
  return (libelle, demande, e, mode = 'proposer') => [
    ...(!w || w.assistant ? [{ libelle: `${libelle} avec l'assistant`, icone: 'assistant' as const, faire: () => confierALAssistant({ demande, cible: null, suite: false, mode }) }] : []),
    ...(copier ? [{ libelle: `${libelle} avec mon agent`, icone: 'copier' as const, faire: () => copier(e, demande) }] : []),
  ];
}
