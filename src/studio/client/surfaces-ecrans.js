// Studio, client : surfaces de saisie de la vue « Écrans » (docs/conception-edition-directe.md, section 7, décision 4 ;
// docs/conception-ecrans-scenarios.md, section 5). À côté du rendu, le plan de l'écran par blocs : section, onglet,
// étape, tableau, boutons, champ. Une ligne se choisit dans le plan ou d'un clic sur le rendu, qui reste inerte ; elle
// se déplace à la souris, par Alt et les flèches, ou par « Rangé dans » ; ses réglages sont sous le plan (libellé, rôles
// qui la voient, condition par une règle nommée, colonnes d'un tableau, vues d'une liste (surfaces-vues.js), retirer). La mise en page au pixel se fait dans
// l'éditeur de wf, dont la fiche donne les commandes. Chaque geste est une opération existante, avec le composant et le
// conteneur attendus (décision 14), construite dans la file sur la fiche que la page tient alors (constructeurs de
// saisie.js). Calcul du plan et des places : plan-ecran.js.
import { reglagesDeLEnTete } from './surfaces-en-tete.js';
import { echapper, pluriel } from './commun.js';
import { contenuPerime } from './dessin.js';
import { etat, racine, route } from './etat.js';
import { cleFiche, entiteDe, ficheDe, lienElement } from './modele.js';
import { blocDe, deplacerDUnCran, natureDe, placeDe, placer, placerNouveau, planDeLEcran, recoit, typeDe } from './plan-ecran.js';
import { seuleAction } from './clics.js';
import { bandeauGarde, boutonGeste, champ, confirmation, constructeurs, enLecture, envoyer, formulaire, menuActions, optionsDeRegles, statutSaisie, valeurDuPanneau } from './saisie.js';
import { zoneNouvelleRegle } from './surfaces-regles.js';
import { reglagesDeListe } from './surfaces-vues.js';

/** Types de composants de wf, dits à l'analyste (les autres gardent leur nom). */
const TYPES = {
  field: 'Champ', button: 'Bouton', card: 'Section', tab: 'Onglet', heading: 'En-tête', table: 'Tableau', list: 'Tableau',
  section: 'Section', accordion: 'Section repliable', modal: 'Fenêtre', drawer: 'Panneau', step: 'Étape', badge: 'Pastille',
  text: 'Texte', note: 'Note', alert: 'Alerte', kpi: 'Indicateur', chart: 'Graphique', calendar: 'Calendrier', stepper: 'Avancement',
  toolbar: 'Barre d\'outils', search: 'Recherche', filters: 'Filtres', timeline: 'Historique', breadcrumb: 'Fil d\'Ariane',
};
const elementEcran = (e) => ({ sorte: 'ecran', module: e.module, fonctionnalite: e.fonctionnalite, nom: e.nom });
const CHANGE = { erreur: 'ce composant a changé depuis l\'ouverture de l\'écran : relisez-le, puis recommencez' };

/** Écran ouvert et sa fiche, ou null. */
function ecranOuvert() {
  const r = route();
  const e = r.vue === 'ecrans' && r.element?.sorte === 'ecran' ? ficheDe(r.element) : null;
  return e && Array.isArray(e.composants) ? e : null;
}
/** Composant choisi dans le plan de cet écran, ou null (aucun, ou disparu depuis). */
function choisi(e) {
  const c = etat.composantChoisi;
  return c?.ecran === cleFiche(elementEcran(e)) ? e.composants.find((x) => x.pointeur === c.pointeur) ?? null : null;
}

// ---- Constructeurs (opérations construites sur la fiche que la page tient quand la saisie part) --------------------

const trouver = (f, p) => (f?.composants ?? []).find((x) => x.pointeur === p) ?? null;
/** Déplacement vers une place rendue par plan-ecran.js. */
function deplacement(f, c, p) {
  if (!p || p.surPlace) return { erreur: 'ce composant est déjà à cette place' };
  if (p.refus) return { erreur: p.refus };
  return {
    operations: [{
      op: 'deplacerComposant', module: f.module, ecran: f.nom, composant: c.pointeur, attendu: c.attendu,
      ...(p.parent ? { parent: p.parent, parentAttendu: trouver(f, p.parent)?.attendu } : {}), ...(p.slot ? { slot: p.slot } : {}), position: p.position,
    }],
    choisir: p.pointeur,
  };
}

/**
 * Geste sur un composant : le composant est retrouvé par son pointeur dans la fiche, et son type contrôlé ; sinon la
 * saisie est refusée sur place (il a changé de place). Gestes : libelle, when (nom d'une règle, ou { etat } : la règle
 * qui dit cet état, créée au besoin dans la même saisie), role (case : `code`), monter, descendre, ranger (pointeur d'un
 * bloc), placer (`cible`, `typeCible`, `ou`), retirer, et pour un tableau : colonne (`chemin`, `sens`), colonneRetirer,
 * colonneAjouter, filtre (case).
 */
constructeurs.composant = (f, { pointeur, type, geste, code, cible, typeCible, ou, chemin, sens }, valeur) => {
  const c = trouver(f, pointeur);
  if (!c || typeDe(c) !== type) return CHANGE;
  const base = { module: f.module, ecran: f.nom };
  const props = c.attendu[type] ?? {};
  const modifier = (changements) => ({ ...base, op: 'modifierComposant', composant: pointeur, attendu: c.attendu, changements });
  const colonnes = [].concat(props.bind ?? []);
  switch (geste) {
    case 'libelle':
      if (!c.cleLibelle) return { erreur: 'ce composant n\'a pas de libellé' };
      return modifier({ [c.cleLibelle]: valeur });
    case 'when': {
      if (!valeur?.etat) return modifier({ when: valeur ?? null });
      const x = (f.ajouts?.etats ?? []).find((y) => y.label === valeur.etat);
      if (!x) return { erreur: 'cet état n\'existe plus' };
      if (x.regle) return modifier({ when: x.regle });
      return { operations: [{ op: 'ajouterRegle', module: f.module, fonctionnalite: f.fonctionnalite, regle: x.nom, definition: x.definition }, modifier({ when: x.nom })] };
    }
    case 'role': {
      const roles = [].concat(props.roles ?? []).filter((r) => r !== code);
      if (valeur) roles.push(code);
      return modifier({ roles: roles.length ? roles : null });
    }
    case 'monter': case 'descendre': {
      const p = deplacerDUnCran(f.composants, pointeur, geste);
      return p ? deplacement(f, c, p) : { erreur: 'ce composant est déjà à cette extrémité' };
    }
    case 'ranger': return deplacement(f, c, placer(f.composants, pointeur, valeur ?? '', 'fin'));
    case 'placer':
      if (typeDe(trouver(f, cible)) !== typeCible) return CHANGE;
      return deplacement(f, c, placer(f.composants, pointeur, cible, ou));
    case 'retirer': {
      // Le dernier onglet part avec son groupe : un groupe sans onglet ne montrerait rien.
      const groupe = type === 'tab' && c.freres === 1 ? trouver(f, placeDe(pointeur).parent) : null;
      const vise = groupe ?? c;
      return { operations: [{ ...base, op: 'retirerComposant', composant: vise.pointeur, attendu: vise.attendu }], choisir: null };
    }
    case 'colonne': {
      const i = colonnes.indexOf(chemin);
      const j = i + (sens === 'monter' ? -1 : 1);
      if (i < 0) return CHANGE;
      if (j < 0 || j >= colonnes.length) return { erreur: 'cette colonne est déjà à cette extrémité' };
      [colonnes[i], colonnes[j]] = [colonnes[j], colonnes[i]];
      return modifier({ bind: colonnes });
    }
    case 'colonneRetirer':
      if (colonnes.length < 2) return { erreur: 'un tableau garde au moins une colonne' };
      return modifier({ bind: colonnes.filter((x) => x !== chemin) });
    case 'colonneAjouter':
      if (!valeur || colonnes.includes(valeur)) return { erreur: 'choisissez une colonne' };
      return modifier({ bind: [...colonnes, valeur] });
    case 'filtre': {
      const filtres = [].concat(props.filters ?? []).filter((x) => x !== chemin);
      if (valeur) filtres.push(chemin);
      return modifier({ filters: filtres.length ? filtres : null });
    }
    default: return { erreur: `geste inconnu : ${geste}` };
  }
};

/** Section des délais par étape d'un objet qui a un circuit : combien de décisions, délai moyen et le plus long. */
const carteDesDelais = (entity) => ({
  card: {
    title: 'Délais par étape',
    content: [{ table: {
      entity, source: 'steps', group: ['circuit', 'step'], measure: ['count', 'avg:duration', 'max:duration'], filters: ['decidedAt'],
      columns: ['Circuit', 'Étape', 'Décisions', 'Délai moyen', 'Délai le plus long'], empty: 'Aucune décision sur cette période',
    } }],
  },
});

/** Ajout d'un bloc à l'écran, à sa place d'après la ligne choisie (`choisi`, son pointeur). */
constructeurs.ajoutAuPlan = (f, { choisi: pointeur }, v) => {
  const libelle = v?.libelle ? { label: v.libelle } : {};
  const noeud = {
    champ: () => (v.chemin ? { field: { bind: v.chemin, ...libelle } } : null),
    section: () => ({ card: { title: v.titre, content: [] } }),
    onglet: () => ({ tab: { label: v.titre, content: [] } }),
    etape: () => ({ step: { label: v.titre, content: [] } }),
    tableau: () => { const l = f.ajouts?.lignes?.[v.ligne]; return l ? { table: { relation: l.relation, bind: l.colonnes, empty: 'Aucune ligne' } } : null; },
    delais: () => { const o = f.circuits?.[v.objet]; return o ? carteDesDelais(o.entite) : null; },
    bouton: () => { const b = f.ajouts?.boutons?.[v.bouton]; return b ? { button: b.button } : null; },
  }[v?.sorte]?.();
  if (!noeud) return { erreur: 'choisissez ce qui s\'ajoute' };
  // Le premier onglet vient avec son groupe, à la fin de l'écran.
  const groupe = v.sorte === 'onglet' && !f.composants.some((c) => typeDe(c) === 'tab');
  const fin = f.composants.filter((c) => /^\/content\/\d+$/.test(c.pointeur)).length;
  const p = groupe ? { position: fin, pointeur: `/content/${fin}/tabs/content/0` } : placerNouveau(f.composants, noeud, pointeur);
  if (p.refus) return { erreur: p.refus };
  return {
    operations: [{
      op: 'ajouterComposant', module: f.module, ecran: f.nom, composant: groupe ? { tabs: { content: [noeud] } } : noeud, position: p.position,
      ...(p.parent ? { parent: p.parent, parentAttendu: trouver(f, p.parent)?.attendu } : {}), ...(p.slot ? { slot: p.slot } : {}),
    }],
    choisir: p.pointeur,
  };
};

// ---- Plan ----------------------------------------------------------------------------------------------------------

/** Nature et texte d'un composant : son libellé écrit, ou celui de l'objet pour un champ. */
function libelleComposant(c) {
  const type = typeDe(c);
  const props = c.attendu[type] ?? {};
  const ecrit = [c.cleLibelle && props[c.cleLibelle], props.title, props.label].find((x) => typeof x === 'string' && x) ?? null;
  const lien = [].concat(props.bind ?? [])[0];
  const colonnes = type === 'table' && !ecrit && c.colonnes ? c.colonnes.slice(0, 3).join(', ') : null;
  return { type: TYPES[type] ?? type, texte: ecrit ?? c.libelleDomaine ?? colonnes ?? (typeof lien === 'string' ? lien : null) ?? (typeof props.content === 'string' ? props.content : null) };
}
const sujetDe = (c) => { const l = libelleComposant(c); return `${l.type}${l.texte ? ` « ${l.texte} »` : ''}`; };

/** Pointeurs dessinés dans le rendu montré, ou null (rien de rendu pour une personne). */
function dessines() {
  const html = etat.modeleApercu?.ecrans?.[0]?.html;
  return html ? new Set([...html.matchAll(/ data-noeud="([^"]*)"/g)].map((m) => m[1])) : null;
}
/** Pourquoi un composant du plan n'est pas dans le rendu de la personne choisie. */
function raisonAbsent(e, c) {
  const chaine = e.composants.filter((x) => x === c || c.pointeur.startsWith(`${x.pointeur}/`)).map((x) => x.attendu[typeDe(x)] ?? {});
  if (typeDe(c) === 'breadcrumb') return 'Remplacé par le fil d\'Ariane de l\'application.';
  const causes = [chaine.some((x) => x.roles) ? 'il est réservé à certains rôles' : '', chaine.some((x) => x.when) ? 'sa condition n\'est pas remplie' : ''].filter(Boolean);
  if (causes.length) return `Pas montré à cette personne : ${causes.join(', ou ')}.`;
  if (natureDe(c) === 'bouton') return 'Pas montré ici : ce bouton n\'est offert qu\'à qui peut agir, au bon moment.';
  return 'Pas montré ici : cette personne n\'a pas de quoi le remplir, ou pas le droit de le lire.';
}

function marques(e, c) {
  const props = c.attendu[typeDe(c)] ?? {};
  const roles = [].concat(props.roles ?? []).map((r) => (e.rolesModule ?? []).find((x) => x.nom === r)?.label ?? r);
  const regle = typeof props.when === 'string' ? (e.reglesCondition ?? []).find((r) => r.nom === props.when)?.label ?? props.when : 'condition écrite par l\'assistant';
  return [
    roles.length ? `Rôles : ${roles.join(', ')}` : '',
    props.when !== undefined ? (/^quand /i.test(regle) ? regle : `Si : ${regle}`) : '',
  ].filter(Boolean).map((t) => ` <span class="studio-marque-composant">${echapper(t)}</span>`).join('');
}

function lignePlan(e, l, actuel, vus) {
  if (l.groupe) return `<li class="studio-plan-groupe" style="--profondeur:${l.niveau}">${echapper(l.groupe)}</li>`;
  const { c, nature, niveau } = l;
  const t = libelleComposant(c);
  const absent = vus && !vus.has(c.pointeur);
  // La nature se lit pour ce que le nom seul ne dit pas ; un champ ou un bouton se comprend à sa place.
  const dit = ['champ', 'bouton', 'section'].includes(nature) ? `<span class="wf-sr">${echapper(t.type)} </span>` : `<span class="studio-petit">${echapper(t.type)}</span> `;
  return `<li class="studio-plan-ligne est-${nature}${c === actuel ? ' est-choisi' : ''}${absent ? ' est-absent' : ''}" style="--profondeur:${Math.min(niveau, 5)}" data-composant="${echapper(c.pointeur)}"${enLecture() ? '' : ' draggable="true"'}>
<span class="studio-plan-poignee" aria-hidden="true"></span><button type="button" data-action="plan-choisir" data-element="${echapper(c.pointeur)}"${c === actuel ? ' aria-current="true"' : ''}>${dit}${echapper(t.texte ?? '')}${marques(e, c)}<span class="wf-sr" data-absent>${absent ? ' (pas montré ici)' : ''}</span></button></li>`;
}

/** Colonne de droite : le plan, puis les réglages du composant choisi. */
function planEcran(e) {
  const actuel = choisi(e);
  const lignes = planDeLEcran(e.composants);
  const vus = dessines();
  const ajout = etat.panneau === 'plan:ajout';
  return `<aside class="studio-plan" data-plan-ecran aria-labelledby="titre-plan">
<div class="studio-plan-tete"><h3 id="titre-plan">Plan de l'écran</h3><wf-button icon="plus" data-action="panneau-ouvrir" data-panneau="plan:ajout"${enLecture() ? ' disabled' : ''}>Ajouter</wf-button></div>
${ajout ? formulaireAjout(e, actuel) : ''}
${lignes.length ? `<ul class="studio-plan-lignes" data-plan-lignes>${lignes.map((l) => lignePlan(e, l, actuel, vus)).join('')}</ul>
<p class="studio-petit">Glissez une ligne, ou Alt + ↑ ↓ au clavier. Un clic sur l'écran choisit aussi.</p>` : '<p class="studio-petit">Cet écran est vide : ajoutez une section, puis ses champs.</p>'}
${actuel ? reglages(e, actuel, vus) : ''}
</aside>`;
}

// ---- Réglages du composant choisi ----------------------------------------------------------------------------------

/** Nom montré du texte d'un composant, selon la clé de wf qui le porte (jamais la clé elle-même). */
const NOM_DU_LIBELLE = { label: 'Libellé', title: 'Titre', content: 'Texte affiché', text: 'Texte affiché', placeholder: 'Texte d\'aide' };

/** Liens d'un champ ou d'une colonne vers ce qui décide de son libellé et de qui le voit. */
function liensDuMembre(e, chemin) {
  if (!e.entite || typeof chemin !== 'string') return '';
  const ent = entiteDe(e.entite, e.module);
  return `<p class="studio-petit studio-plan-liens">${lienElement({ sorte: 'membre', ...ent, entite: ent.nom, nom: chemin.split('.')[0] }, 'Changer le libellé dans l\'objet')} · ${lienElement({ sorte: 'droits', module: ent.module }, 'Qui voit ce champ')}</p>`;
}

function reglages(e, c, vus) {
  const element = elementEcran(e);
  const type = typeDe(c);
  const nature = natureDe(c);
  const props = c.attendu[type] ?? {};
  const sujet = sujetDe(c);
  const l = libelleComposant(c);
  const k = `${e.module}:${e.nom}:${c.pointeur}`;
  const s = (geste, plus = {}) => ({ element, construire: 'composant', args: { pointeur: c.pointeur, type, geste, ...plus } });
  const parties = [];
  if (c.cleLibelle) parties.push(champ({ cle: `${k}:libelle`, label: NOM_DU_LIBELLE[c.cleLibelle] ?? 'Libellé', valeur: props[c.cleLibelle] ?? '', vide: c.cleLibelle === 'content' || ['onglet', 'etape'].includes(nature) ? 'refus' : 'null', saisie: s('libelle'), aide: c.libelleDomaine ? `Vide : le libellé de l'objet (« ${c.libelleDomaine} »).` : undefined }));
  // « Rangé dans » : les blocs qui peuvent le recevoir.
  if (!['onglet', 'etape'].includes(nature)) {
    const ici = blocDe(e.composants, c.pointeur);
    const blocs = planDeLEcran(e.composants).filter((x) => x.c && recoit(x.c) && (x.pointeur === ici || (!placer(e.composants, c.pointeur, x.pointeur, 'fin').refus && !x.pointeur.startsWith(`${c.pointeur}/`) && x.pointeur !== c.pointeur && !(nature === 'section' && x.nature === 'section'))));
    const options = [...(ici === '' || nature !== 'champ' ? [{ valeur: '', libelle: 'L\'écran, hors d\'un bloc' }] : []), ...blocs.map((x) => ({ valeur: x.pointeur, libelle: `${'  '.repeat(x.niveau)}${sujetDe(x.c)}` }))];
    if (options.length > 1) parties.push(champ({ cle: `${k}:ranger`, type: 'choix', label: 'Rangé dans', valeur: ici, options, saisie: s('ranger') }));
  }
  if (type === 'table' && c.colonnes) parties.push(reglagesColonnes(e, c, k, s));
  if (c.liste) parties.push(reglagesDeListe(e, c, k, element));
  if ((e.rolesModule ?? []).length && nature !== 'etape') {
    const roles = [].concat(props.roles ?? []);
    parties.push(`<fieldset class="studio-groupe-cases" data-plan-roles><legend>Visible pour</legend>
${(e.rolesModule ?? []).map((r) => champ({ cle: `${k}:role:${r.nom}`, type: 'case', label: r.label, valeur: roles.includes(r.nom), saisie: s('role', { code: r.nom }) })).join('\n')}
<p class="studio-petit">${roles.length ? 'Les autres rôles ne le voient pas.' : 'Rien de coché : tous ceux qui ouvrent l\'écran.'}</p></fieldset>`);
  }
  // Un bouton du cycle de vie est déjà réservé à qui peut agir, dans l'état voulu : la condition n'y est pas proposée.
  if (!(props.transition && props.when === undefined)) parties.push(reglageCondition(e, c, k, s, sujet));
  else parties.push('<p class="studio-petit">Bouton du cycle de vie : il n\'apparaît qu\'à qui peut agir, dans l\'état voulu.</p>');
  if (nature === 'autre') parties.push('<p class="studio-petit" data-plan-protege>Son contenu ne se modifie pas ici : il est gardé tel quel quand ce bloc se déplace.</p>');
  if (nature === 'champ') parties.push(liensDuMembre(e, [].concat(props.bind ?? [])[0]));
  const enfants = planDeLEcran(e.composants).filter((x) => x.c && x.pointeur.startsWith(`${c.pointeur}/`)).length;
  const bouge = (sens, texte) => (deplacerDUnCran(e.composants, c.pointeur, sens) ? `<wf-button ghost icon="chevron-down" data-action="plan-deplacer" data-sens="${sens}"${enLecture() ? ' disabled' : ''}>${texte}</wf-button>` : '');
  return `<div class="studio-plan-reglages" role="group" aria-labelledby="titre-reglages" data-plan-reglages="${echapper(c.pointeur)}">
<h4 id="titre-reglages">${echapper(l.texte ? `« ${l.texte} »` : l.type)}</h4>
<p class="studio-petit">${echapper([l.type, c.libelleDomaine && c.libelleDomaine !== l.texte ? `dans l'objet : ${c.libelleDomaine}` : ''].filter(Boolean).join(' · '))}</p>
<p class="studio-petit" data-plan-absent${vus && !vus.has(c.pointeur) ? '' : ' hidden'}>${echapper(raisonAbsent(e, c))}</p>
${confirmation(`composant:${c.pointeur}`)}
${parties.join('\n')}
<div class="studio-actions">${bouge('monter', 'Monter')}${bouge('descendre', 'Descendre')}${boutonGeste({ libelle: 'Retirer…', sujet, cle: `composant:${c.pointeur}`, element, construire: 'composant', args: s('retirer').args, titre: `Retirer ${sujet}${enfants ? ` et ce qu'il contient (${enfants})` : ''} de l'écran ?`, verbe: 'Retirer', sansUtilise: true })}</div>
</div>`;
}

/** « Affiché » : toujours, quand l'état est…, ou une règle nommée du module (à créer au besoin). */
function reglageCondition(e, c, k, s, sujet) {
  const type = typeDe(c);
  const actuelle = c.attendu[type]?.when;
  const etats = e.ajouts?.etats ?? [];
  const deja = new Set(etats.map((x) => x.regle).filter(Boolean));
  const options = [...etats.map((x) => ({ valeur: x.regle ?? { etat: x.label }, libelle: x.label })), ...optionsDeRegles((e.reglesCondition ?? []).filter((r) => !deja.has(r.nom)), (r) => r.nom)];
  if (typeof actuelle === 'string' && !options.some((o) => o.valeur === actuelle)) options.unshift({ valeur: actuelle, libelle: `Règle : ${actuelle}` });
  const element = elementEcran(e);
  return `${actuelle !== undefined && typeof actuelle !== 'string' ? '<p class="studio-petit">Condition écrite par l\'assistant : choisir une règle la remplace.</p>' : ''}
${champ({ cle: `${k}:when`, type: 'choix', label: 'Affiché', valeur: typeof actuelle === 'string' ? actuelle : null, placeholder: 'Toujours', options, saisie: s('when') })}
${zoneNouvelleRegle({ id: `regle:composant:${e.nom}:${c.pointeur}`, module: e.module, fonctionnalite: e.fonctionnalite, usage: 'condition', ...(e.entiteLocale ? { entite: e.entiteLocale } : {}), element, sujet: `la condition de ${sujet}`, suite: { construire: 'composant', args: s('when').args, valeur: '$nomRegle' } })}`;
}

/** Colonnes d'un tableau : ordre, filtre, retirer, ajouter ; leur libellé et leur visibilité viennent de l'objet (R3). */
function reglagesColonnes(e, c, k, s) {
  const props = c.attendu.table;
  const chemins = [].concat(props.bind);
  const local = !props.relation && (!props.entity || props.entity === e.entite || props.entity === e.entiteLocale) && props.measure === undefined;
  const filtres = [].concat(props.filters ?? []);
  const filtrables = new Set(local ? e.ajouts?.filtrables ?? [] : []);
  const bouton = (icone, libelle, geste, plus, off) => `<button type="button" class="studio-bouton-ordre" data-action="saisie-envoyer" data-element="${echapper(plus.chemin)}" data-position="${echapper(plus.sens ?? geste)}" data-saisie="${echapper(JSON.stringify(s(geste, plus)))}" aria-label="${echapper(libelle)}" title="${echapper(libelle)}"${off || enLecture() ? ' disabled' : ''}><wf-icon name="${icone}"></wf-icon></button>`;
  const ent = e.entite ? entiteDe(e.entite, e.module) : null;
  const lignes = chemins.map((x, i) => {
    const nom = c.colonnes[i] ?? x;
    return `<li class="studio-plan-colonne" data-plan-colonne="${echapper(x)}"><span>${local && ent ? lienElement({ sorte: 'membre', ...ent, entite: ent.nom, nom: x.split('.')[0] }, nom) : echapper(nom)}</span>${filtrables.has(x) || filtres.includes(x) ? champ({ cle: `${k}:filtre:${x}`, type: 'case', label: 'filtre', valeur: filtres.includes(x), saisie: s('filtre', { chemin: x }) }) : '<span></span>'}<span class="studio-plan-colonne-gestes">${bouton('chevron-down', `Monter la colonne ${nom}`, 'colonne', { chemin: x, sens: 'monter' }, i === 0)}${bouton('chevron-down', `Descendre la colonne ${nom}`, 'colonne', { chemin: x, sens: 'descendre' }, i === chemins.length - 1)}${bouton('x', `Retirer la colonne ${nom}`, 'colonneRetirer', { chemin: x }, chemins.length < 2)}</span></li>`;
  }).join('');
  const restants = local ? (e.chemins ?? []).filter((x) => !chemins.includes(x.chemin)) : [];
  return `<div class="studio-plan-colonnes" role="group" aria-label="Colonnes"><h5>Colonnes</h5><ul>${lignes}</ul>
${restants.length ? champ({ cle: `${k}:colonne-ajouter`, type: 'choix', label: 'Ajouter une colonne', valeur: null, placeholder: 'Choisir un champ', options: restants.map((x) => ({ valeur: x.chemin, libelle: x.label })), saisie: s('colonneAjouter') }) : ''}
<p class="studio-petit">Le titre d'une colonne se change dans l'objet${local && ent ? ` (son nom y mène) ; qui la voit, dans ${lienElement({ sorte: 'droits', module: ent.module }, 'les droits')}` : ', et qui la voit dans les droits'}.</p></div>`;
}

// ---- Ajouter -------------------------------------------------------------------------------------------------------

function formulaireAjout(e, actuel) {
  const id = 'plan:ajout';
  const assistant = e.composants.some((c) => typeDe(c) === 'wizard');
  const onglets = e.composants.some((c) => typeDe(c) === 'tab');
  const a = e.ajouts ?? { boutons: [], lignes: [] };
  const sortes = [
    ...(e.chemins?.length ? [{ valeur: 'champ', libelle: 'Un champ' }] : []),
    { valeur: 'section', libelle: 'Une section' },
    ...(assistant ? [{ valeur: 'etape', libelle: 'Une étape' }] : [{ valeur: 'onglet', libelle: onglets ? 'Un onglet' : 'Des onglets : le premier' }]),
    ...(a.lignes.length ? [{ valeur: 'tableau', libelle: 'Un tableau de lignes' }] : []),
    ...(e.circuits?.length ? [{ valeur: 'delais', libelle: 'Les délais par étape' }] : []),
    ...(a.boutons.length ? [{ valeur: 'bouton', libelle: 'Un bouton' }] : []),
  ];
  const sorte = valeurDuPanneau(id, 'sorte', sortes[0].valeur) ?? sortes[0].valeur;
  const champs = [champ({ cle: `${id}:sorte`, nom: 'sorte', type: 'choix', label: 'Ajouter', valeur: sorte, options: sortes, recharger: true })];
  if (sorte === 'champ') {
    champs.push(champ({ cle: `${id}:chemin`, nom: 'chemin', type: 'choix', label: 'Champ de l\'objet', requis: true, placeholder: 'Choisir un champ', options: e.chemins.map((x) => ({ valeur: x.chemin, libelle: x.label })) }),
      champ({ cle: `${id}:libelle`, nom: 'libelle', label: 'Libellé (facultatif)', aide: 'Vide : celui de l\'objet.' }));
  } else if (sorte === 'tableau') champs.push(champ({ cle: `${id}:ligne`, nom: 'ligne', type: 'choix', label: 'Lignes à montrer', valeur: 0, options: a.lignes.map((x, i) => ({ valeur: i, libelle: x.label })) }));
  else if (sorte === 'delais') champs.push(champ({ cle: `${id}:objet`, nom: 'objet', type: 'choix', label: 'Circuit de', valeur: 0, options: e.circuits.map((x, i) => ({ valeur: i, libelle: x.label })), aide: 'Le temps que prend chaque étape : décisions, délai moyen et le plus long, à filtrer par période.' }));
  else if (sorte === 'bouton') champs.push(champ({ cle: `${id}:bouton`, nom: 'bouton', type: 'choix', label: 'Ce qu\'il fait', valeur: 0, options: a.boutons.map((x, i) => ({ valeur: i, libelle: x.label })) }));
  else champs.push(champ({ cle: `${id}:titre`, nom: 'titre', label: { section: 'Titre de la section', onglet: 'Nom de l\'onglet', etape: 'Nom de l\'étape' }[sorte], requis: true }));
  const pres = actuel ? ` Il se place d'après la ligne choisie, « ${libelleComposant(actuel).texte ?? libelleComposant(actuel).type} ».` : '';
  return formulaire({
    id, titre: 'Ajouter à l\'écran', element: elementEcran(e), bouton: 'Ajouter', rester: true, champs,
    aide: `Ce qui s'ajoute devient la ligne choisie, et se déplace ensuite.${pres}`,
    op: { construire: 'ajoutAuPlan', args: { choisi: actuel?.pointeur ?? null }, valeur: { sorte: '$sorte', chemin: '$chemin', libelle: '$libelle', titre: '$titre', ligne: '$ligne', bouton: '$bouton', objet: '$objet' } },
  });
}

// ---- Gestes de la page ---------------------------------------------------------------------------------------------

/**
 * Le rendu vient d'arriver pour une personne : le plan dit ce qu'elle ne voit pas. Rien n'est redessiné, pour ne prendre
 * ni le focus ni un texte en cours de saisie.
 */
export function rendreLePlanAuRendu() {
  const vus = dessines();
  for (const l of racine.querySelectorAll('[data-plan-lignes] [data-composant]')) {
    const absent = Boolean(vus) && !vus.has(l.dataset.composant);
    l.classList.toggle('est-absent', absent);
    l.querySelector('[data-absent]').textContent = absent ? ' (pas montré ici)' : '';
  }
  const reglage = racine.querySelector('[data-plan-reglages]');
  if (reglage) reglage.querySelector('[data-plan-absent]').hidden = !vus || vus.has(reglage.dataset.planReglages);
  poserLePlan();
}

/** Redessine le plan sur place (choix d'une ligne), sans toucher au rendu ni à son onglet ouvert. */
export function majPlan({ focus = false } = {}) {
  const e = ecranOuvert();
  const zone = racine.querySelector('[data-plan-ecran]');
  if (!e || !zone) return;
  const haut = zone.querySelector('[data-plan-lignes]')?.scrollTop ?? 0;
  const tmp = document.createElement('div');
  tmp.innerHTML = planEcran(e);
  zone.replaceWith(tmp.firstElementChild);
  contenuPerime();
  poserLePlan({ haut, focus });
}

const zoneRendue = () => racine.querySelector('[data-modele-apercu] .studio-fenetre');
const noeudRendu = (p) => zoneRendue()?.querySelector(`[data-noeud="${CSS.escape(p)}"]`) ?? null;

/** Après un dessin : la ligne choisie en vue dans le plan, son composant entouré dans le rendu (son onglet ouvert). */
export function poserLePlan({ haut = null, focus = false } = {}) {
  const e = ecranOuvert();
  if (!e) return;
  const c = choisi(e);
  const liste = racine.querySelector('[data-plan-lignes]');
  if (liste && haut !== null) liste.scrollTop = haut;
  const ligne = c && liste?.querySelector(`[data-composant="${CSS.escape(c.pointeur)}"]`);
  if (ligne) {
    const [a, b] = [liste.getBoundingClientRect(), ligne.getBoundingClientRect()];
    if (b.top < a.top || b.bottom > a.bottom) liste.scrollTop += b.top - a.top - a.height / 3;
    if (focus) ligne.querySelector('button').focus({ preventScroll: true });
  }
  zoneRendue()?.querySelectorAll('.est-noeud-choisi').forEach((x) => x.classList.remove('est-noeud-choisi'));
  const n = c && noeudRendu(c.pointeur);
  if (!n) return;
  for (let x = n; x && x !== zoneRendue(); x = x.parentElement) {
    if (x.localName === 'wf-tab') document.getElementById(x.getAttribute('aria-labelledby') ?? '')?.click();
    if (x.localName === 'wf-step') x.closest('.wf-wizard')?.querySelectorAll('.wf-wizard-go')[[...x.parentElement.children].filter((y) => y.localName === 'wf-step').indexOf(x)]?.click();
  }
  n.classList.add('est-noeud-choisi');
}

export function choisirComposant(pointeur, { focus = false } = {}) {
  const e = ecranOuvert();
  if (!e) return;
  etat.composantChoisi = { ecran: cleFiche(elementEcran(e)), pointeur };
  etat.confirmation = null;
  etat.panneauRegle = null;
  majPlan({ focus });
}

/** Envoie un geste de déplacement sur la ligne choisie ou glissée ; la ligne garde le focus à sa nouvelle place. */
async function envoyerDeplacement(e, c, args, source) {
  if (enLecture()) return;
  await seuleAction('plan-deplacer', source, async () => {
    const r = await envoyer({ element: elementEcran(e), operation: (f) => constructeurs.composant(f, { pointeur: c.pointeur, type: typeDe(c), ...args }) });
    if (r) majPlan({ focus: true });
  });
}

/** Actions du plan (data-action="plan-…"). */
export function agirPlan(action, bouton) {
  const e = ecranOuvert();
  if (!e) return;
  if (action === 'plan-choisir') { choisirComposant(bouton.dataset.element, { focus: true }); return; }
  const c = choisi(e);
  if (action === 'plan-deplacer' && c) envoyerDeplacement(e, c, { geste: bouton.dataset.sens }, bouton);
}

/** Clavier dans le plan : ↑ et ↓ passent d'une ligne à l'autre, Alt + ↑ ou ↓ déplace la ligne. */
export function clavierDuPlan(ev) {
  const ligne = ev.target.closest?.('[data-plan-lignes] [data-composant]');
  if (!ligne || !['ArrowUp', 'ArrowDown'].includes(ev.key) || ev.ctrlKey || ev.metaKey) return false;
  ev.preventDefault();
  const e = ecranOuvert();
  const c = e?.composants.find((x) => x.pointeur === ligne.dataset.composant);
  if (ev.altKey) {
    const sens = ev.key === 'ArrowUp' ? 'monter' : 'descendre';
    if (c && deplacerDUnCran(e.composants, c.pointeur, sens)) envoyerDeplacement(e, c, { geste: sens }, ligne);
    return true;
  }
  const lignes = [...ligne.parentElement.querySelectorAll('[data-composant]')];
  lignes[lignes.indexOf(ligne) + (ev.key === 'ArrowUp' ? -1 : 1)]?.querySelector('button').focus();
  return true;
}

/** Composant sous un point du rendu : le plus petit que le plan montre (le rendu est inerte, on compare les cadres). */
function composantSous(e, x, y) {
  const zone = zoneRendue();
  if (!zone) return null;
  const dedans = (el) => { const r = el.getBoundingClientRect(); return r.width && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom ? r.width * r.height : 0; };
  const onglet = [...zone.querySelectorAll('[role="tab"][aria-controls]')].find(dedans);
  if (onglet) { const p = document.getElementById(onglet.getAttribute('aria-controls'))?.getAttribute('data-noeud'); if (p) return p; }
  const visibles = new Set(planDeLEcran(e.composants).map((l) => l.pointeur));
  let mieux = null;
  for (const el of zone.querySelectorAll('[data-noeud]')) {
    const aire = visibles.has(el.dataset.noeud) ? dedans(el) : 0;
    if (aire && (!mieux || aire <= mieux.aire)) mieux = { aire, p: el.dataset.noeud };
  }
  return mieux?.p ?? null;
}
/** Clic dans le rendu de l'écran ouvert : le composant visé est choisi. Rend true si le clic était dans le rendu. */
export function cliquerRendu(ev) {
  if (!ev.target.closest('[data-ecran-organise] [data-modele-apercu] .studio-fenetre')) return false;
  const e = ecranOuvert();
  const p = e && composantSous(e, ev.clientX, ev.clientY);
  if (p) choisirComposant(p);
  return true;
}

// Glisser une ligne : la place visée se voit (un trait, ou le bloc entouré) ; un endroit impossible ne s'offre pas.
let glisse = null;
const effacerDepot = () => racine.querySelectorAll('[data-depot]').forEach((x) => x.removeAttribute('data-depot'));
function depotDe(ev) {
  const ligne = ev.target.closest?.('[data-plan-lignes] [data-composant]');
  const e = glisse && ligne ? ecranOuvert() : null;
  const cible = e?.composants.find((x) => x.pointeur === ligne.dataset.composant);
  if (!cible) return null;
  const r = ligne.getBoundingClientRect();
  const feuille = ['champ', 'bouton', 'tableau'].includes(natureDe(glisse));
  const dedans = recoit(cible) && !['onglet', 'etape'].includes(natureDe(glisse)) && (feuille || natureDe(cible) !== 'section');
  const ou = dedans ? 'debut' : ev.clientY < r.top + r.height / 2 ? 'avant' : 'apres';
  const p = placer(e.composants, glisse.pointeur, cible.pointeur, ou);
  return p.refus || p.surPlace ? null : { e, ligne, cible, ou };
}
export function glisserPlan(ev) {
  if (ev.type === 'dragstart') {
    const ligne = ev.target.closest?.('[data-plan-lignes] [data-composant]');
    glisse = ligne && !enLecture() ? ecranOuvert()?.composants.find((x) => x.pointeur === ligne.dataset.composant) ?? null : null;
    if (glisse) { ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', sujetDe(glisse)); }
    return;
  }
  if (!glisse) return;
  if (ev.type === 'dragend') { glisse = null; effacerDepot(); return; }
  const d = depotDe(ev);
  effacerDepot();
  if (!d) return;
  ev.preventDefault();
  if (ev.type === 'dragover') { ev.dataTransfer.dropEffect = 'move'; d.ligne.dataset.depot = d.ou; return; }
  const c = glisse;
  glisse = null;
  envoyerDeplacement(d.e, c, { geste: 'placer', cible: d.cible.pointeur, typeCible: typeDe(d.cible), ou: d.ou }, d.ligne);
}

// ---- Fiche ---------------------------------------------------------------------------------------------------------

/**
 * Surfaces de la fiche d'un écran : menu (supprimer l'écran), tête (garde, état, confirmation), propriétés (titre,
 * description, éditeur de wf) et le plan. Rend null sans composants lus.
 */
export function surfacesEcran(e) {
  if (!Array.isArray(e.composants)) return null;
  const element = elementEcran(e);
  const k = `ecran:${e.module}:${e.nom}`;
  const op = (changements) => ({ element, op: { op: 'modifierEcran', module: e.module, ecran: e.nom, changements } });
  const libelle = e.label ?? e.nom;
  const menu = menuActions({
    cle: k, sujet: `Écran « ${libelle} »`,
    actions: [{ action: 'saisie-geste', libelle: 'Supprimer l\'écran…', icone: 'trash', danger: true, donnees: { geste: JSON.stringify({ cle: `ecran:${e.nom}`, element, op: { op: 'supprimerEcran', module: e.module, ecran: e.nom }, cible: element, titre: `Supprimer l'écran « ${libelle} » ?`, ouvrir: { sorte: 'module', module: e.module, vue: 'ecrans' } }) } }],
  });
  return {
    menu,
    tete: `${bandeauGarde()}${statutSaisie(cleFiche(element))}${confirmation(`ecran:${e.nom}`)}`,
    proprietes: `<details class="studio-proprietes" data-proprietes-ecran><summary>Propriétés de l'écran</summary>
<div class="studio-formulaire-champs">
${champ({ cle: `${k}:title`, label: 'Titre', valeur: e.titreEcrit ?? '', vide: 'refus', saisie: op({ title: '$' }) })}
${champ({ cle: `${k}:description`, type: 'zone', label: 'Description', valeur: e.description ?? '', saisie: op({ description: '$' }) })}
</div>
${reglagesDeLEnTete(e, k, element)}
<p class="studio-petit" data-editeur-wf>${echapper(pluriel(e.composants.length, 'composant'))}. La mise en page fine (colonnes, largeurs) se fait dans l'éditeur de wf : exporter les écrans par <code>npm run ecrans-wf -- &lt;projet&gt; --catalogue … --sortie …</code>, les retoucher dans l'éditeur, puis les reprendre par <code>npm run ecrans-wf -- &lt;projet&gt; --catalogue … --importer &lt;app.json&gt;</code> : la reprise passe par le validateur, comme une saisie.</p>
</details>`,
    plan: planEcran(e),
  };
}
