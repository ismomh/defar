// « Rendre ce champ obligatoire si… » : la contrainte de l'objet, réglée depuis la fiche du champ.
import type { Element, Fiche, Operation } from '../../api/types';
import { Ligne } from '../../atelier/base';
import { phraseContrainte } from '../objets';
import { LienCondition } from './LienCondition';

export function ObligatoireSi({ f, nom, label, element }: { f: Fiche; nom: string; label: string; element: Element }) {
  const contraintes: any[] = f.definition?.constraints ?? [];
  const position = contraintes.findIndex((c) => c.rule === 'requiredIf' && c.field === nom);
  const c = contraintes[position];
  const base = { module: f.module, entite: f.nom };
  const lien = <LienCondition module={f.module!} entite={f.nom!} usage="condition" element={element} sauf={nom} actuelle={c?.when} si={`Rendre « ${label} » obligatoire si`} oui="Le champ est obligatoire"
    ecrire={(when) => (c ? { op: 'modifierContrainte', ...base, position, attendue: c, changements: { when } } : { op: 'ajouterContrainte', ...base, contrainte: { rule: 'requiredIf', field: nom, when } }) as Operation} />;
  return <Ligne label="Obligatoire seulement si">{c && <p>{phraseContrainte(c, f)}</p>}{lien}</Ligne>;
}
