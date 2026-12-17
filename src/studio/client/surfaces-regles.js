// Studio, client : surfaces de saisie des règles et des fonctionnalités (docs/conception-edition-directe.md, sections
// 6 et 8, décision 5 ; chantier 13, étape 8). Une règle se crée depuis le menu de sa fonctionnalité, ou depuis un champ
// de condition (transition, étape d'un circuit, filtre d'un accès, condition d'un composant d'écran) : de la
// bibliothèque avec ses paramètres en champs, « à développer » avec un texte, ou par la phrase guidée « membre est (ou
// n'est pas) valeur » ; jamais de formule. La définition est construite ici (dérivation `definitionRegle`), jamais
// montrée. Fiche d'une règle : libellé, description ou texte, message, paramètres, phrase guidée, supprimer. Fiche
// d'une fonctionnalité : libellé, description, créer une règle ; résumé d'un module : créer une fonctionnalité.
import { echapper } from './commun.js';
import { etat } from './etat.js';
import { cleFiche, ficheDe, moduleIndex } from './modele.js';
import {
  bandeauGarde, champ, confirmation, constructeurs, derivations, enLecture, formulaire, menuActions, statutSaisie, valeurDuPanneau,
} from './saisie.js';

const attr = (v) => echapper(JSON.stringify(v));
const MOTIF_REGLE = '^[a-z][A-Za-z0-9]*$';
const MESSAGE_REGLE = 'Un nom technique de règle s\'écrit d\'un seul mot, sans accent, la première lettre en minuscule (ex. soldeSuffisant).';
const MOTIF_FONCTIONNALITE = '^[a-z][a-z0-9]*(-[a-z0-9]+)*$';
const MESSAGE_FONCTIONNALITE = 'Un nom technique s\'écrit en minuscules, mots séparés par des tirets, sans accent (ex. demander-conge).';
/** Usages d'une règle (rules.schema.json), dits à l'analyste. */
const USAGES = [
  ['condition', 'Condition (vrai ou faux)'], ['validation', 'Contrôle d\'une saisie, avec un message'], ['filter', 'Restreint les données visibles'],
  ['approver', 'Désigne des approbateurs'], ['computation', 'Calcul d\'une valeur'],
];
/** Usages interchangeables (le validateur accepte l'un pour l'autre) : ceux qui rendent vrai ou faux. */
const BOOLEENS = new Set(['validation', 'condition', 'filter']);
const compatible = (usage, autre) => usage === autre || (BOOLEENS.has(usage) && BOOLEENS.has(autre));
const NOMBRES = new Set(['integer', 'decimal', 'amount']);
const COMPARAISONS = [{ valeur: '==', libelle: 'est' }, { valeur: '!=', libelle: 'n\'est pas' }];
const optionsDe = (paires) => paires.map(([valeur, libelle]) => ({ valeur, libelle }));

/** Nom technique tiré d'un libellé (« Solde suffisant » → soldeSuffisant), quand l'analyste n'en donne pas. */
export function nomDeRegle(libelle) {
  const mots = String(libelle ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  if (!mots.length) return null;
  let nom = mots.map((m, i) => (i ? m.charAt(0).toUpperCase() + m.slice(1).toLowerCase() : m.toLowerCase())).join('').slice(0, 48);
  if (!/^[a-z]/.test(nom)) nom = `regle${nom}`;
  return nom;
}

/** Phrase guidée d'une expression simple { "==" | "!=" : [{ var }, valeur] } : { membre, comparaison, valeur }, ou null. */
export function phraseGuidee(expr) {
  if (!expr || typeof expr !== 'object' || Array.isArray(expr)) return null;
  const [op, ...reste] = Object.keys(expr);
  if (reste.length || (op !== '==' && op !== '!=')) return null;
  const [gauche, droite] = Array.isArray(expr[op]) ? expr[op] : [];
  if (!gauche || typeof gauche.var !== 'string' || gauche.var.includes('.') || Object.keys(gauche).length !== 1) return null;
  if (droite !== null && typeof droite === 'object') return null;
  return { membre: gauche.var, comparaison: op, valeur: droite };
}

/** Champ de la valeur comparée, selon le type du membre choisi (oui ou non, valeur de la liste, nombre, texte). */
function champValeur({ cle, nom, membre, valeur, saisie }) {
  const commun = { cle, label: 'Valeur', requis: !saisie, ...(nom ? { nom } : {}), ...(saisie ? { saisie } : {}) };
  if (membre?.type === 'boolean') return champ({ ...commun, type: 'choix', valeur: valeur ?? true, options: [{ valeur: true, libelle: 'Oui' }, { valeur: false, libelle: 'Non' }], vide: 'refus' });
  if (membre?.valeurs?.length) return champ({ ...commun, type: 'choix', valeur: valeur ?? null, placeholder: 'Choisir une valeur', options: membre.valeurs.map((v) => ({ valeur: v.code, libelle: v.label })), vide: 'refus' });
  if (NOMBRES.has(membre?.type)) return champ({ ...commun, type: 'nombre', valeur: valeur ?? '', vide: 'refus' });
  return champ({ ...commun, valeur: valeur ?? '', vide: 'refus' });
}

/** Membres qu'une phrase guidée compare : les attributs (une relation se compare par une règle de la bibliothèque). */
const comparables = (membres) => (membres ?? []).filter((m) => m.type !== 'relation');

/**
 * Champ d'un paramètre d'une règle de la bibliothèque. Un paramètre « champ » se choisit parmi les champs de l'objet
 * (il vaut le nom du champ) ; le rôle de « Les membres d'un rôle », parmi les rôles du module ; un autre paramètre
 * désigne un champ de la fiche (il vaut { var: champ }). Le nom du champ du formulaire dit lequel : p_<nom> (valeur
 * telle quelle) ou pv_<nom> (valeur d'un champ de la fiche).
 */
function champParametre({ cle, regle, p, membres, roles, valeur, saisie }) {
  const role = regle.ref === 'roleMembers' && p.nom === 'role';
  const options = role ? roles.map((r) => ({ valeur: r.nom, libelle: r.label })) : membres.map((m) => ({ valeur: m.nom, libelle: m.label }));
  const parVar = !role && !p.champ;
  return champ({
    cle, type: 'choix', label: `${p.description ?? p.nom}${p.requis ? '' : ' (facultatif)'}`, valeur: valeur ?? null, placeholder: role ? 'Choisir un rôle' : 'Choisir un champ',
    options, requis: Boolean(p.requis) && !saisie, ...(saisie ? { saisie } : { nom: `${parVar ? 'pv' : 'p'}_${p.nom}` }),
  });
}

// ---- Création d'une règle ----------------------------------------------------------------------------------------

/**
 * Formulaire « Créer une règle ». `choix` : la fiche d'une fonctionnalité du module (objets et leurs champs typés,
 * bibliothèque, rôles). `ctx` : { id, module, fonctionnalite? (sinon un choix parmi `fonctionnalites`), usage? (sinon
 * un choix), entite? (undefined : un choix ; null : sans objet), element (fiche qui garde la saisie), suite?, sujet? }.
 */
export function formulaireNouvelleRegle(choix, ctx, { imbrique = false } = {}) {
  const { id } = ctx;
  const v = (nom, defaut) => valeurDuPanneau(id, nom, defaut);
  const entites = choix?.entitesModule ?? [];
  const usage = ctx.usage ?? v('usage', 'condition');
  const nomEntite = ctx.entite !== undefined ? ctx.entite : v('entite', null);
  const entite = entites.find((e) => e.nom === nomEntite) ?? null;
  const membres = entite?.membres ?? [];
  const bib = (choix?.bibliotheque ?? []).filter((r) => compatible(usage, r.usage) && (entite || r.params.every((p) => r.ref === 'roleMembers' || !p.requis)));
  const sortes = [
    ...(BOOLEENS.has(usage) && comparables(membres).length ? [{ valeur: 'simple', libelle: `Condition simple : un champ de « ${entite.label} » est (ou n'est pas) une valeur` }] : []),
    ...bib.map((r) => ({ valeur: r.ref, libelle: `De la bibliothèque : ${r.label}${r.source ? ` (${r.source})` : ''}` })),
    { valeur: 'aDevelopper', libelle: 'À développer : décrite en langage naturel, écrite par un développeur' },
  ];
  let sorte = v('sorteRegle', null);
  if (!sortes.some((s) => s.valeur === sorte)) sorte = sortes[0].valeur;
  const k = `regle-nouvelle:${id}`;
  const champs = [
    champ({ cle: `${k}:label`, nom: 'label', label: 'Libellé', requis: true, valeur: v('label', '') }),
    champ({ cle: `${k}:nom`, nom: 'nomRegle', label: 'Nom technique', valeur: v('nomRegle', ''), motif: MOTIF_REGLE, messageMotif: MESSAGE_REGLE, aide: 'Vide : tiré du libellé (ex. soldeSuffisant).' }),
  ];
  if (!ctx.fonctionnalite) {
    const fcts = ctx.fonctionnalites ?? [];
    champs.push(champ({ cle: `${k}:fct`, nom: 'fonctionnalite', type: 'choix', label: 'Fonctionnalité qui la range', requis: true, valeur: v('fonctionnalite', fcts[0]?.nom ?? null), options: fcts.map((f) => ({ valeur: f.nom, libelle: f.label })) }));
  }
  if (!ctx.usage) champs.push(champ({ cle: `${k}:usage`, nom: 'usage', type: 'choix', label: 'Usage', valeur: usage, options: optionsDe(USAGES), recharger: true }));
  if (ctx.entite === undefined) champs.push(champ({ cle: `${k}:entite`, nom: 'entite', type: 'choix', label: 'Objet sur lequel elle porte', valeur: nomEntite, placeholder: 'Aucun objet', options: entites.map((e) => ({ valeur: e.nom, libelle: e.label })), recharger: true }));
  champs.push(champ({ cle: `${k}:sorte`, nom: 'sorteRegle', type: 'choix', label: 'Sorte de règle', valeur: sorte, options: sortes, recharger: true }));
  if (sorte === 'aDevelopper') {
    champs.push(champ({ cle: `${k}:texte`, nom: 'texte', type: 'zone', label: 'Ce que fait la règle (texte pour le développeur)', requis: true, valeur: v('texte', '') }));
  } else if (sorte === 'simple') {
    const liste = comparables(membres);
    const nomMembre = liste.some((m) => m.nom === v('membre')) ? v('membre') : liste[0].nom;
    const membre = liste.find((m) => m.nom === nomMembre);
    champs.push(`<div class="studio-phrase-guidee" role="group" aria-label="Phrase de la condition">
${champ({ cle: `${k}:membre`, nom: 'membre', type: 'choix', label: 'Le champ', requis: true, valeur: nomMembre, options: liste.map((m) => ({ valeur: m.nom, libelle: m.label })), recharger: true })}
${champ({ cle: `${k}:comparaison`, nom: 'comparaison', type: 'choix', label: 'Comparaison', valeur: v('comparaison', '=='), options: COMPARAISONS })}
${champValeur({ cle: `${k}:valeur:${nomMembre}`, nom: 'valeur', membre, valeur: v('valeur') })}
</div>`);
  } else {
    const regle = bib.find((r) => r.ref === sorte);
    if (regle.description) champs.push(`<p class="studio-petit" data-description-bibliotheque>${echapper(regle.description)}</p>`);
    for (const p of regle.params) {
      champs.push(champParametre({ cle: `${k}:p:${sorte}:${p.nom}`, regle, p, membres, roles: choix?.rolesModule ?? [], valeur: v(`${p.champ || (regle.ref === 'roleMembers' && p.nom === 'role') ? 'p' : 'pv'}_${p.nom}`) }));
    }
  }
  if (usage === 'validation') champs.push(champ({ cle: `${k}:message`, nom: 'message', label: 'Message montré quand elle n\'est pas respectée', requis: true, valeur: v('message', '') }));
  if (sorte !== 'aDevelopper') champs.push(champ({ cle: `${k}:description`, nom: 'description', type: 'zone', label: 'Description (facultative)', valeur: v('description', '') }));
  return formulaire({
    id, titre: ctx.sujet ? `Créer une règle : ${ctx.sujet}` : 'Créer une règle', element: ctx.element, bouton: 'Créer la règle', imbrique,
    aide: ctx.suite ? 'La règle est créée dans le brouillon, puis choisie ici.' : 'Elle se range dans la fonctionnalité ; son nom technique ne se change plus ensuite.',
    champs,
    op: { op: 'ajouterRegle', module: ctx.module, fonctionnalite: ctx.fonctionnalite ?? '$fonctionnalite', regle: '$nomRegle', definition: '$definitionRegle' },
    ...(ctx.suite ? { suite: ctx.suite } : {}),
    contexte: { regle: { usage, entite: nomEntite } },
  });
}

/** Définition d'une règle créée, construite par sa sorte et ses champs (jamais saisie en JSON). */
derivations.push((lues, _element, contexte) => {
  if (!contexte?.regle) return {};
  const usage = lues.usage ?? contexte.regle.usage;
  const entite = lues.entite !== undefined ? lues.entite : contexte.regle.entite;
  const nom = lues.nomRegle ?? nomDeRegle(lues.label);
  if (!nom) return { erreurDerivee: 'Donnez un libellé à la règle : son nom technique en est tiré.' };
  const def = { label: lues.label, usage, ...(entite ? { entity: entite } : {}) };
  const sorte = lues.sorteRegle;
  if (sorte === 'aDevelopper') Object.assign(def, { toImplement: true, description: lues.texte });
  else {
    if (lues.description) def.description = lues.description;
    if (sorte === 'simple') {
      if (lues.membre === undefined || lues.valeur === undefined) return { erreurDerivee: 'Complétez la phrase : le champ et la valeur.' };
      def.expr = { [lues.comparaison ?? '==']: [{ var: lues.membre }, lues.valeur] };
    } else {
      def.rule = sorte;
      const avec = {};
      for (const [cle, valeur] of Object.entries(lues)) {
        if (valeur === undefined) continue;
        if (cle.startsWith('p_')) avec[cle.slice(2)] = valeur;
        else if (cle.startsWith('pv_')) avec[cle.slice(3)] = { var: valeur };
      }
      if (Object.keys(avec).length) def.with = avec;
    }
  }
  if (usage === 'validation' && lues.message) def.message = lues.message;
  return { nomRegle: nom, definitionRegle: def };
});

/** Fonctionnalité dont la page lit la fiche pour les choix d'une règle à créer (celle donnée, sinon la première du module). */
export const fonctionnaliteDesChoix = (ctx) => ctx.fonctionnalite ?? ctx.fonctionnalites?.[0]?.nom ?? moduleIndex(ctx.module)?.fonctionnalites?.[0]?.nom ?? null;

/**
 * « Créer une règle… » près d'un champ de condition (étape 8) : le bouton, ou le formulaire imbriqué s'il est ouvert
 * (etat.panneauRegle). Ses choix viennent de la fiche d'une fonctionnalité du module, lue à l'ouverture. `ctx` : voir
 * formulaireNouvelleRegle ; sans `fonctionnalite`, la règle se range dans une fonctionnalité choisie (fonctionnalités
 * du module, par l'index).
 */
export function zoneNouvelleRegle(ctx) {
  const plein = { ...ctx, ...(ctx.fonctionnalite ? {} : { fonctionnalites: ctx.fonctionnalites ?? (moduleIndex(ctx.module)?.fonctionnalites ?? []).map((f) => ({ nom: f.nom, label: f.label })) }) };
  if (etat.panneauRegle?.id !== ctx.id) {
    if (enLecture()) return '';
    const ouvrir = { id: ctx.id, module: ctx.module, fonctionnalite: fonctionnaliteDesChoix(plein) };
    return `<div class="studio-actions studio-creer-regle"><wf-button ghost icon="plus" data-action="regle-ouvrir" data-regle="${attr(ouvrir)}">Créer une règle…${ctx.sujet ? `<span class="wf-sr"> ${echapper(`pour ${ctx.sujet}`)}</span>` : ''}</wf-button></div>`;
  }
  const choix = ficheDe({ sorte: 'fonctionnalite', module: ctx.module, nom: etat.panneauRegle.fonctionnalite });
  if (!choix || choix.erreur) return `<p class="studio-petit" data-regle-chargement>${choix?.erreur ? echapper(choix.erreur) : 'Lecture des règles possibles…'}</p>`;
  return `<div class="studio-regle-imbriquee">${formulaireNouvelleRegle(choix, plein, { imbrique: true })}</div>`;
}

// ---- Fiche d'une règle ---------------------------------------------------------------------------------------------

/** Paramètre d'une règle de la bibliothèque changé : `with` reconstruit en entier sur la fiche que la page tient. */
constructeurs.regleParametre = (f, { param, parVar }, valeur) => {
  if (!f?.definition) return { erreur: 'cette règle n\'existe plus' };
  const avec = { ...(f.definition.with ?? {}) };
  if (valeur === null) delete avec[param]; else avec[param] = parVar ? { var: valeur } : valeur;
  return { op: 'modifierRegle', module: f.module, regle: f.nom, changements: { with: Object.keys(avec).length ? avec : null } };
};

/** Une partie de la phrase guidée changée : l'expression reconstruite sur la fiche que la page tient. */
constructeurs.reglePhrase = (f, { partie }, valeur) => {
  const p = phraseGuidee(f?.definition?.expr);
  if (!p) return { erreur: 'la condition de cette règle a changé : relisez-la' };
  const suite = { ...p, [partie]: valeur };
  // Un autre champ : la valeur comparée ne vaut plus rien, elle est reprise du nouveau champ (oui, première valeur…).
  if (partie === 'membre') {
    const m = (f.membres ?? []).find((x) => x.nom === valeur);
    suite.valeur = m?.type === 'boolean' ? true : m?.valeurs?.length ? m.valeurs[0].code : NOMBRES.has(m?.type) ? 0 : '';
  }
  if (valeur === null && partie !== 'valeur') return { erreur: 'choisissez une valeur' };
  return { op: 'modifierRegle', module: f.module, regle: f.nom, changements: { expr: { [suite.comparaison]: [{ var: suite.membre }, suite.valeur] } } };
};

/** Élément d'une règle (sa fiche garde ses saisies). */
export const elementRegle = (x) => ({ sorte: 'regle', module: x.module, fonctionnalite: x.fonctionnalite, nom: x.nom });

/**
 * Surfaces de la fiche d'une règle : menu (supprimer), tête (garde, ligne d'état, confirmation), propriétés (libellé,
 * description ou texte, message, paramètres, phrase guidée). Rend null sans définition.
 */
export function surfacesRegle(x) {
  const def = x.definition;
  if (!def || typeof def !== 'object') return null;
  const element = elementRegle(x);
  const cle = cleFiche(element);
  const k = `regle:${x.module}:${x.nom}`;
  const op = (changements) => ({ element, op: { op: 'modifierRegle', module: x.module, regle: x.nom, changements } });
  const libelle = def.label ?? x.nom;
  const menu = menuActions({
    cle: k, sujet: libelle,
    actions: [{ action: 'saisie-geste', libelle: 'Supprimer la règle…', icone: 'trash', danger: true, donnees: { geste: JSON.stringify({ cle: `regle:${x.nom}`, element, op: { op: 'supprimerRegle', module: x.module, regle: x.nom }, cible: element, titre: `Supprimer la règle « ${libelle} » ?`, ouvrir: { sorte: 'fonctionnalite', module: x.module, nom: x.fonctionnalite } }) } }],
  });
  const champs = [
    champ({ cle: `${k}:label`, label: 'Libellé', valeur: def.label ?? '', vide: 'refus', saisie: op({ label: '$' }) }),
    def.toImplement
      ? champ({ cle: `${k}:description`, type: 'zone', label: 'Ce que fait la règle (texte pour le développeur)', valeur: def.description ?? '', vide: 'refus', saisie: op({ description: '$' }) })
      : champ({ cle: `${k}:description`, type: 'zone', label: 'Description', valeur: def.description ?? '', saisie: op({ description: '$' }) }),
  ];
  if (def.usage === 'validation' || def.message !== undefined) {
    champs.push(champ({ cle: `${k}:message`, label: 'Message montré quand elle n\'est pas respectée', valeur: def.message ?? '', vide: def.usage === 'validation' ? 'refus' : 'null', saisie: op({ message: '$' }) }));
  }
  let reglage = '';
  if (typeof def.rule === 'string' && x.appelee) {
    const regle = x.appelee;
    const params = regle.params.map((p) => {
      const role = regle.ref === 'roleMembers' && p.nom === 'role';
      const parVar = !role && !p.champ;
      const brut = def.with?.[p.nom];
      const valeur = parVar ? (brut && typeof brut === 'object' && typeof brut.var === 'string' ? brut.var : null) : (typeof brut === 'string' ? brut : null);
      return champParametre({ cle: `${k}:p:${p.nom}`, regle, p, membres: x.membres ?? [], roles: x.rolesModule ?? [], valeur, saisie: { element, construire: 'regleParametre', args: { param: p.nom, parVar } } });
    }).join('\n');
    reglage = `<fieldset class="studio-groupe-cases" data-parametres-regle><legend>${echapper(`Règle de la bibliothèque : ${regle.label}`)}</legend>
${regle.description ? `<p class="studio-petit">${echapper(regle.description)}</p>` : ''}
${params || '<p class="studio-petit">Elle ne prend aucun paramètre.</p>'}
</fieldset>`;
  } else if (def.expr !== undefined) {
    const p = phraseGuidee(def.expr);
    const membres = comparables(x.membres);
    const membre = p ? membres.find((m) => m.nom === p.membre) : null;
    if (p && membre) {
      const s = (partie) => ({ element, construire: 'reglePhrase', args: { partie } });
      reglage = `<fieldset class="studio-phrase-guidee" data-phrase-guidee><legend>La condition, en phrase</legend>
${champ({ cle: `${k}:membre`, type: 'choix', label: 'Le champ', valeur: p.membre, options: membres.map((m) => ({ valeur: m.nom, libelle: m.label })), vide: 'refus', saisie: s('membre') })}
${champ({ cle: `${k}:comparaison`, type: 'choix', label: 'Comparaison', valeur: p.comparaison, options: COMPARAISONS, vide: 'refus', saisie: s('comparaison') })}
${champValeur({ cle: `${k}:valeur:${p.membre}`, membre, valeur: p.valeur, saisie: s('valeur') })}
</fieldset>`;
    } else {
      reglage = '<p class="studio-petit" data-expression-lecture>Cette condition est une expression écrite par l\'assistant : elle se lit ci-dessous, et se change par « Proposer un changement ».</p>';
    }
  }
  return {
    menu,
    tete: `${bandeauGarde()}${statutSaisie(cle)}${confirmation(`regle:${x.nom}`)}`,
    proprietes: `<details class="studio-proprietes" data-proprietes-regle open><summary>Propriétés de la règle</summary>
<div class="studio-formulaire-champs">
${champs.join('\n')}
</div>
${reglage}
</details>`,
  };
}

// ---- Fonctionnalité ------------------------------------------------------------------------------------------------

/** Surfaces de la fiche d'une fonctionnalité : menu (créer une règle), tête (garde, état, formulaire), libellé et description. */
export function surfacesFonctionnalite(f) {
  const element = { sorte: 'fonctionnalite', module: f.module, nom: f.nom };
  const cle = cleFiche(element);
  const k = `fonctionnalite:${f.module}:${f.nom}`;
  const id = `regle-nouvelle:${f.nom}`;
  const op = (changements) => ({ element, op: { op: 'modifierFonctionnalite', module: f.module, fonctionnalite: f.nom, changements } });
  const menu = menuActions({
    cle: k, sujet: f.label,
    actions: [{ action: 'panneau-ouvrir', libelle: 'Créer une règle', icone: 'plus', donnees: { panneau: id } }],
  });
  const panneau = etat.panneau === id ? formulaireNouvelleRegle(f, { id, module: f.module, fonctionnalite: f.nom, element }) : '';
  return {
    menu,
    tete: `${bandeauGarde()}${statutSaisie(cle)}${panneau}`,
    proprietes: `<details class="studio-proprietes" data-proprietes-fonctionnalite open><summary>Propriétés de la fonctionnalité</summary>
<div class="studio-formulaire-champs">
${champ({ cle: `${k}:label`, label: 'Libellé', valeur: f.label ?? '', vide: 'refus', saisie: op({ label: '$' }) })}
${champ({ cle: `${k}:description`, type: 'zone', label: 'Description', valeur: f.description ?? '', saisie: op({ description: '$' }) })}
</div>
</details>`,
  };
}

/** Résumé d'un module (vue « Fonctionnalités et règles ») : créer une fonctionnalité. */
export function surfaceNouvelleFonctionnalite(module) {
  if (!moduleIndex(module) || moduleIndex(module).catalogue) return '';
  const element = { sorte: 'module', module };
  const id = 'fonctionnalite-nouvelle';
  const cle = cleFiche(element);
  const bouton = `<div class="studio-actions"><wf-button ghost icon="plus" data-action="panneau-ouvrir" data-panneau="${id}"${enLecture() ? ' disabled' : ''}>Créer une fonctionnalité</wf-button></div>`;
  const form = etat.panneau === id ? formulaire({
    id, titre: 'Créer une fonctionnalité', element, bouton: 'Créer la fonctionnalité',
    aide: 'Ses écrans, ses règles et son cycle de vie s\'ajoutent ensuite ; un rôle y accède par la vue « Droits ».',
    champs: [
      champ({ cle: `${id}:nom`, nom: 'fonctionnalite', label: 'Nom technique', requis: true, motif: MOTIF_FONCTIONNALITE, messageMotif: MESSAGE_FONCTIONNALITE, aide: 'Ex. demander-conge' }),
      champ({ cle: `${id}:label`, nom: 'label', label: 'Libellé', requis: true }),
      champ({ cle: `${id}:description`, nom: 'description', type: 'zone', label: 'Description (facultative)' }),
    ],
    op: { op: 'ajouterFonctionnalite', module, fonctionnalite: '$fonctionnalite', label: '$label', description: '$description' },
  }) : bouton;
  return `<section class="studio-surface" data-surface-fonctionnalites="${echapper(module)}" aria-label="Saisies des fonctionnalités du module">${bandeauGarde()}${statutSaisie(cle)}${form}</section>`;
}

/** Contrôle exporté pour les tests : l'usage de la règle créée est-il compatible avec celui qu'on demande ? */
export const usageCompatible = compatible;
