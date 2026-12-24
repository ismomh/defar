// Studio, client : surfaces de saisie de la vue « Objets gérés » (docs/conception-edition-directe.md, section 6 ;
// chantier 13, étape 6) : module (créer un objet géré, versions des modules du catalogue), entité locale (libellé,
// description, attribut d'affichage, liste de référence, comportements ; ajouter un attribut ou une relation ;
// renommer, supprimer), attribut et relation (dans la fiche de leur entité), contraintes, liste de valeurs (fiche
// `enumeration`). Chaque champ porte l'opération typée qu'il envoie à sa sortie, avec "$" à la place de la valeur ;
// l'analyste ne voit que des libellés métier. Composants : saisie.js.
import { adresseDe } from '../adresses.js';
import { echapper, pluriel } from './commun.js';
import { etat } from './etat.js';
import { blocUtilisePar, cleFiche, enteteFiche, libelleModule, lienElement, moduleIndex } from './modele.js';
import { bandeauGarde, champ, confirmation, derivations, enCellule, enLecture, formulaire, menuActions, statutSaisie, valeurDuPanneau } from './saisie.js';

// Motifs des noms (domain.schema.json : typeName, memberName), contrôlés avant l'envoi (section 9).
export const MOTIF_TYPE = '^[A-Z][A-Za-z0-9]*$';
export const MOTIF_MEMBRE = '^[a-z][A-Za-z0-9]*$';
const MESSAGE_TYPE = 'Un nom technique d\'objet ou de liste commence par une majuscule, sans espace ni accent (ex. DemandeAcces).';
const MESSAGE_MEMBRE = 'Un nom technique de champ commence par une minuscule, sans espace ni accent (ex. dateDebut).';

/** Types d'attribut, dans les mots de l'analyste. */
export const TYPES_ATTRIBUT = [
  ['text', 'Texte'], ['integer', 'Nombre entier'], ['decimal', 'Nombre décimal'], ['amount', 'Montant'], ['date', 'Date'], ['datetime', 'Date et heure'],
  ['time', 'Heure'], ['boolean', 'Oui ou non'], ['email', 'Adresse électronique'], ['phone', 'Téléphone'], ['url', 'Adresse web'], ['file', 'Fichier'], ['image', 'Image'],
];
const SORTES_RELATION = [['manyToOne', 'Un seul élément de'], ['oneToMany', 'Plusieurs éléments de'], ['manyToMany', 'Plusieurs, partagés avec'], ['oneToOne', 'Un seul, propre à']];
const COMPORTEMENTS = [
  ['audit', 'Garder qui a créé et modifié chaque fiche', true],
  ['softDelete', 'Suppression logique (une fiche supprimée reste retrouvable)', true],
  ['optimisticLock', 'Protéger contre deux modifications simultanées', true],
];
export const REGLES_CONTRAINTE = [
  ['after', 'après'], ['before', 'avant'], ['greaterThan', 'supérieur à'], ['lessThan', 'inférieur à'], ['between', 'entre deux bornes'],
  ['unique', 'combinaison unique'], ['requiredIf', 'obligatoire sous condition'],
];

const elementEntite = (f) => ({ sorte: 'entite', module: f.module, nom: f.nom });
const ouvert = (id) => etat.panneau === id;
const boutonPanneau = (id, libelle, icone = 'plus') => `<wf-button ghost icon="${icone}" data-action="panneau-ouvrir" data-panneau="${echapper(id)}"${enLecture() ? ' disabled' : ''}>${echapper(libelle)}</wf-button>`;

// ---- Module -------------------------------------------------------------------------------------------------------

/**
 * Surfaces du résumé d'un module (vue « Objets gérés ») : créer un objet géré, ses listes de valeurs, et la version
 * des modules du catalogue que le projet déclare (elle vaut pour tout le projet).
 */
export function surfacesModule(module, fiche) {
  if (!fiche || fiche.erreur) return '';
  const element = { sorte: 'module', module };
  const cle = cleFiche(element);
  const id = `creer-entite:${module}`;
  const creer = ouvert(id) ? formulaire({
    id, titre: 'Créer un objet géré', element, bouton: 'Créer l\'objet',
    aide: 'Un objet géré a au moins un champ : le premier sert à nommer chaque fiche.',
    champs: [
      champ({ cle: `${id}:singulier`, nom: 'singulier', label: 'Libellé au singulier', requis: true }),
      champ({ cle: `${id}:pluriel`, nom: 'pluriel', label: 'Libellé au pluriel', requis: true }),
      champ({ cle: `${id}:champLabel`, nom: 'champLabel', label: 'Premier champ : libellé', requis: true }),
      // Noms techniques tirés des libellés quand ils restent vides, comme pour une règle (relecture de l'étape 9 du
      // chantier 13, remarque 8).
      champ({ cle: `${id}:nom`, nom: 'nom', label: 'Nom technique', motif: MOTIF_TYPE, messageMotif: MESSAGE_TYPE, aide: 'Vide : tiré du libellé au singulier (ex. DemandeAcces).' }),
      champ({ cle: `${id}:champ`, nom: 'champ', label: 'Premier champ : nom technique', motif: MOTIF_MEMBRE, messageMotif: MESSAGE_MEMBRE, aide: 'Vide : tiré de son libellé (ex. libelle).' }),
    ],
    contexte: { creerEntite: true },
    op: { op: 'ajouterEntite', module, entite: '$nom', definition: { label: { singular: '$singulier', plural: '$pluriel' }, display: '$champ', attributes: { $champ: { type: 'text', label: '$champLabel', required: true } } } },
  }) : `<div class="studio-actions">${boutonPanneau(id, 'Créer un objet géré')}</div>`;
  const listes = (fiche.enumerations ?? []).map((x) => `<li>${lienElement({ sorte: 'enumeration', module, nom: x.nom }, x.label)} <span class="studio-petit">${echapper(pluriel(x.valeurs, 'valeur'))}</span></li>`).join('');
  const versions = (fiche.versionsCatalogue ?? []).map((v) => champ({
    cle: `version:${v.module}`, label: `Version de « ${v.module} » (catalogue)`, valeur: v.version, vide: 'refus',
    aide: 'Vaut pour tout le projet, et pour chaque module qui en dépend.',
    saisie: { element, op: { op: 'modifierVersionCatalogue', dependance: v.module, version: '$' } },
  })).join('');
  return `<section class="studio-surface" data-surface-module="${echapper(module)}" aria-label="${echapper(`Saisies du module « ${libelleModule(module)} »`)}">
${bandeauGarde()}
${statutSaisie(cle)}
${creer}
<h3>Listes de valeurs</h3>
${listes ? `<ul class="studio-liens" data-listes-module>${listes}</ul>` : '<p class="studio-petit">Aucune liste de valeurs : elles se créent depuis l\'attribut qui les utilise.</p>'}
${versions ? `<h3>Modules du catalogue</h3><div class="studio-formulaire-champs" data-versions-catalogue>${versions}</div>` : ''}
</section>`;
}

// ---- Entité -------------------------------------------------------------------------------------------------------

/** Menu d'actions de la fiche d'une entité locale. */
export function menuEntite(f) {
  return menuActions({
    cle: `entite:${f.module}:${f.nom}`, sujet: f.label,
    actions: [
      { action: 'panneau-ouvrir', libelle: 'Ajouter un attribut', icone: 'plus', donnees: { panneau: `attribut:${f.nom}` } },
      { action: 'panneau-ouvrir', libelle: 'Ajouter une relation', icone: 'share', donnees: { panneau: `relation:${f.nom}` } },
      { action: 'panneau-ouvrir', libelle: 'Ajouter une contrainte', icone: 'shield', donnees: { panneau: `contrainte:${f.nom}` } },
      { action: 'panneau-ouvrir', libelle: 'Renommer l\'objet…', icone: 'edit', donnees: { panneau: `renommer-entite:${f.nom}` } },
      { action: 'supprimer-entite', libelle: 'Supprimer l\'objet…', icone: 'trash', danger: true },
    ],
  });
}

/** Panneaux ouverts par le menu (ajouter un attribut, une relation, une contrainte ; renommer l'entité). */
function panneauxEntite(f) {
  const element = elementEntite(f);
  const def = f.definition ?? {};
  const membres = [...Object.entries(def.attributes ?? {}), ...Object.entries(def.relations ?? {})].map(([n, d]) => ({ valeur: n, libelle: d?.label ?? n }));
  const sortie = [];
  const idA = `attribut:${f.nom}`;
  if (ouvert(idA)) {
    sortie.push(formulaire({
      id: idA, titre: 'Ajouter un attribut', element, bouton: 'Ajouter l\'attribut',
      champs: [
        champ({ cle: `${idA}:nom`, nom: 'nom', label: 'Nom technique', requis: true, motif: MOTIF_MEMBRE, messageMotif: MESSAGE_MEMBRE, aide: 'Ex. dateDebut' }),
        champ({ cle: `${idA}:label`, nom: 'label', label: 'Libellé', requis: true }),
        champ({ cle: `${idA}:type`, nom: 'type', type: 'choix', label: 'Type', requis: true, valeur: { type: 'text' }, options: optionsType(f) }),
        champ({ cle: `${idA}:requis`, nom: 'requis', type: 'case', label: 'Obligatoire', defaut: false }),
      ],
      op: { op: 'ajouterAttribut', module: f.module, entite: f.nom, attribut: '$nom', definition: { '...$type': true, label: '$label', required: '$requis' } },
    }));
  }
  const idR = `relation:${f.nom}`;
  if (ouvert(idR)) {
    sortie.push(formulaire({
      id: idR, titre: 'Ajouter une relation', element, bouton: 'Ajouter la relation',
      champs: [
        champ({ cle: `${idR}:nom`, nom: 'nom', label: 'Nom technique', requis: true, motif: MOTIF_MEMBRE, messageMotif: MESSAGE_MEMBRE, aide: 'Ex. demandeur' }),
        champ({ cle: `${idR}:label`, nom: 'label', label: 'Libellé', requis: true }),
        champ({ cle: `${idR}:kind`, nom: 'kind', type: 'choix', label: 'Chaque fiche est liée à', requis: true, valeur: 'manyToOne', options: SORTES_RELATION.map(([valeur, libelle]) => ({ valeur, libelle })) }),
        champ({ cle: `${idR}:target`, nom: 'target', type: 'choix', label: 'Objet lié', requis: true, placeholder: 'Choisir un objet', options: ciblesRelation(f) }),
        champ({ cle: `${idR}:requis`, nom: 'requis', type: 'case', label: 'Obligatoire', defaut: false }),
      ],
      op: { op: 'ajouterRelation', module: f.module, entite: f.nom, relation: '$nom', definition: { kind: '$kind', target: '$target', label: '$label', required: '$requis' } },
    }));
  }
  const idC = `contrainte:${f.nom}`;
  if (ouvert(idC)) sortie.push(formulaireContrainte(f, idC, membres));
  const idN = `renommer-entite:${f.nom}`;
  if (ouvert(idN)) {
    sortie.push(formulaire({
      id: idN, titre: `Renommer l'objet « ${f.label} »`, element, bouton: 'Voir ce qui change',
      aide: 'Le nom technique change partout où l\'objet est cité ; le libellé, lui, se change dans les propriétés.',
      champs: [champ({ cle: `${idN}:nouveau`, nom: 'nouveau', label: 'Nouveau nom technique', valeur: f.nom, requis: true, motif: MOTIF_TYPE, messageMotif: MESSAGE_TYPE })],
      op: { op: 'renommer', module: f.module, genre: 'entite', ancien: f.nom, nouveau: '$nouveau' },
      suite: { geste: { cle: `entite:${f.nom}`, titre: `Renommer l'objet « ${f.label} » ?`, verbe: 'Renommer', icone: 'edit' } },
    }));
  }
  return sortie.join('\n');
}

/** Options du type d'un attribut : les types simples, puis chaque liste de valeurs du module. */
function optionsType(f) {
  return [
    ...TYPES_ATTRIBUT.map(([type, libelle]) => ({ valeur: { type }, libelle })),
    ...(f.listes ?? []).map((l) => ({ valeur: { type: 'enum', enum: l.nom }, libelle: `Liste : ${l.label}` })),
  ];
}

/** Objets que peut viser une relation : ceux du module, puis ceux des autres modules locaux (nom qualifié). */
function ciblesRelation(f) {
  const ici = (moduleIndex(f.module)?.entites ?? []).map((e) => ({ valeur: e.nom, libelle: e.label }));
  const ailleurs = (etat.index?.modules ?? []).filter((m) => m.nom !== f.module).flatMap((m) => m.entites.map((e) => ({ valeur: `${m.nom}:${e.nom}`, libelle: `${e.label} (${m.label})` })));
  return [...ici, ...ailleurs];
}

/** « Garder la trace des modifications » (docs/conception-journal-probant.md, J2) ; un objet contenu suit celui qui le contient. */
function traceEntite(f, k, op) {
  const s = f.suivi ?? {};
  const actif = f.definition?.behaviors?.history === true;
  const perdu = !s.suivie && s.lecteurs ? `<p class="studio-petit" data-trace-perdue>${echapper(`Les entrées déjà écrites restent en base, mais ne se lisent plus. ${s.lecteurs > 1 ? `${s.lecteurs} rôles perdent` : 'Un rôle perd'} cette lecture.`)}</p>` : '';
  const corps = s.parent && !actif
    ? `<p class="studio-petit" data-trace-parent>${echapper('Ses modifications sont suivies avec ')}${lienElement({ sorte: 'entite', module: f.module, nom: s.parent.nom }, s.parent.label)}${echapper(', qui le contient.')}</p>`
    : champ({
      cle: `${k}:history`, type: 'case', label: 'Garder la trace des modifications', valeur: actif, defaut: false, saisie: op({ behaviors: { history: '$' } }),
      aide: 'Qui a changé quoi, quand et en quelle qualité, avec les valeurs d\'avant. Vaut aussi pour ses lignes. Rien n\'est effacé ensuite : à réserver aux objets qu\'on contrôle.',
    });
  return `<fieldset class="studio-groupe-cases" data-trace-entite><legend>Trace des modifications</legend>
${corps}${perdu}
</fieldset>`;
}

/**
 * Case « Au journal » d'un attribut ou d'une relation d'un objet suivi (J4) : garder les valeurs, ou dire seulement
 * qu'elles ont changé. « — » pour ce que le journal ne porte pas : valeur calculée, dépôt sans relecture, lignes.
 */
export function caseAuJournal(f, membre) {
  const a = f.definition?.attributes?.[membre];
  const r = f.definition?.relations?.[membre];
  const d = a ?? r;
  if (!d || d.computed || d.renderOnly || r?.composition || r?.kind === 'oneToMany') return '—';
  return enCellule(champ({
    cle: `journal:${f.module}:${f.nom}:${membre}`, type: 'choix', cache: true, label: `« ${d.label ?? membre} » au journal des modifications`,
    valeur: d.historyValues === false ? false : null, placeholder: 'Avant et après', options: [{ valeur: false, libelle: 'Dire seulement qu\'il a changé' }],
    saisie: { element: elementEntite(f), op: { op: a ? 'modifierAttribut' : 'modifierRelation', module: f.module, entite: f.nom, [a ? 'attribut' : 'relation']: membre, changements: { historyValues: '$' } } },
  }));
}

/** Propriétés de l'entité, chacune enregistrée à sa sortie (modifierEntite). */
function proprietesEntite(f) {
  const def = f.definition ?? {};
  const element = elementEntite(f);
  const op = (changements) => ({ element, op: { op: 'modifierEntite', module: f.module, entite: f.nom, changements } });
  const attributs = Object.entries(def.attributes ?? {}).map(([n, d]) => ({ valeur: n, libelle: d?.label ?? n }));
  const k = `entite:${f.module}:${f.nom}`;
  return `<div class="studio-formulaire-champs" data-proprietes-entite>
${champ({ cle: `${k}:singulier`, label: 'Libellé au singulier', valeur: def.label?.singular ?? '', vide: 'refus', saisie: op({ label: { singular: '$' } }) })}
${champ({ cle: `${k}:pluriel`, label: 'Libellé au pluriel', valeur: def.label?.plural ?? '', vide: 'refus', saisie: op({ label: { plural: '$' } }) })}
${champ({ cle: `${k}:description`, type: 'zone', label: 'Description', valeur: def.description ?? '', saisie: op({ description: '$' }) })}
${champ({ cle: `${k}:display`, type: 'choix', label: 'Chaque fiche se nomme par', valeur: def.display ?? null, placeholder: 'Aucun champ choisi', options: attributs, saisie: op({ display: '$' }) })}
${champ({ cle: `${k}:referenceList`, type: 'case', label: 'Liste de référence (modifiable par les utilisateurs)', valeur: def.referenceList === true, defaut: false, saisie: op({ referenceList: '$' }) })}
<fieldset class="studio-groupe-cases"><legend>Comportements</legend>
${COMPORTEMENTS.map(([c, libelle, defaut]) => champ({ cle: `${k}:${c}`, type: 'case', label: libelle, valeur: def.behaviors?.[c] ?? defaut, defaut, saisie: op({ behaviors: { [c]: '$' } }) })).join('\n')}
</fieldset>
${traceEntite(f, k, op)}
</div>`;
}

/** Surface d'un attribut ou d'une relation (adresse ?membre=), dans la fiche de son entité. */
function surfaceMembre(f, membre) {
  const def = f.definition ?? {};
  const a = def.attributes?.[membre];
  const r = def.relations?.[membre];
  if (!a && !r) return '';
  const element = elementEntite(f);
  const cible = { sorte: 'membre', module: f.module, entite: f.nom, nom: membre };
  const k = `membre:${f.module}:${f.nom}:${membre}`;
  const libelle = (a ?? r).label ?? membre;
  const menu = menuActions({
    cle: k, sujet: libelle,
    actions: [
      { action: 'panneau-ouvrir', libelle: a ? 'Renommer l\'attribut…' : 'Renommer la relation…', icone: 'edit', donnees: { panneau: `renommer-membre:${membre}` } },
      ...(a && a.type !== 'enum' ? [{ action: 'panneau-ouvrir', libelle: 'Créer une liste pour cet attribut', icone: 'list-check', donnees: { panneau: `liste:${membre}` } }] : []),
      { action: 'supprimer-membre', libelle: a ? 'Supprimer l\'attribut…' : 'Supprimer la relation…', icone: 'trash', danger: true, donnees: { membre, genre: a ? 'attribut' : 'relation' } },
    ],
  });
  let champs;
  if (a) {
    const op = (changements) => ({ element, op: { op: 'modifierAttribut', module: f.module, entite: f.nom, attribut: membre, changements } });
    const typeActuel = a.type === 'enum' ? { type: 'enum', enum: a.enum } : { type: a.type };
    // Changer de type retire la liste d'un attribut qui n'est plus une liste (enum: null).
    const options = optionsType(f).map((o) => ({ ...o, valeur: o.valeur.type === 'enum' ? o.valeur : { ...o.valeur, enum: null } }));
    const selection = options.find((o) => o.valeur.type === typeActuel.type && (o.valeur.type !== 'enum' || o.valeur.enum === typeActuel.enum))?.valeur;
    champs = [
      champ({ cle: `${k}:label`, label: 'Libellé', valeur: a.label ?? '', vide: 'refus', saisie: op({ label: '$' }) }),
      champ({ cle: `${k}:type`, type: 'choix', label: 'Type', valeur: selection, options: (selection ? [] : [{ valeur: typeActuel, libelle: a.type === 'reference' ? 'Liste de référence' : a.type }]).concat(options), saisie: op('$') }),
      champ({ cle: `${k}:required`, type: 'case', label: 'Obligatoire', valeur: a.required === true, defaut: false, saisie: op({ required: '$' }) }),
      champ({ cle: `${k}:readOnly`, type: 'case', label: 'Lecture seule', valeur: a.readOnly === true, defaut: false, saisie: op({ readOnly: '$' }) }),
      champDefaut(f, membre, a, op),
      a.type === 'enum' && typeof a.enum === 'string' && !a.enum.includes(':') ? `<p class="studio-petit" data-liste-attribut>Valeurs : ${lienElement({ sorte: 'enumeration', module: f.module, nom: a.enum }, (f.listes ?? []).find((l) => l.nom === a.enum)?.label ?? a.enum)}</p>` : '',
    ];
  } else {
    const op = (changements) => ({ element, op: { op: 'modifierRelation', module: f.module, entite: f.nom, relation: membre, changements } });
    champs = [
      champ({ cle: `${k}:label`, label: 'Libellé', valeur: r.label ?? '', vide: 'refus', saisie: op({ label: '$' }) }),
      champ({ cle: `${k}:required`, type: 'case', label: 'Obligatoire', valeur: r.required === true, defaut: false, saisie: op({ required: '$' }) }),
      champ({ cle: `${k}:composition`, type: 'case', label: 'Composition (les éléments liés vivent et meurent avec la fiche)', valeur: r.composition === true, defaut: false, saisie: op({ composition: '$' }) }),
      r.composition === true && r.kind === 'oneToMany' ? champ({ cle: `${k}:maxItems`, type: 'nombre', label: 'Nombre de lignes au plus', valeur: r.maxItems ?? '', aide: 'Une fiche ne pourra pas en compter davantage. Obligatoire pour montrer la liste dans un document.', saisie: op({ maxItems: '$' }) }) : '',
      champ({ cle: `${k}:readOnly`, type: 'case', label: 'Lecture seule', valeur: r.readOnly === true, defaut: false, saisie: op({ readOnly: '$' }) }),
    ];
  }
  const panneaux = [];
  const idN = `renommer-membre:${membre}`;
  if (ouvert(idN)) {
    panneaux.push(formulaire({
      id: idN, titre: `Renommer « ${libelle} »`, element, bouton: 'Voir ce qui change',
      champs: [champ({ cle: `${idN}:nouveau`, nom: 'nouveau', label: 'Nouveau nom technique', valeur: membre, requis: true, motif: MOTIF_MEMBRE, messageMotif: MESSAGE_MEMBRE })],
      op: { op: 'renommer', module: f.module, genre: 'membre', entite: f.nom, ancien: membre, nouveau: '$nouveau' },
      suite: { geste: { cle: `membre:${membre}`, titre: `Renommer « ${libelle} » ?`, verbe: 'Renommer', icone: 'edit', cible } },
    }));
  }
  const idL = `liste:${membre}`;
  if (ouvert(idL) && a) {
    panneaux.push(formulaire({
      id: idL, titre: `Créer une liste pour « ${libelle} »`, element, bouton: 'Créer la liste',
      aide: 'Une valeur par ligne ; le code de chaque valeur est tiré de son libellé. L\'attribut prend ensuite cette liste pour type.',
      champs: [
        champ({ cle: `${idL}:nom`, nom: 'nomListe', label: 'Nom technique de la liste', requis: true, motif: MOTIF_TYPE, messageMotif: MESSAGE_TYPE, valeur: `${membre.charAt(0).toUpperCase()}${membre.slice(1)}` }),
        champ({ cle: `${idL}:label`, nom: 'libelleListe', label: 'Libellé de la liste', requis: true, valeur: libelle }),
        champ({ cle: `${idL}:valeurs`, nom: 'valeursTexte', type: 'zone', label: 'Valeurs', requis: true }),
      ],
      op: { op: 'ajouterEnumeration', module: f.module, enumeration: '$nomListe', label: '$libelleListe', valeurs: '$valeurs' },
      suite: { op: 'modifierAttribut', module: f.module, entite: f.nom, attribut: membre, changements: { type: 'enum', enum: '$nomListe' } },
    }));
  }
  return `<section class="studio-surface studio-surface-membre" data-surface-membre="${echapper(membre)}" aria-label="${echapper(`${a ? 'Attribut' : 'Relation'} « ${libelle} »`)}">
<div class="studio-surface-tete"><h3>${echapper(`${a ? 'Attribut' : 'Relation'} « ${libelle} »`)}</h3>${menu}</div>
${confirmation(`membre:${membre}`)}
${panneaux.join('\n')}
<div class="studio-formulaire-champs">${champs.filter(Boolean).join('\n')}</div>
</section>`;
}

/** Valeur par défaut d'un attribut, selon son type (un défaut calculé, écrit par l'assistant, se lit seulement). */
function champDefaut(f, membre, a, op) {
  const k = `membre:${f.module}:${f.nom}:${membre}:default`;
  if (a.default !== undefined && a.default !== null && typeof a.default === 'object') return '<p class="studio-petit">Valeur par défaut calculée : elle se modifie par l\'assistant.</p>';
  if (['file', 'image', 'reference'].includes(a.type)) return '';
  if (a.type === 'boolean') return champ({ cle: k, type: 'choix', label: 'Valeur par défaut', valeur: a.default ?? null, placeholder: 'Aucune', options: [{ valeur: true, libelle: 'Oui' }, { valeur: false, libelle: 'Non' }], saisie: op({ default: '$' }) });
  if (a.type === 'enum') {
    const def = (f.listes ?? []).find((l) => l.nom === a.enum);
    const codes = def?.valeurs ?? [];
    if (codes.length) return champ({ cle: k, type: 'choix', label: 'Valeur par défaut', valeur: a.default ?? null, placeholder: 'Aucune', options: codes.map((c) => ({ valeur: c.code, libelle: c.label })), saisie: op({ default: '$' }) });
    return '';
  }
  return champ({ cle: k, type: ['integer', 'decimal', 'amount'].includes(a.type) ? 'nombre' : 'texte', label: 'Valeur par défaut', valeur: a.default ?? '', saisie: op({ default: '$' }) });
}

// ---- Contraintes --------------------------------------------------------------------------------------------------

const texteMembre = (def, n) => def.attributes?.[n]?.label ?? def.relations?.[n]?.label ?? n;
/** Phrase d'une contrainte prédéfinie, dans les mots de la fiche ; null pour une contrainte en expression. */
export function phraseContrainte(c, def, listes = []) {
  const m = (n) => `« ${texteMembre(def, n)} »`;
  const comp = () => (c.than !== undefined ? m(c.than) : `« ${c.value} »`);
  switch (c.rule) {
    case 'after': return `${m(c.field)} vient après ${comp()}`;
    case 'before': return `${m(c.field)} vient avant ${comp()}`;
    case 'greaterThan': return `${m(c.field)} est supérieur à ${comp()}`;
    case 'lessThan': return `${m(c.field)} est inférieur à ${comp()}`;
    case 'between': return `${m(c.field)} est entre « ${c.min} » et « ${c.max} »`;
    case 'unique': return `La combinaison ${(c.fields ?? []).map(m).join(', ')} est unique`;
    case 'requiredIf': {
      const cond = conditionSimple(c.when);
      return cond ? `${m(c.field)} est obligatoire quand ${m(cond.membre)} ${cond.egal ? 'est' : 'n\'est pas'} « ${texteValeur(cond.valeur, def.attributes?.[cond.membre], listes)} »` : `${m(c.field)} est obligatoire sous une condition écrite par l'assistant`;
    }
    default: return null;
  }
}
/** Condition de la phrase guidée (décision 4) : { "==" | "!=": [{ var }, valeur] }, sinon null. */
function conditionSimple(w) {
  if (!w || typeof w !== 'object') return null;
  const [op] = Object.keys(w);
  const args = w[op];
  if (!['==', '!='].includes(op) || !Array.isArray(args) || typeof args[0]?.var !== 'string') return null;
  return { membre: args[0].var, egal: op === '==', valeur: args[1] };
}

/** Contraintes de l'entité : chacune avec sa phrase, son message modifiable et « Retirer » (position et contenu attendu). */
function surfaceContraintes(f) {
  const def = f.definition ?? {};
  const element = elementEntite(f);
  const liste = (Array.isArray(def.constraints) ? def.constraints : []).map((c, position) => {
    const phrase = phraseContrainte(c, def, f.listes);
    const k = `contrainte:${f.module}:${f.nom}:${position}`;
    const message = c.rule === 'expr' ? '' : champ({
      cle: `${k}:message`, label: 'Message affiché', valeur: c.message ?? '', vide: c.rule === 'unique' ? 'refus' : 'null',
      saisie: { element, op: { op: 'modifierContrainte', module: f.module, entite: f.nom, position, attendue: c, changements: { message: '$' } } },
    });
    return `<li class="studio-contrainte" data-contrainte="${position}">
  <div class="studio-surface-tete"><span>${phrase ? echapper(phrase) : `${echapper(c.message ?? 'Contrainte en expression')} <span class="studio-petit">(condition écrite par l'assistant : elle se modifie par lui)</span>`}</span>
  <wf-button ghost danger icon="trash" data-action="retirer-contrainte" data-position="${position}"${enLecture() ? ' disabled' : ''}>Retirer</wf-button></div>
  ${confirmation(`contrainte:${position}`)}
  ${message}
</li>`;
  }).join('');
  return liste ? `<ul class="studio-contraintes" data-contraintes>${liste}</ul>` : '<p class="studio-petit">Aucune contrainte.</p>';
}

/** Mots d'un libellé, sans accents ni ponctuation. */
const motsDe = (libelle) => String(libelle ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
const capitale = (m) => m.charAt(0).toUpperCase() + m.slice(1).toLowerCase();
/** Nom technique d'un objet tiré de son libellé (« Équipement prêté » → EquipementPrete). */
export function nomDObjet(libelle) {
  const nom = motsDe(libelle).map(capitale).join('').slice(0, 48);
  return nom ? (/^[A-Z]/.test(nom) ? nom : `Objet${nom}`) : null;
}
/** Nom technique d'un champ tiré de son libellé (« Numéro d'inventaire » → numeroDInventaire). */
export function nomDeChamp(libelle) {
  const nom = motsDe(libelle).map((m, i) => (i ? capitale(m) : m.toLowerCase())).join('').slice(0, 48);
  return nom ? (/^[a-z]/.test(nom) ? nom : `champ${nom}`) : null;
}
derivations.push((lues, _element, contexte) => (contexte?.creerEntite
  ? { nom: lues.nom ?? nomDObjet(lues.singulier) ?? undefined, champ: lues.champ ?? nomDeChamp(lues.champLabel) ?? undefined }
  : null));

/**
 * Valeur de la condition d'une contrainte « obligatoire si », selon le champ choisi (relecture de l'étape 9, remarque
 * 2) : Oui ou Non pour une case, les valeurs de la liste par leur libellé pour un champ de liste, sinon un texte.
 */
function champValeurCondition(f, id, condition) {
  const a = f.definition?.attributes?.[condition];
  const base = { cle: `${id}:valeur`, nom: 'valeur', label: 'Valeur', requis: true };
  if (a?.type === 'boolean') return champ({ ...base, type: 'choix', placeholder: 'Choisir', options: [{ valeur: true, libelle: 'Oui' }, { valeur: false, libelle: 'Non' }] });
  const valeurs = a?.type === 'enum' ? (f.listes ?? []).find((l) => l.nom === a.enum)?.valeurs ?? [] : [];
  if (valeurs.length) return champ({ ...base, type: 'choix', placeholder: 'Choisir une valeur', options: valeurs.map((v) => ({ valeur: v.code, libelle: v.label ?? v.code })) });
  return champ({ ...base, aide: condition ? 'Un nombre ou un texte.' : 'Choisissez d\'abord le champ de la condition.' });
}

/** Valeur d'une condition dans les mots de la fiche : oui ou non, le libellé d'une valeur de liste, sinon telle quelle. */
function texteValeur(valeur, attribut, listes = []) {
  if (typeof valeur === 'boolean') return valeur ? 'oui' : 'non';
  if (attribut?.type === 'enum') {
    const v = listes.find((l) => l.nom === attribut.enum)?.valeurs?.find((x) => x.code === valeur);
    if (v) return v.label ?? v.code;
  }
  return String(valeur);
}

/** Formulaire « Ajouter une contrainte » : la sorte choisie montre ses champs (data-regle du formulaire). */
function formulaireContrainte(f, id, membres) {
  const element = elementEntite(f);
  const regle = etat.regleContrainte ?? 'after';
  const choixMembre = (nom, label, requis = true, recharger = false) => champ({ cle: `${id}:${nom}`, nom, type: 'choix', label, requis, valeur: valeurDuPanneau(id, nom, null), placeholder: 'Choisir un champ', options: membres, recharger });
  const champs = [
    champ({ cle: `${id}:regle`, nom: 'regle', type: 'choix', label: 'Sorte de contrainte', requis: true, valeur: regle, options: REGLES_CONTRAINTE.map(([valeur, libelle]) => ({ valeur, libelle })) }),
  ];
  if (['after', 'before', 'greaterThan', 'lessThan'].includes(regle)) {
    champs.push(choixMembre('field', 'Champ contrôlé'), choixMembre('than', 'Comparé au champ', false), champ({ cle: `${id}:value`, nom: 'value', label: 'ou à la valeur', aide: 'Laissez vide si vous comparez à un champ.' }));
  } else if (regle === 'between') {
    champs.push(choixMembre('field', 'Champ contrôlé'), champ({ cle: `${id}:min`, nom: 'min', label: 'Borne basse', requis: true }), champ({ cle: `${id}:max`, nom: 'max', label: 'Borne haute', requis: true }));
  } else if (regle === 'unique') {
    champs.push(choixMembre('champ1', 'Premier champ'), choixMembre('champ2', 'Second champ'));
  } else if (regle === 'requiredIf') {
    champs.push(
      choixMembre('field', 'Champ obligatoire'),
      choixMembre('condition', 'quand le champ', true, true),
      champ({ cle: `${id}:egal`, nom: 'egal', type: 'choix', label: 'Comparaison', valeur: valeurDuPanneau(id, 'egal', true), options: [{ valeur: true, libelle: 'est' }, { valeur: false, libelle: 'n\'est pas' }] }),
      champValeurCondition(f, id, valeurDuPanneau(id, 'condition', null)),
    );
  }
  champs.push(champ({ cle: `${id}:message`, nom: 'message', label: 'Message affiché', requis: regle === 'unique' }));
  return `<div data-formulaire-contrainte="${echapper(regle)}">${formulaire({
    id, titre: 'Ajouter une contrainte', element, bouton: 'Ajouter la contrainte', champs,
    // L'opération est construite par la page à partir de la sorte choisie (contrainteDesValeurs).
    op: { op: 'ajouterContrainte', module: f.module, entite: f.nom, contrainte: '$contrainte' },
  })}</div>`;
}

/** Contrainte construite à partir des champs du formulaire « Ajouter une contrainte » (phrase guidée comprise). */
export function contrainteDesValeurs(v, def) {
  const nombre = (x) => (typeof x === 'string' && x.trim() !== '' && Number.isFinite(Number(x.replace(',', '.'))) ? Number(x.replace(',', '.')) : x);
  const c = { rule: v.regle };
  if (['after', 'before', 'greaterThan', 'lessThan'].includes(v.regle)) {
    c.field = v.field;
    if (v.than) c.than = v.than; else if (v.value !== null && v.value !== undefined) c.value = nombre(v.value);
  } else if (v.regle === 'between') Object.assign(c, { field: v.field, min: nombre(v.min), max: nombre(v.max) });
  else if (v.regle === 'unique') c.fields = [v.champ1, v.champ2];
  else if (v.regle === 'requiredIf') {
    const type = def.attributes?.[v.condition]?.type;
    const texte = String(v.valeur ?? '').trim();
    // Une case ou une liste se choisit (vrai ou faux, code de la valeur) ; un nombre ou un texte se tape.
    const valeur = typeof v.valeur === 'boolean' ? v.valeur : type === 'boolean' ? /^(oui|vrai|true)$/i.test(texte) : ['integer', 'decimal', 'amount'].includes(type) ? nombre(texte) : texte;
    Object.assign(c, { field: v.field, when: { [v.egal === false ? '!=' : '==']: [{ var: v.condition }, valeur] } });
  }
  if (v.message) c.message = v.message;
  return c;
}

/**
 * Surfaces de la fiche d'une entité locale : bandeau de la garde, ligne d'état, confirmation, panneaux du menu,
 * propriétés, membre ouvert. Rend { tete, corps, contraintes }.
 */
export function surfacesEntite(f, membre) {
  if (f.catalogue || !f.definition) return null;
  const cle = cleFiche(elementEntite(f));
  return {
    menu: menuEntite(f),
    tete: `${bandeauGarde()}${statutSaisie(cle)}${confirmation(`entite:${f.nom}`)}${panneauxEntite(f)}`,
    membre: membre ? surfaceMembre(f, membre) : '',
    proprietes: `<details class="studio-proprietes" data-proprietes${membre ? '' : ' open'}><summary>Propriétés de l'objet</summary>${proprietesEntite(f)}</details>`,
    contraintes: surfaceContraintes(f),
  };
}

// ---- Liste de valeurs (fiche `enumeration`) ----------------------------------------------------------------------

/** Fiche d'une liste de valeurs : libellé et description, libellés des valeurs, ajouter une valeur, supprimer. */
export function ficheEnumeration(f) {
  const element = { sorte: 'enumeration', module: f.module, nom: f.nom };
  const cle = cleFiche(element);
  const k = `enumeration:${f.module}:${f.nom}`;
  const utilisee = (f.utilisePar ?? []).length > 0;
  const menu = menuActions({
    cle: k, sujet: f.label,
    actions: [
      { action: 'panneau-ouvrir', libelle: 'Ajouter une valeur', icone: 'plus', donnees: { panneau: `valeur:${f.nom}` } },
      ...(utilisee ? [] : [{ action: 'supprimer-enumeration', libelle: 'Supprimer la liste…', icone: 'trash', danger: true }]),
    ],
  });
  const op = (o) => ({ element, op: { module: f.module, enumeration: f.nom, ...o } });
  const courte = f.forme === 'courte';
  const valeurs = (f.valeurs ?? []).map((v) => `<li data-valeur-liste="${echapper(v.code)}">${champ({ cle: `${k}:${v.code}`, label: `Libellé de la valeur ${v.code}`, valeur: v.label ?? v.code, vide: 'refus', saisie: op({ op: 'modifierValeurEnumeration', code: v.code, label: '$' }) })}</li>`).join('');
  const idV = `valeur:${f.nom}`;
  const ajout = ouvert(idV) ? formulaire({
    id: idV, titre: 'Ajouter une valeur', element, bouton: 'Ajouter la valeur', aide: 'Le code de la valeur est tiré de son libellé.',
    champs: [champ({ cle: `${idV}:label`, nom: 'valeursTexte', label: 'Libellé', requis: true })],
    op: { op: 'ajouterValeurEnumeration', module: f.module, enumeration: f.nom, code: '$premierCode', label: '$valeursTexte' },
  }) : '';
  return `<div class="studio-fiche" data-modele-enumeration="${echapper(`${f.module}:${f.nom}`)}">
${enteteFiche(f.label, echapper(`liste de valeurs · module « ${libelleModule(f.module)} »`), menu)}
${bandeauGarde()}
${statutSaisie(cle)}
${confirmation(`enumeration:${f.nom}`)}
${ajout}
${courte ? '<p class="studio-petit">Liste écrite sous sa forme courte (des codes sans libellés) : le premier libellé saisi la passe en forme longue.</p>' : ''}
<div class="studio-formulaire-champs">
${champ({ cle: `${k}:label`, label: 'Libellé de la liste', valeur: courte ? '' : f.label, saisie: op({ op: 'modifierEnumeration', changements: { label: '$' } }) })}
${champ({ cle: `${k}:description`, type: 'zone', label: 'Description', valeur: f.description ?? '', saisie: op({ op: 'modifierEnumeration', changements: { description: '$' } }) })}
</div>
<h3>${echapper(`Valeurs (${(f.valeurs ?? []).length})`)}</h3>
<p class="studio-petit">Un code ne se retire ni ne se renomme ici : les données en service s'en servent.</p>
<ul class="studio-valeurs-liste" data-valeurs-liste>${valeurs}</ul>
${blocUtilisePar(f.utilisePar)}
</div>`;
}

/** Adresse de la fiche d'un membre (après un renommage) ou de l'entité. */
export const adresseMembre = (module, entite, nom) => adresseDe({ sorte: 'membre', module, entite, nom });
