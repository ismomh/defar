// Studio, client : surfaces de saisie d'un document (docs/conception-documents.md, section 11, étape 7), sur le modèle
// des surfaces du chantier 13 (saisie.js) : libellé et description, source de chaque champ du gabarit (une valeur de
// l'objet, une étape ou une transition, la mention du statut, le code de vérification ; laissé vide ; non lié), rôles
// qui l'obtiennent à la demande, production figée à la clôture d'une transition ; supprimer. Sur le résumé d'un
// module : déposer un gabarit, créer un document. Jamais de JSON : chaque geste est une opération typée.
import { echapper, pluriel } from './commun.js';
import { etat } from './etat.js';
import { cleFiche, lienElement } from './modele.js';
import { bandeauGarde, boutonGeste, champ, confirmation, constructeurs, enLecture, formulaire, menuActions, statutSaisie, valeurDuPanneau } from './saisie.js';

const ouvert = (id) => etat.panneau === id;
const boutonPanneau = (id, libelle, icone = 'plus') => `<wf-button ghost icon="${icone}" data-action="panneau-ouvrir" data-panneau="${echapper(id)}"${enLecture() ? ' disabled' : ''}>${echapper(libelle)}</wf-button>`;
const MOTIF_DOCUMENT = '^[a-z][a-z0-9]*(-[a-z0-9]+)*$';
const MESSAGE_DOCUMENT = 'Un nom technique de document s\'écrit en minuscules, mots séparés par des tirets, sans accent (ex. bon-de-sortie).';

const ETAT_CHAMP = { lie: 'lié', vide: 'laissé vide', libre: 'non lié' };
export const libelleEtatChamp = (e) => ETAT_CHAMP[e] ?? e;

/** Sources qu'un champ du gabarit peut montrer, en options d'une liste (valeur = la source écrite). */
function optionsDeSource(d, champActuel) {
  const c = d.choixSources ?? {};
  const options = [
    ...(c.chemins ?? []).map((x) => ({ valeur: { value: x.chemin }, libelle: `Valeur : ${x.label}` })),
    ...(c.etapes ?? []).flatMap((e) => [['by', 'nom de la personne qui a décidé'], ['onBehalfOf', 'nom de la personne remplacée'], ['at', 'date de la décision'], ['outcome', 'issue'], ['signature', 'signature']]
      .map(([show, quoi]) => ({ valeur: { step: e.ref, show }, libelle: `Étape « ${e.label} » : ${quoi}` }))),
    ...(c.transitions ?? []).flatMap((t) => [['by', 'nom de la personne qui l\'a déclenchée'], ['onBehalfOf', 'nom de la personne remplacée'], ['at', 'date'], ['signature', 'signature']]
      .map(([show, quoi]) => ({ valeur: { transition: t.id, show }, libelle: `Transition « ${t.label} » : ${quoi}` }))),
    { valeur: { status: true }, libelle: 'Mention « Document définitif » ou « non définitif »' },
    { valeur: { verification: true }, libelle: 'Code de vérification du document produit' },
  ];
  // La source écrite, si elle n'est pas parmi les choix (chemin à travers une relation lointaine, table de mise en forme).
  if (champActuel && !options.some((o) => JSON.stringify(o.valeur) === JSON.stringify(champActuel.source))) options.unshift({ valeur: champActuel.source, libelle: `Telle qu'écrite : ${champActuel.phrase}` });
  return options;
}

/**
 * Champ d'une liste « source » : l'opération dépend du choix (laisser vide, délier, lier), construite dans la file sur
 * la fiche que la page tient alors (constructeurs, saisie.js).
 */
constructeurs.champDocument = (f, { module, document, champ: nom }, valeur) => {
  if (valeur?.mode === 'vide') return { op: 'laisserChampVide', module, document, champ: nom };
  if (valeur?.mode === 'libre') return { op: 'delierChampDeDocument', module, document, champ: nom };
  if (!valeur) return { erreur: 'choisissez ce que le champ montre' };
  return { op: 'lierChampDeDocument', module, document, champ: nom, source: valeur };
};

/** Liste de la source d'un champ de l'inventaire, en lecture si la fiche l'est. */
export function champSource(d, c) {
  const element = { sorte: 'document', module: d.module, nom: d.nom };
  const actuel = (d.correspondance ?? []).find((x) => x.champ === c.nom);
  const options = [
    // « Non lié » n'est offert qu'à un champ lié ou libre : un champ laissé vide se lie directement.
    ...(c.etat !== 'vide' ? [{ valeur: { mode: 'libre' }, libelle: 'Non lié' }] : []),
    { valeur: { mode: 'vide' }, libelle: 'Laissé vide (déclaré)' },
    ...optionsDeSource(d, actuel),
  ];
  const valeur = c.etat === 'vide' ? { mode: 'vide' } : c.etat === 'libre' ? { mode: 'libre' } : actuel?.source;
  const choisie = options.find((o) => JSON.stringify(o.valeur) === JSON.stringify(valeur))?.valeur ?? null;
  return champ({
    cle: `document:${d.module}:${d.nom}:champ:${c.nom}`, type: 'choix', label: `Champ « ${c.nom} »`, valeur: choisie, options,
    saisie: { element, construire: 'champDocument', args: { module: d.module, document: d.nom, champ: c.nom } },
  });
}

/** Liste montrée par des rangées : la choisir (ou en changer) pose les lignes répétées, « Non lié » les retire. */
constructeurs.lignesDocument = (f, { module, document, prefixe, rangees }, valeur) => {
  if (valeur?.mode === 'libre') return { op: 'retirerLignesRepetees', module, document, prefixe };
  if (!valeur) return { erreur: 'choisissez la liste que les rangées montrent' };
  return { op: 'repeterLignes', module, document, prefixe, relation: valeur.relation, rangees };
};

/** Colonne des rangées : une valeur de la ligne, ou rien. */
constructeurs.colonneDeLignes = (f, { module, document, prefixe, colonne }, valeur) => {
  if (!valeur) return { erreur: 'choisissez ce que la colonne montre' };
  return { op: 'lierColonneDeLignes', module, document, prefixe, colonne, source: valeur.mode === 'libre' ? null : valeur };
};

/** État d'un groupe de rangées, d'après ses champs : { etat, libelle } (« lié en partie » quand une colonne reste libre). */
export function etatDesRangees(d, r) {
  const champs = d.inventaire.filter((c) => c.rangees === r.prefixe);
  const libres = champs.filter((c) => c.etat === 'libre').length;
  if (!libres) return { etat: 'lie', libelle: libelleEtatChamp('lie') };
  return { etat: 'libre', libelle: libres === champs.length ? libelleEtatChamp('libre') : 'lié en partie' };
}

/**
 * Bloc « Lignes répétées » d'un groupe de rangées du gabarit (docs/conception-rapports.md, R7) : ce qu'elles montrent, en
 * phrases, puis la liste et la valeur de chaque colonne. Seules les listes au nombre de lignes borné, et qui tiennent dans
 * le gabarit, sont proposées.
 */
export function blocLignesRepetees(d, r) {
  const element = { sorte: 'document', module: d.module, nom: d.nom };
  const cle = `document:${d.module}:${d.nom}:lignes:${r.prefixe}`;
  const args = { module: d.module, document: d.nom, prefixe: r.prefixe };
  const lie = r.etat === 'lie';
  const id = `titre-lignes-${r.prefixe}`;
  const listes = (d.choixSources?.listes ?? []).filter((l) => l.nombre <= r.nombre || l.relation === r.relation)
    .map((l) => ({ valeur: { relation: l.relation }, libelle: `${l.label} (${pluriel(l.nombre, 'ligne')} au plus)` }));
  // La liste écrite, si son nombre de lignes n'est pas (ou plus) borné : le validateur le signale, la fiche la montre.
  if (lie && !listes.some((o) => o.valeur.relation === r.relation)) listes.unshift({ valeur: { relation: r.relation }, libelle: r.liste ?? r.relation });
  const options = [...(lie ? [{ valeur: { mode: 'libre' }, libelle: 'Non lié' }] : []), ...listes];
  const choixListe = champ({
    cle: `${cle}:liste`, type: 'choix', label: 'Liste montrée', options, ...(lie ? {} : { placeholder: 'Choisir une liste' }),
    valeur: lie ? options.find((o) => o.valeur.relation === r.relation).valeur : null,
    saisie: { element, construire: 'lignesDocument', args: { ...args, rangees: r.nombre } },
  });
  const note = '<p class="studio-petit">Une liste sans nombre de lignes au plus n\'est pas proposée : elle pourrait dépasser le gabarit.</p>';
  const titre = `<h4 id="${echapper(id)}">${echapper(`Lignes répétées « ${r.prefixe} »`)}</h4>`;
  const bloc = (contenu) => `<section class="studio-lignes-repetees" aria-labelledby="${echapper(id)}" data-lignes-repetees="${echapper(r.prefixe)}">\n${titre}\n${contenu}\n</section>`;
  if (!lie) {
    const noms = r.colonnes.map((c) => c.nom).join(', ');
    const objet = d.entite ? lienElement({ sorte: 'entite', module: d.entite.module, nom: d.entite.nom }, d.entite.label) : '';
    return bloc(`<p class="studio-petit">${echapper(`Le gabarit prévoit ${pluriel(r.nombre, 'rangée')} de ${pluriel(r.colonnes.length, 'champ')} : ${noms}. Choisissez la liste qu'elles montrent.`)}</p>
${listes.length ? `<div class="studio-formulaire-champs">${choixListe}</div>` : `<p class="studio-petit" data-aucune-liste>Aucune liste ne convient encore : donnez un « Nombre de lignes au plus » de ${r.nombre} ou moins à une composition de ${objet}.</p>`}
${note}`);
  }
  const phrases = r.colonnes.map((c) => {
    const x = r.correspondance.find((y) => y.colonne === c.nom);
    const suite = x ? `${echapper(x.phrase)}${c.horsGabarit ? ' <wf-badge variant="error">absent du gabarit</wf-badge>' : ''}` : `<wf-badge variant="warning">${echapper(libelleEtatChamp('libre'))}</wf-badge>`;
    return `<li data-colonne-lignes="${echapper(c.nom)}"><strong>${echapper(c.nom)}</strong> : ${suite}</li>`;
  }).join('');
  const colonnes = r.colonnes.map((c) => {
    const x = r.correspondance.find((y) => y.colonne === c.nom);
    const choix = [{ valeur: { mode: 'libre' }, libelle: 'Non lié' }, ...r.chemins.map((y) => ({ valeur: { value: y.chemin }, libelle: `Valeur : ${y.label}` }))];
    const pareil = (o) => JSON.stringify(o.valeur) === JSON.stringify(x.source);
    if (x && !choix.some(pareil)) choix.unshift({ valeur: x.source, libelle: `Telle qu'écrite : ${x.phrase}` });
    return champ({
      cle: `${cle}:colonne:${c.nom}`, type: 'choix', label: `Colonne « ${c.nom} »`, options: choix, valeur: (x ? choix.find(pareil) : choix[0]).valeur,
      saisie: { element, construire: 'colonneDeLignes', args: { ...args, colonne: c.nom } },
    });
  }).join('\n');
  // Ouvert tant qu'une colonne reste à lier : c'est la suite attendue du choix de la liste.
  const aFinir = r.colonnes.some((c) => !r.correspondance.some((y) => y.colonne === c.nom));
  return bloc(`<p class="studio-petit">${echapper(`Une rangée du PDF par ligne de « ${r.liste ?? r.relation} », ${r.nombre} au plus. Les rangées sans ligne restent vides.`)}</p>
<ul class="studio-correspondance">${phrases}</ul>
<details class="studio-technique" data-sources-lignes${aFinir ? ' open' : ''}><summary>Changer ce que montrent les lignes</summary><div class="studio-formulaire-champs">${choixListe}
${colonnes}</div>${note}</details>`);
}

/** Surfaces de la fiche d'un document : menu, tête, propriétés, rôles, productions. */
export function surfacesDocument(d) {
  const def = d.definition;
  if (!def) return null;
  const element = { sorte: 'document', module: d.module, nom: d.nom };
  const cle = cleFiche(element);
  const k = `document:${d.module}:${d.nom}`;
  const op = (changements) => ({ element, op: { op: 'modifierDocument', module: d.module, document: d.nom, changements } });
  const menu = menuActions({
    cle: k, sujet: d.label,
    actions: [{ action: 'saisie-geste', libelle: 'Supprimer le document…', icone: 'trash', danger: true, donnees: { geste: JSON.stringify({ cle: k, element, op: { op: 'supprimerDocument', module: d.module, document: d.nom }, titre: `Supprimer le document « ${d.label} » ?`, ouvrir: { sorte: 'module', module: d.module, vue: 'documents' } }) } }],
  });
  const roles = (d.roles ?? []).map((r) => champ({
    cle: `${k}:role:${r.nom}`, type: 'case', label: r.label, valeur: r.autorise,
    saisie: { element, siCoche: { op: 'autoriserDocument', module: d.module, role: r.nom, document: d.nom }, siDecoche: { op: 'retirerAutorisationDeDocument', module: d.module, role: r.nom, document: d.nom } },
  })).join('\n');
  const idProd = `${k}:production`;
  const transitions = d.choixSources?.transitions ?? [];
  const fichiers = d.choixSources?.fichiers ?? [];
  const v = (nom, defaut) => valeurDuPanneau(idProd, nom, defaut);
  const production = ouvert(idProd) ? formulaire({
    id: idProd, titre: 'Produire le document à la clôture d\'une transition', element, bouton: 'Produire à la clôture',
    aide: 'Le document est alors figé (« Document définitif ») et joint à un attribut fichier de l\'objet ; on ne le modifie plus.',
    champs: [
      champ({ cle: `${idProd}:transition`, nom: 'transition', type: 'choix', label: 'Transition', requis: true, valeur: v('transition', null), placeholder: 'Choisir', options: transitions.map((t) => ({ valeur: { transition: t.id, fonctionnalite: t.fonctionnalite }, libelle: t.label })) }),
      champ({ cle: `${idProd}:attribut`, nom: 'attribut', type: 'choix', label: 'Joint à', requis: true, valeur: v('attribut', null), placeholder: 'Choisir', options: fichiers.map((a) => ({ valeur: a.nom, libelle: a.label })) }),
    ],
    op: { op: 'produireALaCloture', module: d.module, document: d.nom, '...$transition': true, attribut: '$attribut' },
  }) : (transitions.length && fichiers.length ? `<div class="studio-actions">${boutonPanneau(idProd, 'Produire à la clôture d\'une transition')}</div>` : '');
  const retraits = (d.productions ?? []).map((p) => boutonGeste({
    libelle: 'Ne plus produire', icone: 'x', sujet: `à la clôture de « ${p.label} »`,
    cle: `${k}:production:${p.transition}`, element, op: { op: 'retirerProductionALaCloture', module: d.module, fonctionnalite: p.fonctionnalite, transition: p.transition, document: d.nom },
    titre: `Ne plus produire « ${d.label} » à la clôture de « ${p.label} » ?`, verbe: 'Retirer',
  }));
  return {
    menu,
    tete: `${bandeauGarde()}${statutSaisie(cle)}${confirmation(k)}${(d.productions ?? []).map((p) => confirmation(`${k}:production:${p.transition}`)).join('')}`,
    proprietes: `<div class="studio-formulaire-champs" data-proprietes-document>
${champ({ cle: `${k}:label`, label: 'Libellé', valeur: def.label ?? '', vide: 'refus', saisie: op({ label: '$' }) })}
${champ({ cle: `${k}:description`, type: 'zone', label: 'Description', valeur: def.description ?? '', saisie: op({ description: '$' }) })}
</div>`,
    roles: roles ? `<fieldset class="studio-groupe-cases est-colonnes" data-cases-roles-document><legend>Qui l'obtient à la demande</legend>${roles}</fieldset>` : '<p class="studio-petit">Le module n\'a aucun rôle.</p>',
    retraits,
    production,
  };
}

/**
 * Surface du résumé d'un module dans la vue « Documents » : déposer un gabarit (fichier PDF à champs, envoyé à
 * POST /api/ressources puis mis en place par deposerGabarit), créer un document sur un gabarit déposé.
 */
export function surfaceModuleDocuments(module, fiche, entites) {
  if (!fiche || fiche.erreur || fiche.incomplet) return '';
  const element = { sorte: 'module', module };
  const cle = cleFiche(element);
  const id = `document-nouveau:${module}`;
  const v = (nom, defaut) => valeurDuPanneau(id, nom, defaut);
  const gabarits = fiche.gabarits ?? [];
  const depot = `<div class="studio-depot" data-depot-gabarit="${echapper(module)}">
  <label class="studio-depot-libelle" for="depot-gabarit-${echapper(module)}">Déposer un gabarit (PDF à champs, sans script)</label>
  <input type="file" id="depot-gabarit-${echapper(module)}" accept="application/pdf,.pdf" data-fichier-gabarit${enLecture() ? ' disabled' : ''}>
  <wf-button icon="upload" data-action="deposer-gabarit" data-module="${echapper(module)}"${enLecture() ? ' disabled' : ''}>Déposer</wf-button>
</div>`;
  const creer = !gabarits.length ? '' : ouvert(id) ? formulaire({
    id, titre: 'Ajouter un document', element, bouton: 'Ajouter le document',
    aide: 'Un document d\'un enregistrement : un gabarit PDF à champs, rempli depuis l\'objet. Ses champs se lient ensuite sur sa fiche.',
    champs: [
      champ({ cle: `${id}:nom`, nom: 'document', label: 'Nom technique', requis: true, valeur: v('document', ''), motif: MOTIF_DOCUMENT, messageMotif: MESSAGE_DOCUMENT, aide: 'Ex. bon-de-sortie' }),
      champ({ cle: `${id}:label`, nom: 'label', label: 'Libellé', requis: true, valeur: v('label', '') }),
      champ({ cle: `${id}:entite`, nom: 'entite', type: 'choix', label: 'Objet qui le remplit', requis: true, valeur: v('entite', null), placeholder: 'Choisir', options: entites.map((e) => ({ valeur: e.nom, libelle: e.label })) }),
      champ({ cle: `${id}:gabarit`, nom: 'gabarit', type: 'choix', label: 'Gabarit', requis: true, valeur: v('gabarit', null), placeholder: 'Choisir', options: gabarits.map((g) => ({ valeur: g.nom, libelle: `${g.nom}${g.cite ? ' (déjà utilisé)' : ''}` })) }),
    ],
    op: { op: 'ajouterDocument', module, document: '$document', label: '$label', entite: '$entite', gabarit: '$gabarit' },
  }) : `<div class="studio-actions">${boutonPanneau(id, 'Ajouter un document')}</div>`;
  return `<section class="studio-surface" data-surface-documents="${echapper(module)}" aria-label="Saisies des documents du module">${bandeauGarde()}${statutSaisie(cle)}${depot}${creer}</section>`;
}
