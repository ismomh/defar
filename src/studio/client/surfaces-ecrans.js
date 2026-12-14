// Studio, client : surfaces de saisie de la vue « Écrans » (docs/conception-edition-directe.md, section 7, décision 4 ;
// chantier 13, étape 8). Le rendu de l'écran est une image inerte (fenêtre figée) : les gestes se font sur la liste des
// composants dessinée sous lui, en arbre, chacun avec son menu d'actions (libellé, rôles qui le voient, condition par
// une règle nommée, monter, descendre, retirer ; ajouter un champ dans un conteneur, lié à un attribut de l'objet ou à
// travers une relation, « salle.nom »). La mise en page (colonnes, cartes, onglets) se fait dans l'éditeur de wf, dont
// la fiche donne les commandes d'export et d'import. Titre et description de l'écran ; supprimer l'écran. Chaque saisie
// part avec le pointeur du composant, le composant attendu et, pour un ajout ou un déplacement, le conteneur attendu
// (décision 14), construits dans la file sur la fiche que la page tient alors (constructeurs de saisie.js).
import { echapper } from './commun.js';
import { etat } from './etat.js';
import { cleFiche } from './modele.js';
import { bandeauGarde, champ, confirmation, constructeurs, formulaire, menuActions, optionsDeRegles, statutSaisie } from './saisie.js';
import { zoneNouvelleRegle } from './surfaces-regles.js';

/** Types de composants de wf, dits à l'analyste (les autres gardent leur nom). */
const TYPES = {
  field: 'Champ', button: 'Bouton', card: 'Carte', tabs: 'Onglets', tab: 'Onglet', heading: 'En-tête', table: 'Tableau', list: 'Liste',
  columns: 'Colonnes', col: 'Colonne', row: 'Rangée', form: 'Formulaire', section: 'Section', accordion: 'Accordéon', modal: 'Fenêtre',
  drawer: 'Panneau', step: 'Étape', steps: 'Étapes', stack: 'Pile', badge: 'Pastille', text: 'Texte', alert: 'Alerte', kpi: 'Indicateur',
  chart: 'Graphique', calendar: 'Calendrier', toolbar: 'Barre d\'outils', search: 'Recherche', filters: 'Filtres', timeline: 'Historique',
};
export const typeDe = (c) => (c?.attendu && typeof c.attendu === 'object' ? Object.keys(c.attendu)[0] : null);
const elementEcran = (e) => ({ sorte: 'ecran', module: e.module, fonctionnalite: e.fonctionnalite, nom: e.nom });

/** Conteneur, emplacement et rang d'un composant, tirés de son pointeur (« /content/1/card/slots/footer/0 »). */
export function placeDe(pointeur) {
  const s = pointeur.split('/').slice(1);
  const index = Number(s.at(-1));
  if (s.length === 2) return { parent: '', index };
  if (s.at(-3) === 'slots') return { parent: `/${s.slice(0, -4).join('/')}`, slot: s.at(-2), index };
  return { parent: `/${s.slice(0, -3).join('/')}`, index };
}
/** Profondeur d'un composant dans l'arbre (0 pour un composant de premier niveau). */
const profondeur = (pointeur) => pointeur.split('/').filter((x) => x === 'content' || x === 'slots').length - 1;

// ---- Constructeur (opération construite sur la fiche que la page tient quand la saisie part) -----------------------

/**
 * Geste sur un composant : le composant est retrouvé par son pointeur dans la fiche, et son type contrôlé ; sinon la
 * saisie est refusée sur place (il a changé de place). Gestes : libelle, when, role (case : `code`), monter, descendre,
 * retirer, ajouterChamp (valeur : { chemin, label? } ; pointeur « » : à la fin de l'écran).
 */
constructeurs.composant = (f, { pointeur, type, geste, code }, valeur) => {
  const liste = f?.composants ?? [];
  const base = { module: f?.module, ecran: f?.nom };
  const change = { erreur: 'ce composant a changé depuis l\'ouverture de l\'écran : relisez-le, puis recommencez' };
  const trouve = (p) => liste.find((x) => x.pointeur === p);
  if (geste === 'ajouterChamp') {
    const parent = pointeur ? trouve(pointeur) : null;
    if (pointeur && (!parent || typeDe(parent) !== type)) return change;
    if (!valeur?.chemin) return { erreur: 'choisissez le champ de l\'objet à montrer' };
    return { ...base, op: 'ajouterComposant', ...(pointeur ? { parent: pointeur, parentAttendu: parent.attendu } : {}), composant: { field: { bind: valeur.chemin, ...(valeur.label ? { label: valeur.label } : {}) } } };
  }
  const c = trouve(pointeur);
  if (!c || typeDe(c) !== type) return change;
  const props = c.attendu[type] ?? {};
  const modifier = (changements) => ({ ...base, op: 'modifierComposant', composant: pointeur, attendu: c.attendu, changements });
  switch (geste) {
    case 'libelle':
      if (!c.cleLibelle) return { erreur: 'ce composant n\'a pas de libellé' };
      return modifier({ [c.cleLibelle]: valeur });
    case 'when': return modifier({ when: valeur ?? null });
    case 'role': {
      const roles = [].concat(props.roles ?? []).filter((r) => r !== code);
      if (valeur) roles.push(code);
      return modifier({ roles: roles.length ? roles : null });
    }
    case 'monter': case 'descendre': {
      const { parent, slot, index } = placeDe(pointeur);
      const vers = geste === 'monter' ? index - 1 : index + 1;
      if (vers < 0 || vers >= c.freres) return { erreur: 'ce composant est déjà à cette extrémité' };
      const p = parent ? trouve(parent) : null;
      if (parent && !p) return change;
      return { ...base, op: 'deplacerComposant', composant: pointeur, attendu: c.attendu, ...(parent ? { parent, parentAttendu: p.attendu } : {}), ...(slot ? { slot } : {}), position: vers };
    }
    case 'retirer': return { ...base, op: 'retirerComposant', composant: pointeur, attendu: c.attendu };
    default: return { erreur: `geste inconnu : ${geste}` };
  }
};

// ---- Liste des composants ------------------------------------------------------------------------------------------

/** Libellé d'un composant dans la liste : son type, et son libellé écrit (ou celui du domaine pour un champ). */
function libelleComposant(c) {
  const type = typeDe(c);
  const props = c.attendu[type] ?? {};
  const ecrit = c.cleLibelle && typeof props[c.cleLibelle] === 'string' ? props[c.cleLibelle] : null;
  const lien = [].concat(props.bind ?? [])[0];
  const texte = ecrit ?? c.libelleDomaine ?? (typeof lien === 'string' ? lien : null) ?? props.title ?? null;
  return { type: TYPES[type] ?? type, texte, ecrit };
}

function ligneComposant(e, c) {
  const element = elementEcran(e);
  const type = typeDe(c);
  const props = c.attendu[type] ?? {};
  const { index } = placeDe(c.pointeur);
  const l = libelleComposant(c);
  const sujet = `${l.type}${l.texte ? ` « ${l.texte} »` : ''}`;
  const args = (geste) => ({ pointeur: c.pointeur, type, geste });
  const saisie = (geste) => JSON.stringify({ element, construire: 'composant', args: args(geste) });
  const panneau = (geste) => `composant:${c.pointeur}:${geste}`;
  const roles = [].concat(props.roles ?? []);
  const libelleRole = (r) => (e.rolesModule ?? []).find((x) => x.nom === r)?.label ?? r;
  const regle = typeof props.when === 'string' ? (e.reglesCondition ?? []).find((r) => r.nom === props.when)?.label ?? props.when : null;
  const actions = [
    ...(c.cleLibelle ? [{ action: 'panneau-ouvrir', libelle: 'Changer le libellé', icone: 'edit', donnees: { panneau: panneau('libelle') } }] : []),
    ...((e.rolesModule ?? []).length ? [{ action: 'panneau-ouvrir', libelle: 'Rôles qui le voient', icone: 'shield', donnees: { panneau: panneau('roles') } }] : []),
    { action: 'panneau-ouvrir', libelle: 'Condition d\'affichage', icone: 'filter', donnees: { panneau: panneau('when') } },
    ...(c.conteneur ? [{ action: 'panneau-ouvrir', libelle: 'Ajouter un champ dedans', icone: 'plus', donnees: { panneau: panneau('champ') } }] : []),
    ...(index > 0 ? [{ action: 'saisie-envoyer', libelle: 'Monter', icone: 'chevron-down', donnees: { saisie: saisie('monter'), sens: 'monter' } }] : []),
    ...(index < c.freres - 1 ? [{ action: 'saisie-envoyer', libelle: 'Descendre', icone: 'chevron-down', donnees: { saisie: saisie('descendre') } }] : []),
    { action: 'saisie-geste', libelle: 'Retirer de l\'écran…', icone: 'trash', danger: true, donnees: { geste: JSON.stringify({ cle: `composant:${c.pointeur}`, element, construire: 'composant', args: args('retirer'), titre: `Retirer ${sujet} de l'écran ?`, verbe: 'Retirer', sansUtilise: true }) } },
  ];
  const marques = [
    roles.length ? `<span class="studio-marque-composant">${echapper(`Rôles : ${roles.map(libelleRole).join(', ')}`)}</span>` : '',
    props.when !== undefined ? `<span class="studio-marque-composant">${echapper(`Si : ${regle ?? 'condition écrite par l\'assistant'}`)}</span>` : '',
  ].filter(Boolean).join('');
  return `<li class="studio-composant" style="--profondeur:${Math.min(profondeur(c.pointeur), 6)}" data-composant="${echapper(c.pointeur)}">
<div class="studio-composant-tete"><span class="studio-composant-nom"><span class="studio-petit">${echapper(l.type)}</span> ${echapper(l.texte ?? '')}${marques ? ` ${marques}` : ''}</span>${menuActions({ cle: `composant:${e.nom}:${c.pointeur}`, sujet, actions })}</div>
${confirmation(`composant:${c.pointeur}`)}
${panneauComposant(e, c, sujet)}
</li>`;
}

/** Nom montré du texte d'un composant, selon la clé de wf qui le porte (jamais la clé elle-même). */
const NOM_DU_LIBELLE = { label: 'Libellé', title: 'Titre', content: 'Texte affiché', text: 'Texte affiché', placeholder: 'Texte d\'aide' };

/** Panneau ouvert d'un composant (un seul à la fois) : libellé, rôles, condition, ajout d'un champ. */
function panneauComposant(e, c, sujet) {
  const id = etat.panneau;
  const prefixe = `composant:${c.pointeur}:`;
  if (!id?.startsWith(prefixe)) return '';
  const geste = id.slice(prefixe.length);
  const element = elementEcran(e);
  const type = typeDe(c);
  const props = c.attendu[type] ?? {};
  const s = (g, code) => ({ element, construire: 'composant', args: { pointeur: c.pointeur, type, geste: g, ...(code ? { code } : {}) } });
  const k = `${e.module}:${e.nom}:${c.pointeur}`;
  const fermer = '<wf-button ghost icon="x" data-action="panneau-fermer">Fermer</wf-button>';
  let corps = '';
  if (geste === 'libelle') {
    corps = champ({ cle: `${k}:libelle`, label: NOM_DU_LIBELLE[c.cleLibelle] ?? 'Libellé', valeur: props[c.cleLibelle] ?? '', vide: c.cleLibelle === 'content' ? 'refus' : 'null', saisie: s('libelle'), aide: c.libelleDomaine ? `Vide : le libellé de l'objet (« ${c.libelleDomaine} »).` : undefined });
  } else if (geste === 'roles') {
    const roles = [].concat(props.roles ?? []);
    corps = `<fieldset class="studio-groupe-cases est-colonnes"><legend>Rôles qui le voient (aucun : tous ceux qui ouvrent l'écran)</legend>
${(e.rolesModule ?? []).map((r) => champ({ cle: `${k}:role:${r.nom}`, type: 'case', label: r.label, valeur: roles.includes(r.nom), saisie: s('role', r.nom) })).join('\n')}
</fieldset>`;
  } else if (geste === 'when') {
    const options = optionsDeRegles(e.reglesCondition ?? [], (r) => r.nom);
    const actuelle = props.when;
    if (typeof actuelle === 'string' && !options.some((o) => o.valeur === actuelle)) options.unshift({ valeur: actuelle, libelle: `Règle : ${actuelle}` });
    const lecture = actuelle !== undefined && typeof actuelle !== 'string';
    corps = `${lecture ? '<p class="studio-petit">Condition écrite par l\'assistant : choisir une règle la remplace.</p>' : ''}
${champ({ cle: `${k}:when`, type: 'choix', label: 'Montré seulement si', valeur: typeof actuelle === 'string' ? actuelle : null, placeholder: 'Toujours montré', options, saisie: s('when'), aide: 'Une condition est une règle nommée du module (usage « condition »).' })}
${zoneNouvelleRegle({ id: `regle:composant:${e.nom}:${c.pointeur}`, module: e.module, fonctionnalite: e.fonctionnalite, usage: 'condition', ...(e.entiteLocale ? { entite: e.entiteLocale } : {}), element, sujet: `la condition de ${sujet}`, suite: { construire: 'composant', args: { pointeur: c.pointeur, type, geste: 'when' }, valeur: '$nomRegle' } })}`;
  } else if (geste === 'champ') {
    return formulaireChamp(e, c.pointeur, type, `Ajouter un champ dans ${sujet}`);
  } else return '';
  return `<div class="studio-panneau-composant" role="group" aria-label="${echapper(`${sujet} : réglage`)}" data-panneau-composant="${echapper(geste)}" data-panneau="${echapper(id)}">${corps}<div class="studio-actions">${fermer}</div></div>`;
}

/** Ajouter un champ lié à l'objet de l'écran (ou à travers une relation), à la fin d'un conteneur ou de l'écran. */
function formulaireChamp(e, pointeur, type, titre) {
  const element = elementEcran(e);
  const id = `composant:${pointeur}:champ`;
  const chemins = e.chemins ?? [];
  if (!chemins.length) return `<p class="studio-petit" data-panneau-composant="champ">Cet écran ne porte sur aucun objet : un champ lié s'ajoute à un écran d'un objet.</p>`;
  return formulaire({
    id, titre, element, bouton: 'Ajouter le champ', rester: true,
    aide: 'Le champ s\'ajoute à la fin ; il se déplace ensuite par « Monter » et « Descendre ». Sa place exacte dans la mise en page se règle dans l\'éditeur de wf.',
    champs: [
      champ({ cle: `${id}:chemin`, nom: 'chemin', type: 'choix', label: 'Champ de l\'objet', requis: true, placeholder: 'Choisir un champ', options: chemins.map((x) => ({ valeur: x.chemin, libelle: x.label })) }),
      champ({ cle: `${id}:label`, nom: 'label', label: 'Libellé (facultatif)', aide: 'Vide : celui de l\'objet.' }),
    ],
    op: { construire: 'composant', args: { pointeur, type, geste: 'ajouterChamp' }, valeur: { chemin: '$chemin', label: '$label' } },
  });
}

/**
 * Surfaces de la fiche d'un écran : menu (ajouter un champ, supprimer l'écran), tête (garde, état, confirmation,
 * formulaire), propriétés (titre, description, éditeur de wf) et la liste des composants. Rend null sans composants lus.
 */
export function surfacesEcran(e) {
  if (!Array.isArray(e.composants)) return null;
  const element = elementEcran(e);
  const cle = cleFiche(element);
  const k = `ecran:${e.module}:${e.nom}`;
  const op = (changements) => ({ element, op: { op: 'modifierEcran', module: e.module, ecran: e.nom, changements } });
  const libelle = e.label ?? e.nom;
  const menu = menuActions({
    cle: k, sujet: `Écran « ${libelle} »`,
    actions: [
      ...(e.chemins?.length ? [{ action: 'panneau-ouvrir', libelle: 'Ajouter un champ', icone: 'plus', donnees: { panneau: 'composant::champ' } }] : []),
      { action: 'saisie-geste', libelle: 'Supprimer l\'écran…', icone: 'trash', danger: true, donnees: { geste: JSON.stringify({ cle: `ecran:${e.nom}`, element, op: { op: 'supprimerEcran', module: e.module, ecran: e.nom }, cible: element, titre: `Supprimer l'écran « ${libelle} » ?`, ouvrir: { sorte: 'module', module: e.module, vue: 'ecrans' } }) } },
    ],
  });
  const ajoutRacine = etat.panneau === 'composant::champ' ? formulaireChamp(e, '', null, 'Ajouter un champ à l\'écran') : '';
  const composants = e.composants;
  return {
    menu,
    tete: `${bandeauGarde()}${statutSaisie(cle)}${confirmation(`ecran:${e.nom}`)}${ajoutRacine}`,
    proprietes: `<details class="studio-proprietes" data-proprietes-ecran><summary>Propriétés de l'écran</summary>
<div class="studio-formulaire-champs">
${champ({ cle: `${k}:title`, label: 'Titre', valeur: e.titreEcrit ?? '', vide: 'refus', saisie: op({ title: '$' }) })}
${champ({ cle: `${k}:description`, type: 'zone', label: 'Description', valeur: e.description ?? '', saisie: op({ description: '$' }) })}
</div>
<p class="studio-petit" data-editeur-wf>La mise en page (colonnes, cartes, onglets, place exacte des champs) se fait dans l'éditeur de wf : exporter les écrans par <code>npm run ecrans-wf -- &lt;projet&gt; --catalogue … --sortie …</code>, les retoucher dans l'éditeur, puis les reprendre par <code>npm run ecrans-wf -- &lt;projet&gt; --catalogue … --importer &lt;app.json&gt;</code> : la reprise passe par le validateur, comme une saisie.</p>
</details>`,
    composants: `<section class="studio-surface studio-composants-ecran" data-composants-ecran aria-labelledby="composants-${echapper(e.nom)}">
<h3 id="composants-${echapper(e.nom)}">${echapper(`Composants de l'écran (${composants.length})`)}</h3>
<p class="studio-petit">Le rendu ci-dessus est une image figée : chaque composant se règle ici, par son menu « Actions ».</p>
${composants.length ? `<ul class="studio-arbre-composants">${composants.map((c) => ligneComposant(e, c)).join('\n')}</ul>` : '<p class="studio-petit">Cet écran n\'a aucun composant.</p>'}
</section>`,
  };
}
