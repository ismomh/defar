// Approbation du rendu d'un document (docs/conception-documents.md, décision 9 ; étape 7 de la section 12).
//
// L'analyste approuve un document sur le rendu de la référence : le spécimen rempli depuis un enregistrement amené
// à son état par les étapes d'un scénario ordinaire (jamais tenu à l'écart), pour un persona qu'il choisit.
// L'approbation, écrite par l'opération approuverDocument dans signoffs.json, porte les empreintes du gabarit, de
// l'élément document et de la police, et les valeurs canoniques des champs. Ce module calcule ces empreintes et ce
// rendu, pour le studio (« Approuver ce rendu ») comme pour le bon de livraison, qui les recalcule et rejoue le
// scénario : une empreinte changée vaut « document non approuvé sur sa version courante », des valeurs changées
// « document approuvé sur un autre rendu ».
//
// Les valeurs comparées sont celles des champs (`fields` des valeurs canoniques, defar-document-valeurs/1) : ni
// l'identifiant de l'enregistrement ni l'instant du rendu, qui ne disent rien de ce que l'analyste a vu.
import { createHash } from 'node:crypto';
import { cheminDuGabarit } from './documents.js';
import { creerMoteur } from './execution/moteur.js';
import { creerApi } from './execution/api.js';
import { jouerScenarios, transportLocal } from './execution/scenarios.js';

/** Fichier des approbations, à la racine du projet. */
export const FICHIER_APPROBATIONS = 'signoffs.json';

/** Forme canonique d'une valeur JSON : clés triées à tous les niveaux. */
function canonique(v) {
  if (Array.isArray(v)) return v.map(canonique);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonique(v[k])]));
  return v;
}

/**
 * Empreinte de la définition d'un document pour l'approbation : sur sa forme canonique (clés triées à tous les
 * niveaux, `blank` trié), pour qu'un champ délié puis relié à la même source, une description retirée puis remise ou
 * `blank` réordonné ne passent pas pour un changement. L'empreinte d'élément des saisies (empreinteElement, 409)
 * reste celle du texte tel qu'il est écrit.
 */
export function empreinteCanonique(definition) {
  const forme = canonique(definition);
  if (Array.isArray(forme?.blank)) forme.blank = [...forme.blank].sort();
  return createHash('sha256').update(JSON.stringify(forme) ?? 'undefined').digest('hex');
}

/**
 * Empreintes d'un document : gabarit (contenu de la ressource), élément (sa définition dans documents.json, sous sa
 * forme canonique, empreinteCanonique) et police du système de design (null sans police déclarée).
 * `lire(rel)` rend un fichier JSON du projet (espace.fichiers.get, projet.lus.get), `ressources` la table des
 * ressources (chemin → { empreinte }).
 */
export function empreintesDuDocument({ lire, ressources }, refDoc) {
  const [module, nom] = refDoc.split(':');
  const definition = lire(`modules/${module}/documents.json`)?.documents?.[nom];
  if (!definition) return null;
  const police = lire('app.json')?.designSystem?.font;
  return {
    template: ressources?.get(cheminDuGabarit(module, definition.template))?.empreinte ?? null,
    element: empreinteCanonique(definition),
    font: police ? ressources?.get(police)?.empreinte ?? null : null,
  };
}

/** Lecteur d'un espace (src/espace.js) ou d'un projet chargé (src/projet.js, ses fichiers lus). */
export const lecteurDEspace = (espace) => ({ lire: (rel) => espace.fichiers.get(rel), ressources: espace.ressources ?? new Map() });
export const lecteurDeProjet = (projet) => ({ lire: (rel) => projet.lus?.get(rel), ressources: projet.ressources ?? new Map() });

/** Scénario « module:identifiant » du jeu d'essai résolu, ou null. */
export function scenarioDe(essai, ref) {
  // Le jeu d'essai résolu qualifie les identifiants (« module:identifiant »).
  return (essai?.scenarios ?? []).find((s) => s.id === ref) ?? null;
}

/**
 * Joue un scénario ordinaire en entier sur un moteur de référence neuf, puis appelle `lire(instance, appel)` sur
 * l'enregistrement qu'il nomme (`enregistrement`), pour le persona demandé : le rendu d'un document (ci-dessous),
 * l'historique d'un enregistrement dans l'aperçu du studio (src/studio/apercu-historique.js). Rend { ok: true,
 * valeur } (ce que `lire` rend) ou { ok: false, raison } ; un scénario tenu à l'écart n'est jamais joué.
 */
export async function jouerPuisLire({ modele, essai, ressources, implementations }, { scenario, enregistrement, persona }, lire) {
  const sc = scenarioDe(essai, scenario);
  if (!sc) return { ok: false, raison: `le scénario « ${scenario} » n'existe plus` };
  if (sc.holdout) return { ok: false, raison: `le scénario « ${scenario} » est tenu à l'écart` };
  if (!essai.personas?.[persona]) return { ok: false, raison: `le persona « ${persona} » n'existe plus` };
  const moteur = creerMoteur(modele, { implementations, essai, ressources });
  moteur.reinitialiser();
  const bilan = await jouerScenarios({
    modele, essai, transport: transportLocal(creerApi(moteur)), scenarios: [sc], ressources,
    apres: async (_s, { noms, appel }) => {
      const instance = noms.get(enregistrement);
      if (!instance) throw new Error(`le scénario ne nomme aucun enregistrement « ${enregistrement} »`);
      return lire(instance, appel);
    },
  });
  const resultat = bilan.resultats[0];
  if (!resultat?.ok) {
    const etape = resultat?.etapes?.find((e) => !e.ok);
    return { ok: false, raison: resultat?.erreur ?? (etape ? `le scénario échoue à l'étape ${etape.index} : ${etape.erreurs.join(' ; ')}` : 'le scénario échoue') };
  }
  return { ok: true, valeur: resultat.apres };
}

/**
 * Rendu d'un document à la fin d'un scénario, sur le moteur de référence : le scénario est joué en entier, puis le
 * document de l'enregistrement nommé est demandé pour le persona (valeurs canoniques, format=values). Rend
 * { ok: true, valeurs } (les valeurs des champs) ou { ok: false, raison }.
 */
export async function rendreALaFinDuScenario(execution, { document: refDoc, scenario, enregistrement, persona }, { pdf = false } = {}) {
  const doc = execution.modele.documents?.[refDoc];
  if (!doc) return { ok: false, raison: `le document « ${refDoc} » n'existe pas` };
  const [, nom] = refDoc.split(':');
  const chemin = (instance) => `/api/data/${doc.entity.replace(':', '/')}/${instance.id}/_documents/${nom}`;
  const r = await jouerPuisLire(execution, { scenario, enregistrement, persona }, async (instance, appel) => {
    const v = await appel('GET', chemin(instance), { persona, requete: { format: 'values' } });
    if (v.status >= 400) throw new Error(`le document n'est pas rendu pour « ${persona} » (${v.status}${v.corps?.title ? ` : ${v.corps.title}` : ''})`);
    if (!pdf) return v.corps;
    // Le PDF du même rendu (aperçu du studio), sur le même état : le moteur n'a rien fait entre les deux appels.
    const p = await appel('GET', chemin(instance), { persona });
    return { ...v.corps, pdf: p.status < 400 ? p.corps : null };
  });
  if (!r.ok) return r;
  return { ok: true, valeurs: r.valeur.fields ?? {}, ...(pdf ? { pdf: r.valeur.pdf ?? null } : {}) };
}

/** Champs dont la valeur diffère entre deux jeux de valeurs (triés). */
export function champsDifferents(a = {}, b = {}) {
  const ecrire = (v) => JSON.stringify(v ?? null);
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((c) => ecrire(a[c]) !== ecrire(b[c])).sort();
}

const QUOI = { template: 'le gabarit', element: 'la définition du document (correspondance, libellé, registre)', font: 'la police' };

/**
 * État de l'approbation de chaque document déclaré : { document, approbation, etat, raison, ecarts } avec etat parmi
 * 'non-approuve' (aucune approbation), 'version-changee' (une empreinte a changé), 'autre-rendu' (le scénario rejoué
 * ne rend plus les mêmes valeurs, ou ne se rejoue plus) et 'approuve'. `execution` : { modele, essai, ressources,
 * implementations } pour rejouer ; sans lui, les valeurs ne sont pas recomparées (etat 'approuve' sur les seules
 * empreintes, `rejoue: false`).
 */
/**
 * État de l'approbation d'un document sur ses seules empreintes, sans rien rejouer (fiche du studio) :
 * { document, approbation, etat, raison? } avec etat parmi 'non-approuve', 'version-changee' et 'approuve' (`rejoue: false`).
 */
export function etatSurLesEmpreintes(lecteur, ref) {
  const a = lecteur.lire(FICHIER_APPROBATIONS)?.documents?.[ref] ?? null;
  if (!a) return { document: ref, approbation: null, etat: 'non-approuve', raison: 'aucune approbation' };
  const courantes = empreintesDuDocument(lecteur, ref);
  const changees = Object.keys(QUOI).filter((k) => (courantes?.[k] ?? null) !== (a[k] ?? null));
  if (changees.length) {
    return { document: ref, approbation: a, etat: 'version-changee', raison: `${changees.map((k) => QUOI[k]).join(', ')} ${changees.length > 1 ? 'ont changé' : 'a changé'} depuis l'approbation` };
  }
  return { document: ref, approbation: a, etat: 'approuve', rejoue: false };
}

export async function etatDesApprobations(lecteur, refsDocuments, { execution = null } = {}) {
  const etats = [];
  for (const ref of refsDocuments) {
    const surEmpreintes = etatSurLesEmpreintes(lecteur, ref);
    if (surEmpreintes.etat !== 'approuve' || !execution) { etats.push(surEmpreintes); continue; }
    const a = surEmpreintes.approbation;
    const rendu = await rendreALaFinDuScenario(execution, { document: ref, scenario: a.scenario, enregistrement: a.record, persona: a.persona });
    if (!rendu.ok) { etats.push({ document: ref, approbation: a, etat: 'autre-rendu', raison: rendu.raison }); continue; }
    const ecarts = champsDifferents(a.values, rendu.valeurs);
    if (ecarts.length) {
      etats.push({ document: ref, approbation: a, etat: 'autre-rendu', raison: `${ecarts.length > 1 ? 'les champs' : 'le champ'} ${ecarts.map((c) => `« ${c} »`).join(', ')} ${ecarts.length > 1 ? 'ne montrent' : 'ne montre'} plus la valeur approuvée`, ecarts });
      continue;
    }
    etats.push({ document: ref, approbation: a, etat: 'approuve', rejoue: true });
  }
  return etats;
}
