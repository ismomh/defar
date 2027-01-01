// « Créer une règle… » : ouvre la fenêtre du studio (CreerRegle.tsx) depuis une page, un panneau ou un champ de condition.
import { Button } from 'react-aria-components';
import type { Element, Fiche, Operation } from '../api/types';
import { Icone } from '../atelier/Icone';
import { useLecture } from '../atelier/saisie';
import { creerMagasin } from '../magasin';
import type { Usage } from './regles';

export interface ReglePourQuoi {
  module: string;
  /** Fonctionnalité qui la range ; sans elle, on la choisit. */
  fonctionnalite?: string;
  usage?: Usage;
  /** Objet sur lequel elle porte ; absent : on le choisit. */
  entite?: string | null;
  /** Fiche qui garde la saisie. */
  element: Element;
  /** Ce qu'elle règle (« la condition du bouton « Valider » »). */
  sujet?: string;
  /** Règle créée, dite au formulaire resté ouvert dessous, qui la choisit lui-même. */
  choisie?: (regle: { nom: string; label: string }) => void;
  /** Opération qui la choisit, une fois créée, dans la même saisie. */
  suite?: (regle: { nom: string; label: string }, fiche: Fiche | undefined) => Operation | { erreur: string };
}
export const regleACreer = creerMagasin<ReglePourQuoi | null>(null);
export const creerUneRegle = (p: ReglePourQuoi) => regleACreer.poser(p);

/** « Créer une règle… » près d'un champ de condition. */
export function LienCreerRegle(p: ReglePourQuoi) {
  if (useLecture()) return null;
  return <Button className="ligne-ajouter" onPress={() => creerUneRegle(p)}><Icone nom="plus" taille={14} />Créer une règle…{p.sujet && <span className="sr"> pour {p.sujet}</span>}</Button>;
}
