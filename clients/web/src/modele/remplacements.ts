// Remplacements d'un approbateur absent : phrases et contrôles de la page « Remplacements », sans affichage
// (docs/conception-remplacements.md ; docs/contrat-api.md, « Remplacements »).
import type { Acteur, ErreurDeChamp, MetaApplication, Remplacement } from '../api/types';
import { formaterDate } from '../formats/dates';

/** Durée maximale d'un remplacement, comme au serveur (décision D6). */
export const JOURS_MAX = 366;

export const STATUTS: Record<Remplacement['status'], { libelle: string; ton: string }> = {
  active: { libelle: 'En cours', ton: 'df-ton-succes' },
  upcoming: { libelle: 'À venir', ton: 'df-ton-cours' },
  ended: { libelle: 'Terminé', ton: '' },
  stopped: { libelle: 'Arrêté', ton: '' },
};

/** « Tous les modules », ou les libellés de ceux que vise le remplacement. */
export function modulesVises(meta: Pick<MetaApplication, 'replacements'>, x: Pick<Remplacement, 'modules'>): string {
  if (x.modules === null) return 'Tous les modules';
  return x.modules.map((m) => meta.replacements?.modules.find((c) => c.name === m)?.label ?? m).join(', ');
}

export const periode = (x: Pick<Remplacement, 'from' | 'to'>): string => `du ${formaterDate(x.from)} au ${formaterDate(x.to)}`;

export interface SaisieDeRemplacement {
  absente: Acteur | null;
  remplacant: Acteur | null;
  du: string | null;
  au: string | null;
  /** null : tous les modules proposés. */
  modules: string[] | null;
}

export type Erreurs = Partial<Record<'absent' | 'replacement' | 'from' | 'to' | 'modules', string>>;

/** Phrase d'un refus, par champ et par code ; à défaut, le message du serveur. */
const REFUS: Record<string, string> = {
  'absent.required': 'Choisissez la personne absente.',
  'replacement.required': 'Choisissez un remplaçant.',
  'replacement.self': 'Une personne ne peut pas se remplacer elle-même.',
  'replacement.noEffect': "Cette personne n'a pas le rôle exigé pour décider à cette place.",
  'replacement.unique': 'Cette personne est déjà nommée sur cette période.',
  'from.required': 'Indiquez la date de début.',
  'from.notInPast': "Le début est aujourd'hui ou plus tard.",
  'to.required': 'Indiquez la date de fin.',
  'to.after': 'La fin ne peut pas précéder le début.',
  'to.max': 'Un remplacement dure un an au plus.',
  'modules.required': 'Choisissez au moins un module.',
};

const dire = (champ: string, code: string) => REFUS[`${champ}.${code}`]!;

/** Refus du serveur (422), un message par champ : le premier. */
export function erreursDuServeur(erreurs: ErreurDeChamp[], pourAutrui = false): Erreurs {
  const parChamp: Erreurs = {};
  for (const e of erreurs) {
    const champ = e.path as keyof Erreurs;
    // Un gestionnaire ne se nomme pas lui-même : le message du serveur le dit, la phrase commune non.
    parChamp[champ] ??= e.code === 'self' && pourAutrui ? e.message : REFUS[`${e.path}.${e.code}`] ?? e.message;
  }
  return parChamp;
}

/** Ce que la page sait juger avant l'envoi ; le serveur garde ses propres refus. */
export function erreursDeSaisie(s: SaisieDeRemplacement, { aujourdhui, moi, pourAutrui }: { aujourdhui: string; moi: string | null; pourAutrui: boolean }): Erreurs {
  const erreurs: Erreurs = {};
  if (pourAutrui && !s.absente) erreurs.absent = dire('absent', 'required');
  if (!s.remplacant) erreurs.replacement = dire('replacement', 'required');
  else if (pourAutrui && s.absente?.login !== moi && s.remplacant.login === moi) erreurs.replacement = "Vous ne pouvez pas vous nommer à la place d'une autre personne.";
  else if (s.remplacant.login === (pourAutrui ? s.absente?.login : moi)) erreurs.replacement = dire('replacement', 'self');
  if (!s.du) erreurs.from = dire('from', 'required');
  else if (s.du < aujourdhui) erreurs.from = dire('from', 'notInPast');
  if (!s.au) erreurs.to = dire('to', 'required');
  else if (s.du && s.au < s.du) erreurs.to = dire('to', 'after');
  else if (s.du && (Date.parse(s.au) - Date.parse(s.du)) / 86_400_000 > JOURS_MAX) erreurs.to = dire('to', 'max');
  if (s.modules !== null && s.modules.length === 0) erreurs.modules = dire('modules', 'required');
  return erreurs;
}
