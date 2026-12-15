// Phrases d'une reprise de données (docs/conception-reprise.md, section 13, « Comparaison » et « Studio ») : une
// colonne, une valeur fixe, des états admis, l'ouverture des circuits, une exemption, une composition, la source et
// l'identité. Partagées par la comparaison (src/comparaison.js) et la fiche d'une reprise du studio
// (src/studio/fiche-reprise.js), calculées depuis les métadonnées, jamais rédigées par l'IA. `L` : libellés de
// src/lieux.js, lus avec le catalogue (une reprise peut viser rh-socle:Agent).
import { guillemets } from './lieux.js';

const NOMS_DES_SEPARATEURS = { ';': 'point-virgule', ',': 'virgule', '\t': 'tabulation', '.': 'point', ' ': 'espace', ' ': 'espace insécable', ' ': 'espace fine insécable' };
const separateur = (s) => `« ${NOMS_DES_SEPARATEURS[s] ?? s} »`;
const liste = (xs) => xs.map((x) => guillemets(x)).join(', ');

/** « CSV en windows-1252, séparateur « point-virgule », en-tête ligne 2 » ; « xlsx, feuille « Demandes » ». */
export function phraseDeSource(source = {}) {
  const morceaux = [];
  if (source.format === 'csv') {
    morceaux.push(`CSV en ${source.encoding ?? 'utf-8'}`, `séparateur ${separateur(source.separator ?? ';')}`);
  } else if (source.format === 'xlsx') {
    morceaux.push('classeur xlsx', `feuille ${guillemets(source.sheet)}`);
  } else {
    morceaux.push(String(source.format ?? 'format inconnu'));
  }
  if ((source.headerRow ?? 1) !== 1) morceaux.push(`en-tête ligne ${source.headerRow}`);
  return morceaux.join(', ');
}

/** Libellé d'un code pour le membre (énumération ou état), sinon le code. */
const libelleDuCode = (L, module, entite, membre, code) => L.valeur(module, entite, membre, code);

/**
 * Phrase d'une colonne : « Colonne « Urgent » liée à « Urgent », Oui → vrai, Non → faux ». `entite` : la référence de
 * l'entité visée (« Demande », « rh-socle:Agent »), vue du module de la reprise.
 */
export function phraseDeColonne(L, module, entite, entete, colonne = {}) {
  const membre = colonne.member;
  const options = [];
  if (colonne.dateFormat) options.push(`dates au format ${colonne.dateFormat}`);
  if (colonne.decimal) options.push(`séparateur décimal ${separateur(colonne.decimal)}`);
  if (colonne.thousands) options.push(`séparateur de milliers ${separateur(colonne.thousands)}`);
  if (colonne.true || colonne.false) {
    options.push([...(colonne.true ?? []).map((x) => `${x} → vrai`), ...(colonne.false ?? []).map((x) => `${x} → faux`)].join(', '));
  }
  if (colonne.values) {
    options.push(Object.entries(colonne.values).map(([texte, code]) => `${texte} → ${libelleDuCode(L, module, entite, membre, code)}`).join(', '));
  }
  if (colonne.split) options.push(`clés séparées par ${guillemets(colonne.split)}`);
  return `Colonne ${guillemets(entete)} liée à ${guillemets(L.membre(module, entite, membre))}${options.length ? `, ${options.join(', ')}` : ''}`;
}

/** « « Origine » vaut toujours « Ancien registre » ». */
export function phraseDeValeurFixe(L, module, entite, membre, valeur) {
  const texte = typeof valeur === 'boolean' ? (valeur ? 'vrai' : 'faux') : typeof valeur === 'string' ? libelleDuCode(L, module, entite, membre, valeur) : String(valeur);
  return `${guillemets(L.membre(module, entite, membre))} vaut toujours ${guillemets(texte)}`;
}

/** « États admis pour « Statut » : « Validée », « Refusée » ». */
export function phraseDEtats(L, module, entite, membre, codes = []) {
  return `États admis pour ${guillemets(L.membre(module, entite, membre))} : ${liste(codes.map((c) => libelleDuCode(L, module, entite, membre, c)))}`;
}

/** « Les circuits des états d'attente repris s'ouvrent à la reprise, sans notification ; auteur écarté : « Demandeur » ». */
export function phraseDeCircuits(L, module, entite, openCircuits) {
  if (!openCircuits) return 'Aucun circuit ne s\'ouvre à la reprise';
  return `Les circuits des états d'attente repris s'ouvrent à la reprise, sans notification ; auteur écarté des approbateurs : ${guillemets(L.membre(module, entite, openCircuits.author))}`;
}

/** Phrases des exemptions : « « Date du besoin » exemptée de « pas dans le passé » », « règle « montantPlafonne » exemptée ». */
export function phrasesDExemptions(L, module, entite, exempt = {}) {
  return [
    ...(exempt.notInPast ?? []).map((m) => `${guillemets(L.membre(module, entite, m))} exempté du contrôle « pas dans le passé »`),
    ...(exempt.rules ?? []).map((r) => `règle ${guillemets(L.regle(module, r))} exemptée`),
  ];
}

/** « Lignes « Lignes » lues de la feuille « Lignes », rattachées par la colonne « N° registre » : colonne « Article » liée à … ». */
export function phraseDeLignes(L, module, entite, lines) {
  if (!lines) return 'Aucune ligne de composition';
  const colonnes = Object.entries(lines.columns ?? {}).map(([h, c]) => phraseDeColonne(L, module, lines.entity, h, c).replace(/^Colonne/, 'colonne'));
  const enTete = (lines.headerRow ?? 1) !== 1 ? ` (en-tête ligne ${lines.headerRow})` : '';
  return `Lignes ${guillemets(L.membre(module, entite, lines.relation))} lues de la feuille ${guillemets(lines.sheet)}${enTete}, rattachées par la colonne ${guillemets(lines.parent)}`
    + (colonnes.length ? ` : ${colonnes.join(' ; ')}` : '');
}

/** « Identité des lignes : « N° dans l'ancien registre » » (la clé métier par défaut). */
export function phraseDIdentite(L, module, entite, match) {
  if (!match) return 'Identité des lignes : la clé métier de l\'entité';
  return `Identité des lignes : ${liste(match.map((m) => L.membre(module, entite, m)))}`;
}

/** « une ligne déjà reprise est mise à jour » / « refusée ». */
export function phraseDExistant(onExisting) {
  return onExisting === 'update'
    ? 'une ligne dont l\'enregistrement existe déjà le met à jour, s\'il n\'a été écrit que par cette reprise'
    : 'une ligne dont l\'enregistrement existe déjà avec d\'autres valeurs est refusée';
}
