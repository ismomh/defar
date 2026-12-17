// Phrases d'une reprise de données (docs/conception-reprise.md, sections 12 et 13) : une seule façon de dire ce que
// fait une colonne, une valeur fixe, un état admis, une exemption ou une option, partagée par la section « Reprise de
// données » du bon (src/fabrication/bon-reprise.js), la fiche du studio et les résumés de la comparaison. Les
// fonctions ne lisent pas le modèle elles-mêmes : elles reçoivent un « lexique » qui donne les libellés (membre,
// valeur d'énumération ou état), si bien que le modèle résolu (bon) et les fichiers sources (studio) les partagent.
// Aucune phrase ne cite une valeur de cellule d'un fichier réel : seules les valeurs écrites dans la déclaration
// (table values, textes vrai et faux) y paraissent, et ce sont des données de l'ancien outil choisies par l'analyste.

const g = (t) => `« ${t} »`;

export const FORMATS_DE_DATE = {
  'YYYY-MM-DD': 'année-mois-jour (2025-02-17)',
  'DD/MM/YYYY': 'jour/mois/année (17/02/2025)',
  'DD-MM-YYYY': 'jour-mois-année (17-02-2025)',
  'DD.MM.YYYY': 'jour.mois.année (17.02.2025)',
  'MM/DD/YYYY': 'mois/jour/année (02/17/2025)',
};
const SEPARATEURS = { ';': 'points-virgules', ',': 'virgules', '\t': 'tabulations' };
const ENCODAGES = { 'utf-8': 'UTF-8', 'windows-1252': 'Windows-1252' };
const MILLIERS = { '': null, ' ': 'une espace', '\u00a0': 'une espace insécable', '.': 'un point', ',': 'une virgule' };

/**
 * Lexique attendu par les phrases : { membre(nom) → { label, type, kind, etat (vrai pour un membre d'état) } | null,
 * valeur(nom, code) → libellé d'un code d'énumération ou d'un état du membre, entite → { singulier, pluriel } }.
 */

/** Forme du fichier : « fichier CSV séparé par des points-virgules, Windows-1252 ». */
export function phraseDeLaSource(source = {}) {
  const sep = SEPARATEURS[source.separator ?? ','] ?? source.separator;
  const enc = ENCODAGES[source.encoding ?? 'utf-8'] ?? source.encoding;
  const entete = (source.headerRow ?? 1) !== 1 ? `, en-tête à la ligne ${source.headerRow}` : '';
  return `fichier CSV séparé par des ${sep}, ${enc}${entete}`;
}

/** Une colonne : « La colonne « Date de la demande » remplit « Date d'origine », au format jour/mois/année (17/02/2025). » */
export function phraseDeColonne(lexique, entete, colonne) {
  const m = lexique.membre(colonne.member);
  const cible = g(m?.label ?? colonne.member);
  const details = [];
  if (colonne.dateFormat) details.push(`au format ${FORMATS_DE_DATE[colonne.dateFormat] ?? colonne.dateFormat}`);
  if (colonne.decimal || colonne.thousands) {
    const dec = (colonne.decimal ?? '.') === ',' ? 'décimales après une virgule' : 'décimales après un point';
    const mil = MILLIERS[colonne.thousands ?? ''];
    details.push(mil ? `${dec}, milliers séparés par ${mil}` : dec);
  }
  if (colonne.true || colonne.false) {
    const vrai = (colonne.true ?? []).map(g).join(' ou ');
    const faux = (colonne.false ?? []).map(g).join(' ou ');
    details.push([vrai && `${vrai} veut dire oui`, faux && `${faux} veut dire non`].filter(Boolean).join(', '));
  }
  if (colonne.values && Object.keys(colonne.values).length) {
    details.push(Object.entries(colonne.values).map(([texte, code]) => `${texte} → ${lexique.valeur(colonne.member, code) ?? code}`).join(', '));
  }
  if (m?.kind === 'relation') details.push(`par la clé d'un enregistrement existant${colonne.split ? `, clés séparées par ${g(colonne.split)}` : ''}`);
  return `La colonne ${g(entete)} remplit ${cible}${details.length ? ` : ${details.join(' ; ')}` : ''}.`;
}

/** Une valeur fixe : « Toutes les lignes reçoivent « Origine » = Ancien registre. » */
export function phraseDeValeurFixe(lexique, nom, valeur) {
  const m = lexique.membre(nom);
  const lu = typeof valeur === 'string' ? (lexique.valeur(nom, valeur) ?? valeur) : typeof valeur === 'boolean' ? (valeur ? 'oui' : 'non') : JSON.stringify(valeur);
  return `Toutes les lignes reçoivent ${g(m?.label ?? nom)} = ${lu}.`;
}

/** États admis d'un membre d'état : « « Statut » : états admis Validée, Refusée, Soumise, écrits sans transition. » */
export function phraseDesEtats(lexique, nom, etats) {
  const m = lexique.membre(nom);
  return `${g(m?.label ?? nom)} : états admis ${etats.map((e) => lexique.valeur(nom, e) ?? e).join(', ')}, écrits sans transition.`;
}

/** Identité d'une ligne : « Les lignes sont reconnues par « N° registre ». » */
export function phraseDeLIdentite(lexique, match) {
  if (!match?.length) return 'Les lignes sont reconnues par la clé métier.';
  return `Les lignes sont reconnues par ${match.map((n) => g(lexique.membre(n)?.label ?? n)).join(' et ')}.`;
}

/** Ce que devient une ligne dont l'enregistrement existe. */
export function phraseDeLExistant(onExisting) {
  return onExisting === 'update'
    ? 'Une ligne dont l\'enregistrement existe le modifie, s\'il a été écrit par cette reprise et que rien ne l\'a touché depuis.'
    : 'Une ligne dont l\'enregistrement existe avec d\'autres valeurs est refusée.';
}

/** Circuits ouverts à la reprise. */
export function phraseDesCircuits(lexique, openCircuits) {
  if (!openCircuits) return null;
  const auteur = openCircuits.author ? `, auteur d'origine déclaré par ${g(lexique.membre(openCircuits.author)?.label ?? openCircuits.author)} et écarté des approbateurs` : '';
  return `Le circuit d'approbation d'un enregistrement repris dans un état d'attente s'ouvre à la reprise${auteur}.`;
}

/** Exemptions : [« « Date du besoin » peut être dans le passé (notInPast n'est pas contrôlé) », …]. */
export function phrasesDesExemptions(lexique, exempt = {}, libelleRegle = (r) => r) {
  return [
    ...(exempt.notInPast ?? []).map((n) => `${g(lexique.membre(n)?.label ?? n)} peut être dans le passé : la contrainte notInPast n'est pas contrôlée pendant la reprise.`),
    ...(exempt.rules ?? []).map((r) => `La règle ${g(libelleRegle(r))} n'est pas appliquée pendant la reprise.`),
  ];
}

/** Lexique tiré du modèle résolu (bon de livraison) pour l'entité visée : un état est un code de l'énumération du membre. */
export function lexiqueDuModele(modele, ref) {
  const e = modele.entities?.[ref];
  return {
    entite: { singulier: e?.label?.singular ?? ref, pluriel: e?.label?.plural ?? ref },
    membre: (nom) => {
      const m = e?.members?.[nom];
      return m ? { label: m.label ?? nom, type: m.type, kind: m.kind, etat: Boolean(m.state) } : null;
    },
    valeur: (nom, code) => {
      const m = e?.members?.[nom];
      if (m?.type !== 'enum') return null;
      const v = (modele.enums?.[m.enum]?.values ?? []).find((x) => (typeof x === 'object' ? x.code === code : x === code));
      return v && typeof v === 'object' ? (v.label ?? code) : null;
    },
  };
}

/**
 * Lexique tiré des fichiers sources (studio, comparaison) : `lire(fichier)` rend un document du projet ou d'un module
 * du catalogue (lecteurAvecCatalogue de src/phrases-cloisonnement.js) ; `module` est celui de la reprise, `entite` son
 * entité telle qu'écrite (« Demande » ou « rh-socle:Agent »).
 */
export function lexiqueDesSources(lire, module, entite) {
  const i = String(entite ?? '').indexOf(':');
  const [m, nom] = i < 0 ? [module, entite] : [entite.slice(0, i), entite.slice(i + 1)];
  const domaine = lire(`modules/${m}/domain.json`);
  const e = domaine?.entities?.[nom];
  const enumeration = (ref) => {
    const j = String(ref ?? '').indexOf(':');
    const [me, ne] = j < 0 ? [m, ref] : [ref.slice(0, j), ref.slice(j + 1)];
    return lire(`modules/${me}/domain.json`)?.enums?.[ne];
  };
  const libelle = (x) => (x && typeof x === 'object' ? x.singular ?? x.plural : x);
  return {
    entite: { singulier: libelle(e?.label) ?? nom, pluriel: e?.label?.plural ?? libelle(e?.label) ?? nom },
    membre: (n) => {
      const a = e?.attributes?.[n];
      if (a) return { label: a.label ?? n, type: a.type, kind: 'attribute', etat: false };
      const r = e?.relations?.[n];
      return r ? { label: r.label ?? n, type: null, kind: 'relation', etat: false } : null;
    },
    valeur: (n, code) => {
      const a = e?.attributes?.[n];
      if (a?.type !== 'enum') return null;
      const v = (enumeration(a.enum)?.values ?? []).find((x) => (typeof x === 'object' ? x.code === code : x === code));
      return v && typeof v === 'object' ? (v.label ?? code) : null;
    },
  };
}

/** Résumé d'une reprise en une phrase (comparaison, liste du studio). */
export function phraseDeLaReprise(lexique, r) {
  const colonnes = Object.keys(r.columns ?? {}).length;
  return `remplit ${g(lexique.entite.singulier)} depuis un ${phraseDeLaSource(r.source)}, ${colonnes} ${colonnes > 1 ? 'colonnes liées' : 'colonne liée'}`;
}
