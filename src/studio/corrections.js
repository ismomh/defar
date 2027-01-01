// Corriger une anomalie en un clic (docs/refonte-studio-defar.md, section 6.2, point 3). Une correction est une
// opération typée, montrée avant d'être faite, et proposée seulement quand la réponse est sûre : retirer ce qui mène à
// un élément qui n'existe plus, ouvrir à un autre module ce qu'il utilise déjà, activer la capacité dont le modèle se
// sert, retirer un réglage sans effet. Dans tous les autres cas, l'anomalie mène à son élément. Fonctions pures.
import { CAPACITES_DU_NOYAU } from '../capacites.js';
import { appliquerOperations } from '../edition.js';
import { lire } from '../pointeurs.js';
import { segmentsDuPointeur } from '../utilisations.js';

const GENRES = { 'entite-non-exportee': 'entite', 'role-non-exporte': 'role', 'evenement-non-exporte': 'evenement', 'regle-non-exportee': 'regle', 'parametre-applicatif-non-exporte': 'parametre' };

/** Lignes d'essai corrigées d'un seul geste : ce qu'une saisie admet (SUITE_MAX de src/assistant/outils.js, et la première). */
const LIGNES_MAX = 40;

const pointeurDe = (s) => s.map((x) => `/${String(x).replaceAll('~', '~0').replaceAll('/', '~1')}`).join('');
const valeurEn = (doc, s) => { try { return lire(doc, s); } catch { return undefined; } };

/** Lieu d'un fichier de fonctionnalité : { module, fonctionnalite, ecran }. */
function lieuDe(fichier) {
  const m = /^modules\/([^/]+)\/(?:features\/([^/]+)\/(?:screens\/([^/]+)\.json$)?)?/.exec(fichier ?? '');
  return m ? { module: m[1], fonctionnalite: m[2], ecran: m[3] } : {};
}

/**
 * Composant qui porte un attribut d'écran : le chemin d'un composant s'arrête à sa place dans la liste (« /content/2 »),
 * ses propriétés sont sous son type (« /content/2/table/screen »).
 */
function composantEn(doc, segments, attribut) {
  const i = segments.lastIndexOf(attribut);
  if (i < 2) return null;
  const place = segments.slice(0, i - 1);
  const noeud = valeurEn(doc, place);
  const type = segments[i - 1];
  return noeud?.[type] && /^\d+$/.test(place.at(-1)) ? { composant: pointeurDe(place), noeud, type, corps: noeud[type], reste: segments.slice(i + 1) } : null;
}

/** Correction sûre d'une anomalie, ou null : { phrase, element (la fiche qui garde la saisie), operations }. */
export function correctionDe(espace, anomalie) {
  const { code, fichier } = anomalie;
  const doc = espace.fichiers.get(fichier);
  if (!doc || fichier.endsWith('scenarios.json')) return null;
  const s = segmentsDuPointeur(anomalie.chemin);
  const { module, fonctionnalite, ecran } = lieuDe(fichier);
  const modules = espace.fichiers.get('app.json')?.modules?.local ?? [];

  if (code === 'capacite-non-activee') {
    const capacite = /capacité « ([^»]+) »\)/.exec(anomalie.technique ?? anomalie.message)?.[1];
    if (!CAPACITES_DU_NOYAU[capacite]) return null;
    return { phrase: `Activer la capacité « ${CAPACITES_DU_NOYAU[capacite].label} », dont le modèle se sert déjà.`, element: { sorte: 'application' }, operations: [{ op: 'activerCapacite', capacite }] };
  }

  // Ce qu'un autre module utilise, sans que le sien l'ouvre : le module du projet l'exporte, en lecture.
  if (GENRES[code]) {
    const ref = valeurEn(doc, s);
    const [autre, nom] = typeof ref === 'string' ? ref.split(':') : [];
    if (!nom || !modules.includes(autre)) return null;
    const genre = GENRES[code];
    const existe = { entite: ['domain.json', 'entities'], role: ['roles.json', 'roles'], evenement: ['events.json', 'events'], parametre: ['settings.json', 'settings'] }[genre];
    const present = existe ? espace.fichiers.get(`modules/${autre}/${existe[0]}`)?.[existe[1]]?.[nom]
      : [...espace.fichiers].some(([f, d]) => f.startsWith(`modules/${autre}/`) && f.endsWith('rules.json') && d.rules?.[nom]);
    if (!present) return null;
    return { phrase: `Permettre aux autres modules d'utiliser « ${present.label ?? nom} » du module « ${espace.fichiers.get(`modules/${autre}/module.json`)?.label ?? autre} ».`, element: { sorte: 'module', module: autre, nom: autre }, operations: [{ op: 'exporter', module: autre, genre, element: nom, ...(genre === 'entite' ? { acces: 'read' } : {}) }] };
  }

  // Droits d'un rôle sur un objet supprimé.
  if (code === 'reference-inconnue' && fichier.endsWith('/roles.json') && s.length === 4 && s[2] === 'entities' && !s[3].includes(':')) {
    if (espace.fichiers.get(`modules/${module}/domain.json`)?.entities?.[s[3]]) return null;
    return { phrase: `Retirer du rôle « ${doc.roles[s[1]]?.label ?? s[1]} » ses droits sur « ${s[3]} », qui n'existe plus.`, element: { sorte: 'role', module, nom: s[1] }, operations: [{ op: 'retirerDroits', module, role: s[1], entite: s[3] }] };
  }

  // Un lien du besoin vers un élément retiré : l'exigence reste, et la page « Besoin » dira qu'il lui manque quelque chose.
  if (code === 'reference-inconnue' && fichier === 'requirements.json' && s[2] === 'realizedBy') {
    const e = doc[s[0]]?.[Number(s[1])];
    const element = e?.realizedBy?.[Number(s[3])];
    return element ? { phrase: `Ne plus dire que « ${element.split('.').at(-1)} », qui n'existe plus, réalise ${e.id}.`, element: { sorte: 'besoin' }, operations: [{ op: 'delierExigence', identifiant: e.id, element }] } : null;
  }

  // Un message que plus rien n'envoie (la transition ou la réaction qui le citait n'existe plus), ni aucun scénario n'attend.
  if (code === 'notification-inutilisee' && s.length === 2 && doc.notifications?.[s[1]]) {
    if ([...espace.fichiers].some(([f, d]) => f.startsWith(`modules/${module}/`) && f.endsWith('/scenarios.json') && JSON.stringify(d).includes(`"${s[1]}"`))) return null;
    return { phrase: `Retirer le message « ${doc.notifications[s[1]].label ?? s[1]} », que plus rien n'envoie.`, element: { sorte: 'module', module, nom: module }, operations: [{ op: 'supprimerNotification', module, notification: s[1] }] };
  }

  // Jeu d'essai : la valeur d'un attribut supprimé, dans toutes les lignes du jeu à la fois.
  const jeu = /^modules\/[^/]+\/data\/([^/]+)\.json$/.exec(fichier)?.[1];
  if (code === 'reference-inconnue' && jeu && s[0] === 'rows' && s.length === 3 && !doc.entity?.includes(':')) {
    const objet = espace.fichiers.get(`modules/${module}/domain.json`)?.entities?.[doc.entity];
    if (!objet || objet.attributes?.[s[2]] || objet.relations?.[s[2]]) return null;
    const citees = doc.rows.map((ligne, position) => ({ ligne, position })).filter(({ ligne }) => Object.hasOwn(ligne, s[2]));
    if (citees.length > LIGNES_MAX || citees.some(({ ligne }) => Object.keys(ligne).every((k) => k === '_ref' || k === s[2]))) return null;
    return {
      phrase: `Retirer « ${s[2]} », qui n'existe plus sur l'objet, ${citees.length > 1 ? `des ${citees.length} enregistrements d'essai` : 'de l\'enregistrement d\'essai'}.`,
      element: { sorte: 'donnees', module, nom: doc.entity },
      operations: citees.map(({ ligne, position }) => ({ op: 'modifierEnregistrement', module, jeu, position, attendu: ligne, changements: { [s[2]]: null } })),
    };
  }

  // Menu : une entrée dont l'écran n'existe plus, ou une ligne du menu sans entrée.
  if (code === 'ecran-introuvable' && fichier.endsWith('/feature.json') && s[0] === 'menu') {
    const entree = doc.menu?.[s[1]];
    if (!entree?.id) return null;
    return { phrase: `Retirer du menu l'entrée « ${entree.label ?? entree.id} », dont l'écran n'existe plus.`, element: { sorte: 'fonctionnalite', module, nom: fonctionnalite }, operations: [{ op: 'supprimerEntreeMenu', module, fonctionnalite, entree: entree.id }] };
  }
  if (code === 'entree-menu-inconnue' && s[0] === 'menu' && s[2] === 'items') {
    const groupe = doc.menu?.[s[1]];
    if (!groupe?.group || !Array.isArray(groupe.items)) return null;
    const items = groupe.items.filter((_, i) => i !== Number(s[3]));
    return {
      phrase: `Retirer du menu « ${groupe.group} » l'entrée « ${String(groupe.items[s[3]]).split(':').at(-1)} », qui n'existe plus${items.length ? '' : ' ; le groupe, vide, part avec elle'}.`,
      element: { sorte: 'application' },
      operations: [items.length ? { op: 'modifierGroupeMenu', groupe: groupe.group, changements: { items } } : { op: 'supprimerGroupeMenu', groupe: groupe.group }],
    };
  }

  if (!ecran) return null;
  const element = { sorte: 'ecran', module, fonctionnalite, nom: ecran };
  const surLeComposant = (c, phrase, changements) => ({
    phrase, element,
    operations: [{ op: changements ? 'modifierComposant' : 'retirerComposant', module, ecran, composant: c.composant, ...(changements ? { changements } : {}), attendu: c.noeud }],
  });

  // Un bouton qui n'ouvre plus rien part ; un tableau garde ses lignes et n'ouvre plus de fiche.
  if (code === 'ecran-introuvable') {
    const c = composantEn(doc, s, 'screen');
    if (!c || c.reste.length) return null;
    const bouton = c.type.replace(/^wf-/, '') === 'button';
    if (bouton && (c.corps.transition || c.corps.operation)) return surLeComposant(c, `Ne plus ouvrir « ${c.corps.screen} », qui n'existe plus, après ce bouton.`, { screen: null });
    if (bouton) return surLeComposant(c, `Retirer le bouton${typeof c.corps.content === 'string' ? ` « ${c.corps.content} »` : ''}, dont l'écran n'existe plus.`);
    return surLeComposant(c, 'Ne plus ouvrir depuis ici un écran qui n\'existe plus.', { screen: null });
  }

  // Un bouton dont la transition n'existe plus part.
  if (code === 'transition-inconnue') {
    const c = composantEn(doc, s, 'transition');
    return c && !c.reste.length && c.type.replace(/^wf-/, '') === 'button' ? surLeComposant(c, `Retirer le bouton${typeof c.corps.content === 'string' ? ` « ${c.corps.content} »` : ''}, dont la transition n'existe plus.`) : null;
  }

  // Un champ d'un attribut supprimé part ; une colonne part avec son en-tête.
  if (code === 'reference-inconnue') {
    const c = composantEn(doc, s, 'bind');
    // Recherche et filtres d'un tableau : l'attribut supprimé quitte la liste.
    for (const [cle, quoi] of c ? [] : [['search', 'la recherche'], ['filters', 'les filtres']]) {
      const x = composantEn(doc, s, cle);
      const liste = x?.corps[cle];
      if (!x || x.reste.length !== 1 || !Array.isArray(liste) || typeof liste[x.reste[0]] !== 'string') continue;
      const reste = liste.filter((_, k) => k !== Number(x.reste[0]));
      return surLeComposant(x, `Retirer « ${liste[x.reste[0]]} » de ${quoi}, qui n'existe plus sur l'objet.`, { [cle]: reste.length ? reste : null });
    }
    if (!c) return null;
    if (!c.reste.length) return typeof c.corps.bind === 'string' && !c.corps.content ? surLeComposant(c, `Retirer de l'écran le champ « ${c.corps.label ?? c.corps.bind} », qui n'existe plus sur l'objet.`) : null;
    const bind = c.corps.bind;
    if (!Array.isArray(bind) || bind.length < 2) return null;
    const i = Number(c.reste[0]);
    const colonnes = typeof c.corps.columns === 'string' ? c.corps.columns.split('|') : c.corps.columns;
    if (colonnes !== undefined && (!Array.isArray(colonnes) || colonnes.length !== bind.length)) return null;
    const sans = (l) => l.filter((_, k) => k !== i);
    return surLeComposant(c, `Retirer la colonne « ${colonnes?.[i]?.trim?.() ?? bind[i]} », qui n'existe plus sur l'objet.`, { bind: sans(bind), ...(colonnes ? { columns: typeof c.corps.columns === 'string' ? sans(colonnes).join('|') : sans(colonnes) } : {}) });
  }

  // Réglage que l'application n'emploie pas.
  if (code === 'valeur-ignoree') {
    const c = composantEn(doc, s, s.at(-1));
    return c && c.corps[s.at(-1)] !== undefined ? surLeComposant(c, 'Retirer ce réglage, qui n\'a aucun effet.', { [s.at(-1)]: null }) : null;
  }
  return null;
}

/** Les anomalies, chacune avec sa correction quand elle en a une. */
export const avecCorrections = (espace, anomalies) => anomalies.map((a) => { const correction = correctionDe(espace, a); return correction ? { ...a, correction } : a; });

/** Ce qu'une suppression laisse derrière elle, et qui part sans regret : jamais une activation ni une ouverture. */
const DU_MENAGE = new Set(['retirerComposant', 'modifierComposant', 'retirerDroits', 'modifierEnregistrement', 'supprimerEntreeMenu', 'modifierGroupeMenu', 'supprimerGroupeMenu']);
const LIEUX_DU_MENAGE = { ecran: 'écran', role: 'rôle', donnees: 'jeu d\'essai', fonctionnalite: 'menu', application: 'menu' };
const TOURS_MAX = 4;
const MENAGE_MAX = 30;

/**
 * Ménage d'une suppression jouée à blanc : les opérations qui retirent ce qui citait l'élément supprimé, à faire dans la
 * même saisie. `introduites` : les anomalies que la suppression introduit dans `apres` ; `verifier` : la vérification du
 * projet. Rend { operations, lieux: [{ sorte, nombre, titre? }], restent } ou null : `restent`, les erreurs d'après, dans `apres`.
 */
export async function menageDe(apres, introduites, verifier) {
  const erreur = (a) => a.gravite === 'erreur';
  const cle = (a) => `${a.code}|${a.fichier}|${a.chemin}|${a.message}`;
  let erreurs = introduites.filter(erreur);
  if (!erreurs.some((a) => correctionDe(apres, a))) return null;
  // Les erreurs qui étaient déjà là ne se comptent pas : leur place peut bouger, pas leur phrase.
  const nouvelles = new Set(erreurs.map(cle));
  const deja = new Set((await verifier(apres)).anomalies.filter((a) => erreur(a) && !nouvelles.has(cle(a))).map((a) => `${a.code}|${a.fichier}|${a.message}`));
  let espace = apres;
  const [operations, lieux] = [[], new Map()];
  for (let tour = 0; tour < TOURS_MAX && erreurs.length; tour += 1) {
    const lot = lotSansConflit(espace, erreurs, lieux);
    if (!lot.length || operations.length + lot.length > MENAGE_MAX) break;
    try { espace = appliquerOperations(espace, lot).espace; } catch { break; }
    operations.push(...lot);
    erreurs = (await verifier(espace)).anomalies.filter((a) => erreur(a) && !deja.has(`${a.code}|${a.fichier}|${a.message}`));
  }
  return operations.length ? { operations, lieux: [...lieux.values()], restent: erreurs, apres: espace } : null;
}

/** Corrections faisables ensemble : un seul changement par composant, puis les retraits, du dernier au premier. */
function lotSansConflit(espace, erreurs, lieux) {
  const [reglages, retraits, autres] = [new Map(), new Map(), new Map()];
  for (const a of erreurs) {
    const c = correctionDe(espace, a);
    if (!c?.operations.every((o) => DU_MENAGE.has(o.op))) continue;
    const { element } = c;
    const doc = espace.fichiers.get(a.fichier);
    const titre = element.sorte === 'ecran' ? doc?.title ?? element.nom : element.sorte === 'role' ? doc?.roles?.[element.nom]?.label ?? element.nom : null;
    lieux.set(JSON.stringify([element.sorte, element.module ?? null, element.nom ?? null]), { sorte: LIEUX_DU_MENAGE[element.sorte], ...(titre ? { titre } : {}) });
    const [o] = c.operations;
    const place = `${a.fichier}#${o.composant}`;
    if (o.op === 'retirerComposant') retraits.set(place, o);
    else if (o.op === 'modifierComposant') { if (!reglages.has(place)) reglages.set(place, o); } else if (!autres.has(a.fichier)) autres.set(a.fichier, c.operations);
  }
  const dedans = (p) => [...retraits.keys()].some((r) => p.startsWith(`${r}/`));
  const rang = (p) => p.split('/').map((x) => (/^\d+$/.test(x) ? x.padStart(4, '0') : x)).join('/');
  return [
    ...[...reglages].filter(([p]) => !dedans(p) && !retraits.has(p)).map(([, o]) => o),
    ...[...retraits].filter(([p]) => !dedans(p)).sort(([a], [b]) => (rang(a) < rang(b) ? 1 : -1)).map(([, o]) => o),
    ...[...autres.values()].flat(),
  ];
}
