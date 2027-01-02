// Lieux et libellés lisibles : ce qui permet de parler à l'analyste en termes du modèle (« Écran
// « Réservations à valider », champ « Motif de rejet » ») plutôt qu'en fichiers et pointeurs JSON.
// Partagé par les résumés des changements (src/comparaison.js), le studio et la commande valider.
//
// Tout part d'une fonction lire(fichier) qui rend le document d'un fichier du projet (chemin relatif,
// comme les clés d'un espace) ou undefined : sans documents, on retombe sur les noms techniques.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { segments } from './pointeurs.js';
import { libelleDEtape } from './delais.js';
import { analyserColonne, libelleColonne, listeDe } from './agregats.js';
import { CAPACITES_DU_NOYAU } from './capacites.js';

export const guillemets = (texte) => `« ${texte} »`;

/** Liste « « a », « b » et « c » ». */
export function enumerer(valeurs, conjonction = 'et') {
  const v = valeurs.map((x) => guillemets(x));
  return v.length <= 1 ? v.join('') : `${v.slice(0, -1).join(', ')} ${conjonction} ${v.at(-1)}`;
}

/** « 1 changement », « 2 changements ». */
export const pluriel = (n, un, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;

// Genre grammatical : m, f, mp, fp.
const ACCORDS = { m: '', f: 'e', mp: 's', fp: 'es' };
/** Participe accordé : accord('ajouté', 'f') → « ajoutée ». */
export const accord = (participe, genre = 'm') => `${participe}${ACCORDS[genre] ?? ''}`;
/** Article défini : « la carte », « l'écran », « les colonnes ». */
export function article(nom, genre = 'm') {
  if (genre === 'mp' || genre === 'fp') return `les ${nom}`;
  if (/^[aeiouyéèêàâîôûh]/i.test(nom)) return `l'${nom}`;
  return `${genre === 'f' ? 'la' : 'le'} ${nom}`;
}

/** Composants wf (et ajouts de la plateforme) : nom en français et genre. */
export const COMPOSANTS = {
  field: ['champ', 'm'], input: ['zone de saisie', 'f'], select: ['liste déroulante', 'f'], checkbox: ['case à cocher', 'f'],
  radio: ['choix exclusif', 'm'], switch: ['interrupteur', 'm'], button: ['bouton', 'm'], table: ['tableau', 'm'], list: ['liste', 'f'],
  card: ['carte', 'f'], columns: ['colonnes', 'fp'], col: ['colonne', 'f'], row: ['ligne', 'f'], heading: ['titre', 'm'],
  tabs: ['onglets', 'mp'], tab: ['onglet', 'm'], modal: ['fenêtre', 'f'], drawer: ['panneau', 'm'], kpi: ['indicateur', 'm'], chart: ['graphique', 'm'],
  badge: ['badge', 'm'], alert: ['alerte', 'f'], note: ['note', 'f'], placeholder: ['espace réservé', 'm'], stepper: ['suite d\'étapes', 'f'],
  dropdown: ['menu déroulant', 'm'], toast: ['message', 'm'], avatar: ['avatar', 'm'], accordion: ['accordéon', 'm'],
  progress: ['barre de progression', 'f'], timeline: ['chronologie', 'f'], empty: ['message d\'absence', 'm'], toolbar: ['barre d\'outils', 'f'],
  breadcrumb: ['fil d\'Ariane', 'm'], icon: ['icône', 'f'], specs: ['fiche', 'f'], states: ['états', 'mp'], state: ['état', 'm'],
  flow: ['schéma', 'm'], nav: ['barre de navigation', 'f'], sidebar: ['menu latéral', 'm'], layout: ['mise en page', 'f'],
  marker: ['repère', 'm'], device: ['appareil', 'm'],
};
export const nomComposant = (type) => COMPOSANTS[type] ?? [`composant ${type}`, 'm'];

/** Un nœud d'écran au format wf : objet à une clé (le type du composant). */
export function typeNoeud(n) {
  if (!n || typeof n !== 'object' || Array.isArray(n)) return null;
  const cles = Object.keys(n);
  return cles.length === 1 ? cles[0] : null;
}
/** Vrai pour un nœud de composant : une clé dont la valeur est un objet de propriétés. */
export function estNoeud(n) {
  const t = typeNoeud(n);
  return Boolean(t) && n[t] !== null && typeof n[t] === 'object' && !Array.isArray(n[t]);
}
export const proprietesNoeud = (n) => {
  const p = n?.[typeNoeud(n)];
  return p && typeof p === 'object' && !Array.isArray(p) ? p : {};
};

const premiereMajuscule = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const derniere = (chemin) => chemin.split('/').at(-1);

/** Lecture des libellés du modèle à partir de lire(fichier). */
export function libelles(lire = () => undefined) {
  const domaine = (module) => lire(`modules/${module}/domain.json`);
  const separer = (module, ref) => (typeof ref === 'string' && ref.includes(':') ? ref.split(':') : [module, ref]);
  const definitionEntite = (module, nom) => {
    const [m, n] = separer(module, nom);
    return { module: m, nom: n, def: domaine(m)?.entities?.[n] };
  };
  const entite = (module, nom) => definitionEntite(module, nom).def?.label?.singular ?? nom;
  /**
   * Libellé d'un attribut ou d'une relation, éventuellement au bout d'un chemin : « Salle › Nom » pour
   * salle.nom (chaque maillon garde son libellé, sinon son nom). Chemin introuvable : rendu tel quel.
   */
  const membre = (module, nomEntite, chemin) => {
    let courant = definitionEntite(module, nomEntite);
    const parties = String(chemin).split('.');
    const libellesParties = [];
    for (const [i, p] of parties.entries()) {
      const def = courant.def?.attributes?.[p] ?? courant.def?.relations?.[p];
      if (!def) return chemin;
      libellesParties.push(def.label ?? p);
      if (i === parties.length - 1) return libellesParties.join(' › ');
      if (!def.target) return chemin;
      courant = definitionEntite(courant.module, def.target);
    }
    return chemin;
  };
  const enumeration = (module, nom) => {
    const [m, n] = separer(module, nom);
    return domaine(m)?.enums?.[n];
  };
  /** Libellé d'un code d'une énumération du module (valeur d'un paramètre de type enum…), sinon le code. */
  const codeEnumeration = (module, nomEnum, code) => {
    const e = typeof nomEnum === 'string' ? enumeration(module, nomEnum) : null;
    const v = Array.isArray(e?.values) ? e.values.find((x) => x.code === code) : null;
    return v?.label ?? code;
  };
  /** Libellé d'une valeur d'énumération (état d'un workflow…). */
  const valeur = (module, nomEntite, attribut, code) => {
    const { module: m, def } = definitionEntite(module, nomEntite);
    const nomEnum = def?.attributes?.[attribut]?.enum;
    const e = nomEnum && enumeration(m, nomEnum);
    const v = Array.isArray(e?.values) ? e.values.find((x) => x.code === code) : null;
    return v?.label ?? code;
  };
  const typeDe = (module, def, TYPES) => {
    if (def.type === 'enum') return `liste ${guillemets(enumeration(module, def.enum)?.label ?? def.enum)}`;
    if (def.type === 'reference') return `liste de référence ${guillemets(entite(module, def.reference))}`;
    return TYPES?.[def.type] ?? def.type;
  };
  const fonctionnalite = (module, nom) => lire(`modules/${module}/features/${nom}/feature.json`)?.label ?? nom;
  const role = (module, nom) => {
    const [m, n] = separer(module, nom);
    return lire(`modules/${m}/roles.json`)?.roles?.[n]?.label ?? nom;
  };
  /** Règle d'un module, cherchée dans les rules.json de ses fonctionnalités (libellé). */
  const regle = (module, nom, fonctionnalites = []) => {
    if (nom.includes(':')) return nom;
    for (const f of fonctionnalites) {
      const r = lire(`modules/${module}/features/${f}/rules.json`)?.rules?.[nom];
      if (r) return r.label ?? nom;
    }
    const mod = lire(`modules/${module}/module.json`);
    for (const f of mod?.features ?? []) {
      const r = lire(`modules/${module}/features/${f}/rules.json`)?.rules?.[nom];
      if (r) return r.label ?? nom;
    }
    return nom;
  };
  const evenement = (module, nom) => {
    const [m, n] = separer(module, nom);
    return lire(`modules/${m}/events.json`)?.events?.[n]?.label ?? nom;
  };
  const notification = (module, nom) => lire(`modules/${module}/notifications.json`)?.notifications?.[nom]?.label ?? nom;
  /** Paramètre applicatif (settings.json) : son libellé, sinon son nom (docs/conception-parametres.md). */
  const parametre = (module, nom) => {
    const [m, n] = separer(module, nom);
    return lire(`modules/${m}/settings.json`)?.settings?.[n]?.label ?? nom;
  };
  const module = (nom) => lire(`modules/${nom}/module.json`)?.label ?? nom;
  const action = (module, nom) => {
    for (const f of lire(`modules/${module}/module.json`)?.features ?? []) {
      const a = lire(`modules/${module}/features/${f}/actions.json`)?.actions?.[nom];
      if (a) return a.label ?? nom;
    }
    return nom;
  };
  return { entite, membre, valeur, codeEnumeration, typeDe, fonctionnalite, role, regle, action, evenement, notification, parametre, module, definitionEntite };
}

/**
 * Entité à laquelle se rapportent les attributs d'un composant d'écran : son entity, la cible de sa
 * relation, sinon celle de l'écran (même convention que les références des écrans).
 */
export function entiteDuComposant(L, module, ecran, ancetres) {
  let entite = ecran?.entity;
  for (const n of ancetres) {
    const p = proprietesNoeud(n);
    if (p.entity) entite = p.entity;
    else if (p.relation && entite) {
      const { def } = L.definitionEntite(module, entite);
      entite = def?.relations?.[p.relation]?.target ?? entite;
    }
  }
  return entite;
}

/** Libellé d'un composant : son libellé, son titre, son texte, sinon celui de l'attribut relié. */
export function libelleComposant(L, module, ecran, noeud, ancetres = []) {
  const p = proprietesNoeud(noeud);
  if (typeof p.label === 'string') return p.label;
  if (typeof p.title === 'string') return p.title;
  if (typeof p.content === 'string') return p.content;
  if (typeof p.bind === 'string') {
    const entite = entiteDuComposant(L, module, ecran, [...ancetres, noeud]);
    return entite ? L.membre(module, entite, p.bind) : p.bind;
  }
  if (typeof p.text === 'string') return p.text;
  return null;
}

/** « champ « Motif de rejet » », « colonnes ». */
export function decrireComposant(L, module, ecran, noeud, ancetres = []) {
  const [nom] = nomComposant(typeNoeud(noeud));
  const libelle = libelleComposant(L, module, ecran, noeud, ancetres);
  const agregat = decrireAgregat(L, module, ecran, noeud, ancetres);
  return `${nom}${libelle ? ` ${guillemets(libelle)}` : ''}${agregat ? ` (${agregat})` : ''}`;
}

/** Ce que calcule un composant agrégé : « Nombre, Jours ouvrés (total) par Agent › Structure », ou null. */
function decrireAgregat(L, module, ecran, noeud, ancetres) {
  const p = proprietesNoeud(noeud);
  if (p.measure === undefined) return null;
  const entite = entiteDuComposant(L, module, ecran, [...ancetres, noeud]);
  const libelle = (texte, sorte) => {
    const col = analyserColonne(texte, sorte);
    if (!col) return texte;
    return libelleColonne(col, libelleDEtape(p.source, col.chemin) ?? (col.chemin && entite ? L.membre(module, entite, col.chemin) : undefined));
  };
  const mesures = listeDe(p.measure).map((m) => libelle(m, 'measure')).join(', ');
  const groupes = listeDe(p.group).map((g) => libelle(g, 'group')).join(' et ');
  return groupes ? `${mesures} par ${groupes}` : mesures;
}

/** « de la carte », « du tableau », « de l'onglet », « des colonnes ». */
export function deArticle(nom, genre = 'm') {
  if (genre === 'mp' || genre === 'fp') return `des ${nom}`;
  if (/^[aeiouyéèêàâîôûh]/i.test(nom)) return `de l'${nom}`;
  return genre === 'f' ? `de la ${nom}` : `du ${nom}`;
}

/**
 * Composant englobant le plus proche qui porte un libellé (carte, onglet…), pour situer un composant :
 * « dans la carte « Détail » » (préposition « dans ») ou « de la carte « Détail » » (« de »).
 */
export function contexteComposant(L, module, ecran, ancetres, preposition = 'dans') {
  for (let i = ancetres.length - 1; i >= 0; i -= 1) {
    const n = ancetres[i];
    const p = proprietesNoeud(n);
    if (typeof p.title === 'string' || typeof p.label === 'string') {
      const [nom, genre] = nomComposant(typeNoeud(n));
      return `${preposition === 'de' ? deArticle(nom, genre) : `dans ${article(nom, genre)}`} ${guillemets(p.title ?? p.label)}`;
    }
  }
  return null;
}

/** Suit un pointeur dans le contenu d'un écran : nœuds traversés (du plus haut au plus profond). */
export function noeudsSurLeChemin(ecran, morceaux) {
  const noeuds = [];
  let courant = ecran;
  for (const s of morceaux) {
    if (courant === null || typeof courant !== 'object') break;
    courant = Array.isArray(courant) ? courant[Number(s)] : courant[s];
    if (estNoeud(courant)) noeuds.push(courant);
  }
  return noeuds;
}

/**
 * Décrit en termes du modèle l'endroit désigné par un fichier du projet et un pointeur JSON :
 * « Entité « Réservation », attribut « motif » », « Écran « Réservations à valider », champ « Objet » ».
 * Sans document lisible, les noms techniques remplacent les libellés.
 */
export function decrireLieu(fichier, chemin = '', lire = () => undefined) {
  const L = libelles(lire);
  let s;
  try { s = segments(chemin ?? ''); } catch { s = []; }
  const doc = lire(fichier);
  const parties = [];
  const ajouter = (texte) => { if (texte) parties.push(texte); };

  if (fichier === 'app.json') {
    ajouter('Manifeste du projet');
    if (s[0] === 'modules' && s[2] !== undefined) {
      const m = doc?.modules?.[s[1]]?.[s[2]];
      ajouter(`${s[1] === 'catalog' ? 'module du catalogue' : 'module'} ${guillemets(typeof m === 'string' ? m : m?.name ?? Number(s[2]) + 1)}`);
    } else if (s[0] === 'activations') {
      // Capacité du noyau activée ou désactivée par le projet (docs/conception-capacites.md, section 9).
      ajouter(s[1] ? `capacité ${guillemets(Object.hasOwn(CAPACITES_DU_NOYAU, s[1]) ? CAPACITES_DU_NOYAU[s[1]].label : s[1])}` : 'activations des capacités');
    } else if (s[0] === 'roles' && s[1]) ajouter(`rôle de l'application ${guillemets(doc?.roles?.[s[1]]?.label ?? s[1])}`);
    else if (s[0] === 'menu' && s[1] !== undefined) ajouter(`menu ${guillemets(doc?.menu?.[s[1]]?.group ?? Number(s[1]) + 1)}`);
    return parties.join(', ');
  }
  if (fichier === 'trial.json') {
    ajouter('Jeu d\'essai');
    if (s[0] === 'personas' && s[1]) ajouter(`persona ${guillemets(doc?.personas?.[s[1]]?.label ?? s[1])}`);
    else if (s[0] === 'data' && s[1] !== undefined) {
      ajouter(`données propres ${guillemets(doc?.data?.[s[1]]?.entity ?? Number(s[1]) + 1)}`);
      if (s[2] === 'rows' && s[3] !== undefined) ajouter(`ligne n° ${Number(s[3]) + 1}`);
    }
    return parties.join(', ');
  }
  if (fichier === 'requirements.json') {
    const x = ['requirements', 'assumptions'].includes(s[0]) && s[1] !== undefined ? doc?.[s[0]]?.[s[1]] : null;
    return x?.id ? `Besoin, ${s[0] === 'requirements' ? 'exigence' : 'hypothèse'} ${guillemets(x.id)}` : 'Besoin';
  }
  const m = /^modules\/([^/]+)\/(.+)$/.exec(fichier);
  if (!m) return `Fichier ${guillemets(fichier)}`;
  const [, module, reste] = m;
  const f = /^features\/([^/]+)\/(.+)$/.exec(reste);

  if (reste === 'module.json') {
    ajouter(`Module ${guillemets(doc?.label ?? module)}`);
    if (s[0] === 'features' && s[1] !== undefined) ajouter(`fonctionnalité ${guillemets(L.fonctionnalite(module, doc?.features?.[s[1]] ?? s[1]))}`);
    else if (s[0] === 'dependsOn' && s[1] !== undefined) ajouter(`dépendance ${guillemets(doc?.dependsOn?.[s[1]]?.module ?? doc?.dependsOn?.[s[1]]?.name ?? Number(s[1]) + 1)}`);
    else if (s[0] === 'exports') ajouter('éléments exportés');
    else if (s[0] === 'uses') ajouter('éléments utilisés');
    else if (s[0] === 'elementTypes' && s[1]) ajouter(`type d'élément ${guillemets(s[1])}`);
  } else if (reste === 'domain.json') {
    if (s[0] === 'entities' && s[1]) {
      ajouter(`Entité ${guillemets(L.entite(module, s[1]))}`);
      const e = doc?.entities?.[s[1]];
      if (s[2] === 'attributes' && s[3]) ajouter(`attribut ${guillemets(e?.attributes?.[s[3]]?.label ?? s[3])}`);
      else if (s[2] === 'relations' && s[3]) ajouter(`relation ${guillemets(e?.relations?.[s[3]]?.label ?? s[3])}`);
      else if (s[2] === 'constraints' && s[3] !== undefined) ajouter(`contrainte n° ${Number(s[3]) + 1}`);
      else if (s[2] === 'display') ajouter('attribut d\'affichage');
      else if (s[2] === 'key') ajouter('clé');
    } else if (s[0] === 'enums' && s[1]) {
      const e = doc?.enums?.[s[1]];
      ajouter(`Liste de valeurs ${guillemets(Array.isArray(e) ? s[1] : e?.label ?? s[1])}`);
    } else ajouter(`Domaine du module ${guillemets(L.module(module))}`);
  } else if (reste === 'roles.json') {
    if (s[0] === 'roles' && s[1]) {
      ajouter(`Rôle ${guillemets(L.role(module, s[1]))}`);
      const r = doc?.roles?.[s[1]];
      if (s[2] === 'features' && s[3] !== undefined) ajouter(`accès à ${guillemets(L.fonctionnalite(module, r?.features?.[s[3]] ?? s[3]))}`);
      else if (s[2] === 'entities' && s[3]) ajouter(`droits sur ${guillemets(L.entite(module, s[3]))}`);
      else if (s[2] === 'settings' && s[3]) ajouter(`droit de modifier le paramètre ${guillemets(L.parametre(module, s[3]))}`);
      else if (s[2] === 'settings') ajouter('paramètres modifiables');
    } else ajouter(`Rôles du module ${guillemets(L.module(module))}`);
  } else if (reste === 'events.json') {
    ajouter(s[0] === 'events' && s[1] ? `Événement ${guillemets(L.evenement(module, s[1]))}` : `Événements du module ${guillemets(L.module(module))}`);
    if (s[2] === 'payload' && s[3]) ajouter(`champ ${guillemets(s[3])} de la charge utile`);
  } else if (reste === 'settings.json') {
    // Paramètres applicatifs (docs/conception-parametres.md).
    ajouter(s[0] === 'settings' && s[1] ? `Paramètre applicatif ${guillemets(L.parametre(module, s[1]))}` : `Paramètres applicatifs du module ${guillemets(L.module(module))}`);
  } else if (reste === 'notifications.json') {
    ajouter(s[0] === 'notifications' && s[1] ? `Notification ${guillemets(doc?.notifications?.[s[1]]?.label ?? s[1])}` : `Notifications du module ${guillemets(L.module(module))}`);
  } else if (/^data\/[^/]+\.json$/.test(reste)) {
    ajouter(`${doc?.kind === 'sample' ? 'Données d\'essai' : 'Données de référence'} ${guillemets(derniere(reste).replace(/\.json$/, ''))}`);
    if (s[0] === 'rows' && s[1] !== undefined) ajouter(`ligne n° ${Number(s[1]) + 1}`);
  } else if (/^implementations\//.test(reste)) {
    ajouter('Provenance des parties à implémenter');
  } else if (f) {
    const [, nomFct, dans] = f;
    const fct = guillemets(L.fonctionnalite(module, nomFct));
    if (dans === 'feature.json') {
      ajouter(`Fonctionnalité ${fct}`);
      const liste = s[0] === 'menu' || s[0] === 'api' ? doc?.[s[0]]?.[s[1]] : null;
      if (s[0] === 'menu' && s[1] !== undefined) ajouter(`entrée de menu ${guillemets(liste?.label ?? Number(s[1]) + 1)}`);
      else if (s[0] === 'api' && s[1] !== undefined) ajouter(`API ${guillemets(liste?.label ?? liste?.id ?? Number(s[1]) + 1)}`);
    } else if (dans === 'rules.json') {
      ajouter(s[0] === 'rules' && s[1] ? `Règle ${guillemets(doc?.rules?.[s[1]]?.label ?? s[1])}` : `Règles de la fonctionnalité ${fct}`);
    } else if (dans === 'actions.json') {
      ajouter(s[0] === 'actions' && s[1] ? `Action ${guillemets(doc?.actions?.[s[1]]?.label ?? s[1])}` : `Actions de la fonctionnalité ${fct}`);
      if (s[2] === 'steps' && s[3] !== undefined) ajouter(`étape n° ${Number(s[3]) + 1}`);
    } else if (dans === 'subscriptions.json') {
      const a = s[0] === 'subscriptions' && s[1] !== undefined ? doc?.subscriptions?.[s[1]] : null;
      ajouter(a || s[1] !== undefined ? `Abonnement ${guillemets(a?.label ?? a?.id ?? Number(s[1]) + 1)}` : `Abonnements de la fonctionnalité ${fct}`);
    } else if (dans === 'scenarios.json') {
      const sc = s[0] === 'scenarios' && s[1] !== undefined ? doc?.scenarios?.[s[1]] : null;
      ajouter(sc || s[1] !== undefined ? `Scénario ${guillemets(sc?.label ?? sc?.id ?? Number(s[1]) + 1)}` : `Scénarios de la fonctionnalité ${fct}`);
      if (s[2] === 'steps' && s[3] !== undefined) ajouter(`étape n° ${Number(s[3]) + 1}`);
    } else if (/^screens\/[^/]+\.json$/.test(dans)) {
      ajouter(`Écran ${guillemets(doc?.title ?? derniere(dans).replace(/\.json$/, ''))}`);
      if (doc) {
        const noeuds = noeudsSurLeChemin(doc, s);
        if (noeuds.length) {
          const n = noeuds.at(-1);
          const libelle = libelleComposant(L, module, doc, n, noeuds.slice(0, -1));
          const [nom] = nomComposant(typeNoeud(n));
          ajouter(libelle ? `${nom} ${guillemets(libelle)}` : nom);
        }
      }
    } else if (doc?.type === 'workflow') {
      ajouter(`Cycle de vie ${guillemets(doc.label ?? derniere(dans))}`);
      if (s[0] === 'transitions' && s[1] !== undefined) {
        const t = doc.transitions?.[s[1]];
        ajouter(`transition ${guillemets(t?.label ?? t?.id ?? Number(s[1]) + 1)}`);
      } else if (s[0] === 'approvals' && s[1]) {
        const c = doc.approvals?.[s[1]];
        ajouter(`circuit ${guillemets(c?.label ?? s[1])}`);
        if (s[2] === 'steps' && s[3] !== undefined) ajouter(`étape ${guillemets(c?.steps?.[s[3]]?.label ?? Number(s[3]) + 1)}`);
      }
    } else {
      ajouter(doc?.type ? `${premiereMajuscule(doc.type)} ${guillemets(doc.label ?? derniere(dans))}` : `Fichier ${guillemets(dans)} de la fonctionnalité ${fct}`);
    }
  } else {
    ajouter(`Fichier ${guillemets(reste)} du module ${guillemets(L.module(module))}`);
  }
  return parties.join(', ');
}

/** lire(fichier) pour un espace de travail en mémoire. */
export const lecteurEspace = (espace) => (fichier) => espace.fichiers.get(fichier);

/** lire(fichier) pour un dossier de projet sur le disque (fichier illisible : undefined). */
export function lecteurDossier(dossier) {
  const cache = new Map();
  return (fichier) => {
    if (!cache.has(fichier)) {
      let doc;
      try { doc = JSON.parse(readFileSync(join(dossier, fichier), 'utf8')); } catch { doc = undefined; }
      cache.set(fichier, doc);
    }
    return cache.get(fichier);
  };
}
