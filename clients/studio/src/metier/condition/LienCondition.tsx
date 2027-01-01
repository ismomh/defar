// « Écrire la condition… » : la même fenêtre près d'une étape, d'un bouton, d'un champ, d'une liste ou d'un traitement
// (docs/conception-aider-l-analyste.md, section 1).
import { Button } from 'react-aria-components';
import { Icone } from '../../atelier/Icone';
import { useLecture } from '../../atelier/saisie';
import { creerMagasin } from '../../magasin';
import type { Operation } from '../../api/types';
import type { ReglePourQuoi } from '../LienCreerRegle';

export interface ConditionPourQuoi extends ReglePourQuoi {
  usage: 'condition' | 'filter' | 'validation';
  entite: string;
  /** Condition déjà là : { rule }, le nom d'une règle, ou une expression. */
  actuelle?: unknown;
  /** Début de la phrase (« Montrer « Approuver » si »). */
  si: string;
  /** Champ que la condition règle : elle ne peut pas le lire lui-même. */
  sauf?: string;
  /** Endroit qui garde la condition elle-même, et non le nom d'une règle : il l'écrit. */
  ecrire?: (expr: unknown) => Operation;
  /** Ce qui arrive quand elle est vraie (« Le bouton est montré »). */
  oui: string;
}
export const conditionAEcrire = creerMagasin<ConditionPourQuoi | null>(null);

export function LienCondition(p: Omit<ConditionPourQuoi, 'entite'> & { entite?: string | null }) {
  if (useLecture() || !p.entite) return null;
  const la = p.actuelle !== undefined && p.actuelle !== null && typeof p.actuelle !== 'boolean';
  return <Button className="ligne-ajouter" onPress={() => conditionAEcrire.poser(p as ConditionPourQuoi)}><Icone nom={la ? 'crayon' : 'plus'} taille={14} />{la ? 'Modifier la condition…' : 'Écrire la condition…'}<span className="sr"> {p.si}</span></Button>;
}
