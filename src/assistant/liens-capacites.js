// Lignes d'activation d'une proposition (docs/conception-capacites.md, section 9, « Acceptation partielle » ;
// étape 6) : une ligne qui active une capacité (activerCapacite, ou ajouterDependance vers un module du
// catalogue porteur d'un bloc activation, qui l'active aussi) et les lignes qui s'en servent. Le studio coche
// ces lignes ensemble ; accepter refuse une sélection qui retient les secondes sans la première.
//
// Deux façons dont une ligne se sert d'une activation :
// - elle échoue sans elle : opération d'un type que fournit la capacité (module-du-type-non-declare),
//   activation d'une capacité qui la requiert (capacite-requise-non-active), opération typée du cloisonnement
//   sans la capacité « organization » (capacite-non-activee) ;
// - elle s'applique, mais l'état sans l'activation a une anomalie de capacité que la proposition entière n'a
//   pas, ou un usage nouveau de la capacité, au lieu que la ligne touche. Anomalie de capacité : du noyau
//   (capacite-non-activee, dependance-de-capacite), ou du catalogue (type-element-inconnu,
//   dependance-absente-du-manifeste, dependance-non-declaree) quand elle porte sur le type ou le module d'une
//   capacité du catalogue (capaciteDeLAnomalie) : les usages d'une capacité du catalogue non déclarée sortent
//   en ces erreurs (étape 5, écart 6), y compris quand une opération générique les écrit.
import { appliquerOperations, ErreurEdition } from '../edition.js';
import { validerEspace } from '../espace.js';
import { lireCatalogueDisponible } from '../projet.js';
import { CAPACITES_DU_NOYAU } from '../capacites.js';
import { lire, segments } from '../pointeurs.js';

/** Codes d'anomalie qu'une acceptation partielle ne doit pas introduire (section 9). */
export const CODES_CAPACITE = new Set(['capacite-non-activee', 'dependance-de-capacite']);
/** Erreurs que donne l'usage d'une capacité du catalogue non déclarée (capaciteDeLAnomalie dit laquelle). */
const CODES_CATALOGUE = new Set(['type-element-inconnu', 'dependance-absente-du-manifeste', 'dependance-non-declaree']);

/**
 * Capacité du catalogue dont une anomalie signale l'usage non déclaré, ou null : type-element-inconnu d'un
 * type que fournit une capacité du dossier du catalogue (type lu dans l'état), dependance-absente-du-manifeste
 * d'une dépendance vers une capacité (module lu dans l'état), dependance-non-declaree d'une référence préfixée
 * par une capacité (préfixe nommé par le message). `etat` : l'espace où l'anomalie a été relevée.
 */
export function capaciteDeLAnomalie(anomalie, etat, disponibles) {
  if (!CODES_CATALOGUE.has(anomalie?.code)) return null;
  const capacite = (n) => (typeof n === 'string' && Object.hasOwn(disponibles, n) && disponibles[n].activation ? n : null);
  const doc = etat?.fichiers.get(anomalie.fichier);
  if (anomalie.code === 'type-element-inconnu') {
    const type = doc?.type;
    return Object.entries(disponibles).find(([, d]) => d.activation && (d.elementTypes ?? []).includes(type))?.[0] ?? null;
  }
  if (anomalie.code === 'dependance-absente-du-manifeste') return capacite(lire(doc, segments(anomalie.chemin ?? '')));
  return capacite(/ne déclare pas de dépendance vers « ([^»]+) »/.exec(anomalie.message ?? '')?.[1]);
}

/** Anomalie de capacité : du noyau (CODES_CAPACITE), ou usage d'une capacité du catalogue non déclarée. */
const deCapacite = (a, etat, disponibles) => CODES_CAPACITE.has(a.code) || capaciteDeLAnomalie(a, etat, disponibles) !== null;
/** Refus d'application que lève une ligne privée de la ligne qui active sa capacité. */
// capacite-non-activee : opération typée du cloisonnement (cloisonnerEntite, definirPortee, conditionnerRole) sans « organization »,
// des documents (ajouterDocument, autoriserDocument, produireALaCloture, reserverAuRendu…) sans « documents », ou de la
// numérotation (definirReferenceSequentielle, attribuerReference) sans « sequences », ou de la reprise de données
// (ajouterReprise, lierColonne, autoriserReprise, deposerFichierDImport…) sans « import » (docs/conception-reprise.md, section 13).
const REFUS_SANS_ACTIVATION = new Set(['module-du-type-non-declare', 'capacite-requise-non-active', 'capacite-non-activee']);

const cleAnomalie = (a) => `${a.gravite}|${a.code}|${a.fichier}|${a.chemin}|${a.message}`;

/**
 * Capacité qu'active une opération, ou null : activerCapacite (sa capacité), ajouterDependance vers un
 * module du dossier du catalogue qui porte un bloc activation (déclaration implicite, section 3).
 */
export function capaciteActiveeParOperation(operation, disponibles) {
  if (operation?.op === 'activerCapacite' && typeof operation.capacite === 'string') return operation.capacite;
  if (operation?.op === 'ajouterDependance' && disponibles?.[operation.dependance]?.activation) return operation.dependance;
  return null;
}

/** Libellé d'une capacité : celui du noyau ou du bloc activation du catalogue, sinon son nom. */
export function libelleCapacite(capacite, disponibles) {
  return CAPACITES_DU_NOYAU[capacite]?.label ?? disponibles?.[capacite]?.activation?.label ?? capacite;
}

/** La ligne touche-t-elle ce lieu (même fichier, pointeurs dont l'un prolonge l'autre) ? */
function touche(ligne, { fichier, chemin = '' }) {
  return (ligne.changements ?? []).some((c) => {
    if (c.fichier !== fichier) return false;
    const a = c.chemin ?? '';
    return a === chemin || chemin.startsWith(`${a}/`) || a.startsWith(`${chemin}/`) || a === '' || chemin === '';
  });
}

/**
 * Liens d'activation d'une proposition : [{ activation, capacite, label, lignes }], `activation` étant
 * l'indice de la ligne qui active la capacité et `lignes` les indices de celles qui s'en servent (sans
 * elle). `lignes` : les lignes de la proposition, avec leurs changements (preparerProposition). Une
 * activation dont aucune ligne ne se sert n'a pas de lien. Asynchrone : valide l'état sans chaque activation.
 */
export async function liensDActivation(espace, operations, lignes) {
  const disponibles = lireCatalogueDisponible(espace.catalogue);
  const activations = operations.map((op, i) => [i, capaciteActiveeParOperation(op, disponibles)]).filter(([, c]) => c);
  if (!activations.length) return [];
  const complet = appliquerOperations(espace, operations).espace;
  const [avant, apres] = await Promise.all([validerEspace(espace), validerEspace(complet)]);
  const clesCompletes = new Set(apres.anomalies.map(cleAnomalie));
  const usagesAvant = new Set((avant.releve?.capacites ?? []).flatMap((c) => c.usages.map((u) => `${c.capacite}|${u.fichier}|${u.chemin}`)));
  const liens = [];
  for (const [i, capacite] of activations) {
    const lies = new Set();
    let courant = espace;
    operations.forEach((op, j) => {
      if (j === i) return;
      try {
        courant = appliquerOperations(courant, [op]).espace;
      } catch (e) {
        if (!(e instanceof ErreurEdition)) throw e;
        lies.add(j);
      }
    });
    const v = await validerEspace(courant);
    const lieux = v.anomalies.filter((a) => !clesCompletes.has(cleAnomalie(a))
      && (CODES_CAPACITE.has(a.code) || capaciteDeLAnomalie(a, courant, disponibles) === capacite));
    const c = (v.releve?.capacites ?? []).find((x) => x.capacite === capacite);
    lieux.push(...(c?.usages ?? []).filter((u) => !usagesAvant.has(`${capacite}|${u.fichier}|${u.chemin}`)));
    for (const lieu of lieux) {
      for (const l of lignes) if (l.indice !== i && !lies.has(l.indice) && touche(l, lieu)) lies.add(l.indice);
    }
    if (lies.size) liens.push({ activation: i, capacite, label: libelleCapacite(capacite, disponibles), lignes: [...lies].sort((a, b) => a - b) });
  }
  return liens;
}

/** Titre d'une ligne pour un message : son premier résumé, sinon le nom de l'opération. */
const titre = (p, i) => p.lignes?.[i]?.changements?.[0]?.resume ?? p.operations[i]?.op ?? `ligne ${i}`;

/**
 * Lignes d'activation écartées dont se servent des lignes retenues : d'après les liens de la proposition, ou,
 * pour une proposition d'avant les liens, les lignes d'activation écartées dont la capacité est nommée dans
 * `message` (toutes s'il n'en nomme aucune).
 */
function activationsEcartees(p, choisis, { servies = [], message = '' }, disponibles) {
  const retenues = new Set(choisis);
  if (Array.isArray(p.liens)) {
    return p.liens.filter((l) => !retenues.has(l.activation) && (servies.length ? l.lignes.some((j) => servies.includes(j)) : l.lignes.some((j) => retenues.has(j))));
  }
  const candidates = p.operations.map((op, i) => ({ activation: i, capacite: capaciteActiveeParOperation(op, disponibles) }))
    .filter((x) => x.capacite && !retenues.has(x.activation))
    .map((x) => ({ ...x, label: libelleCapacite(x.capacite, disponibles), lignes: servies }));
  const nommees = candidates.filter((x) => message.includes(`« ${x.capacite} »`));
  return nommees.length ? nommees : candidates;
}

function refus(p, ecartees, servies, raison) {
  const ou = ecartees.map((l) => `la ligne ${l.activation} (« ${titre(p, l.activation)} »), qui active la capacité « ${l.label} »`).join(' ; ');
  const qui = servies.length ? `${servies.length > 1 ? 'les lignes retenues' : 'la ligne retenue'} ${servies.map((j) => `${j} (« ${titre(p, j)} »)`).join(', ')}` : 'des lignes retenues';
  return new ErreurEdition(`${qui} ${servies.length > 1 ? 'se servent' : 'se sert'} d'une capacité que la sélection n'active pas (${raison}) : acceptez aussi ${ou}, ou écartez ${servies.length > 1 ? 'ces lignes' : 'cette ligne'} ; rien n'est écrit`,
    { code: 'activation-ecartee' });
}

/**
 * Acceptation partielle, application refusée : une ligne retenue échoue faute de la ligne qui active sa
 * capacité. Rend l'ErreurEdition qui nomme la ligne d'activation écartée, ou null (l'erreur d'origine vaut).
 * `erreur` : l'ErreurEdition d'appliquerOperations sur les lignes retenues (`indice` dans les retenues).
 */
export function refusApplication(p, choisis, erreur, catalogue) {
  if (!(erreur instanceof ErreurEdition) || !REFUS_SANS_ACTIVATION.has(erreur.code) || choisis.length === p.operations.length) return null;
  const j = choisis[erreur.indice];
  if (j === undefined) return null;
  const disponibles = lireCatalogueDisponible(catalogue);
  const ecartees = activationsEcartees(p, choisis, { servies: [j], message: erreur.message }, disponibles);
  return ecartees.length ? refus(p, ecartees, [j], erreur.message) : null;
}

/**
 * Acceptation partielle, état écrit : refuse (ErreurEdition `activation-ecartee`) une sélection dont l'état a
 * une anomalie de capacité que la proposition entière n'a pas (capacite-non-activee, dependance-de-capacite,
 * ou usage d'une capacité du catalogue non déclarée : capaciteDeLAnomalie), en nommant la ligne d'activation
 * écartée (ou, s'il n'y en a pas, les lignes écartées dont la sélection a besoin : celles qui retiraient les
 * usages d'une capacité désactivée). `anomalies` : celles de l'état des lignes retenues, `etat` cet état.
 * Ne fait rien pour une acceptation entière.
 */
export async function controlerSelection(espace, p, choisis, anomalies, etat) {
  if (choisis.length === p.operations.length) return;
  const disponibles = lireCatalogueDisponible(espace.catalogue);
  const offensantes = anomalies.filter((a) => deCapacite(a, etat, disponibles));
  if (!offensantes.length) return;
  const complet = appliquerOperations(espace, p.operations.map(({ pourquoi, hypothese, ...op }) => op)).espace;
  const cles = new Set((await validerEspace(complet)).anomalies.map(cleAnomalie));
  const nouvelles = offensantes.filter((a) => !cles.has(cleAnomalie(a)));
  if (!nouvelles.length) return;
  const retenues = new Set(choisis);
  // Lignes retenues qui touchent le lieu d'une anomalie nouvelle : celles qu'il faut citer.
  const servies = choisis.filter((j) => nouvelles.some((a) => touche(p.lignes?.[j] ?? {}, a)));
  const message = nouvelles.map((a) => a.message).join(' ');
  let ecartees = activationsEcartees(p, choisis, { servies, message }, disponibles);
  if (!ecartees.length && Array.isArray(p.liens)) ecartees = activationsEcartees({ ...p, liens: undefined }, choisis, { servies, message }, disponibles);
  if (ecartees.length) throw refus(p, ecartees, servies, nouvelles.map((a) => a.code).join(', '));
  const autres = p.operations.map((_, i) => i).filter((i) => !retenues.has(i));
  throw new ErreurEdition(`la sélection introduit ${nouvelles.map((a) => `${a.code} (${a.message})`).join(' ; ')}, que la proposition entière n'a pas : `
    + `acceptez aussi les lignes écartées dont elle a besoin (${autres.map((i) => `${i} (« ${titre(p, i)} »)`).join(', ')}) ; rien n'est écrit`, { code: 'activation-ecartee' });
}
