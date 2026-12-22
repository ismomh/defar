// Décisions d'une mise à jour (docs/conception-mise-a-jour.md, M6) : pour chaque ligne du plan qui en demande une, les
// choix offerts à l'analyste, puis ce qu'il a répondu. Des choix, jamais du SQL : chaque cible les traduit.
//
// Un choix proposé reste à confirmer ; une perte n'est jamais proposée et demande une confirmation à part. Une décision
// vaut pour la question posée : si la ligne change, elle est reposée.
import { createHash } from 'node:crypto';
import { controlerValeur } from '../parametres.js';

export const FORMAT_DECISIONS = 'defar-decisions/1';

export class ErreurDecision extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'ErreurDecision';
    this.code = code;
  }
}

/** Conversions sûres d'un type d'attribut à un autre : une valeur qui ne se convertit pas arrête la mise à jour. */
const TEXTES = ['text', 'email', 'phone', 'url'];
const NOMBRES = ['integer', 'decimal', 'amount'];
const seConvertit = (de, vers) => (vers === 'text' && ![undefined, 'file', 'image'].includes(de))
  || (de === 'integer' && ['decimal', 'amount'].includes(vers)) || (['decimal', 'amount'].includes(de) && ['decimal', 'amount'].includes(vers))
  || (TEXTES.includes(de) && ['date', ...NOMBRES, ...TEXTES].includes(vers));
const TYPES_FIXES = [...TEXTES, ...NOMBRES, 'boolean', 'date', 'enum'];

const GARDER = { choice: 'keep', label: 'Garder ses valeurs en base', proposed: true };
const DEVELOPPEUR = { choice: 'developer', label: 'Confier à un développeur, qui écrit cette étape à la main' };
const COMPRIS = { choice: 'accept', label: 'C\'est voulu, continuer' };
const CORRIGER = { choice: 'fixBefore', label: 'Corriger les doublons dans l\'application en service, avant la mise à jour' };

/** Membre du nouveau modèle que désigne une ligne (« module:Entité.membre »). */
function membreDe(modele, element) {
  const i = element.lastIndexOf('.');
  return modele.entities[element.slice(0, i)]?.members[element.slice(i + 1)];
}

/** Champs du nouveau modèle qui prennent leurs valeurs dans une liste. */
const champsDeLaListe = (modele, liste) => Object.values(modele.entities).flatMap((e) => Object.values(e.members)).filter((m) => m.enum === liste);

const SANS_VALEUR = { label: 'Laisser vide : la valeur sera exigée à la prochaine modification', choice: 'leaveEmpty', proposed: true };
function valeurManquante(ligne, { avant, apres }) {
  const membre = membreDe(apres, ligne.element);
  const fixe = TYPES_FIXES.includes(membre?.enum ? 'enum' : membre?.type) && !membre.unique;
  return [membre?.required ? SANS_VALEUR : { ...SANS_VALEUR, label: 'Laisser vide' }, ...(fixe ? [{ choice: 'fixed', label: 'Donner la même valeur à tous', value: 'literal' }] : [])];
}

const recommencer = (ligne) => ({ choice: 'restart', label: ligne.noCircuit
  ? 'Arrêter le circuit : la demande garde son état, les visas déjà donnés ne comptent plus'
  : 'Recommencer avec le nouveau circuit : les visas déjà donnés ne comptent plus' });

const CHOIX = {
  'membre-retire': () => [GARDER, { choice: 'delete', label: 'Supprimer ses valeurs', loss: true }],
  'entite-retiree': () => [{ ...GARDER, label: 'Garder ses enregistrements en base' }, { choice: 'delete', label: 'Supprimer ses enregistrements', loss: true }],
  'membre-obligatoire-ajoute': valeurManquante,
  'devenu-obligatoire': valeurManquante,
  'calcul-retire': valeurManquante,
  'calcul-ajoute': () => [{ ...GARDER, label: 'Garder les valeurs saisies en base, sans les montrer' }, { choice: 'delete', label: 'Supprimer les valeurs saisies', loss: true }],
  'code-retire': (ligne, { apres }) => {
    const liste = ligne.element.slice(0, ligne.element.lastIndexOf('.'));
    const champs = champsDeLaListe(apres, liste);
    return [{ choice: 'replace', label: 'La remplacer par une autre valeur', value: 'code' },
      ...(champs.length && champs.every((m) => !m.required) ? [{ choice: 'clear', label: 'Vider le champ', loss: true }] : [])];
  },
  'etat-retire': () => [{ choice: 'replace', label: 'Déplacer les enregistrements vers un autre état', value: 'code' }],
  'type-change': (ligne, { apres }) => {
    const [de, vers] = [ligne.type, membreDe(apres, ligne.element)?.type];
    return [...(seConvertit(de, vers) ? [{ choice: 'convert', label: 'Convertir les valeurs ; une seule qui ne se convertit pas arrête la mise à jour' }] : []), DEVELOPPEUR];
  },
  'devenu-unique': () => [CORRIGER],
  'unicite-ajoutee': () => [CORRIGER],
  'suppression-logique-retiree': () => [{ choice: 'delete', label: 'Les supprimer pour de bon', loss: true }, { choice: 'show', label: 'Les rendre visibles' }],
  // Une structure lue plus loin (« demandeur.structure ») se corrige là-bas : l'entité n'a pas de champ à remplir.
  'entite-cloisonnee': (ligne, { apres }) => (apres.entities[ligne.element]?.behaviors?.dataScope?.length === 1 ? [{ choice: 'path', label: 'Lire la structure à travers une relation', value: 'path' }, { choice: 'structure', label: 'Les rattacher tous à une même structure', value: 'text' }] : []).concat({ choice: 'leaveEmpty', label: 'Les laisser sans structure : seuls les rôles qui voient tout les verront' }),
  'circuit-change': (ligne) => [...(ligne.cannotFinish ? [] : [{ choice: 'finish', label: 'Finir comme prévu', proposed: true }]), recommencer(ligne)],
  'circuit-garde-bloque': (ligne) => [recommencer(ligne)],
  'cloisonnement-change': () => [COMPRIS],
  'etat-sans-sortie': () => [COMPRIS],
  'langue-changee': () => [COMPRIS],
  'document-change': () => [COMPRIS],
  'format-de-nombre-change': () => [COMPRIS, DEVELOPPEUR],
};

/** Choix offerts pour une ligne ; ce que l'outil ne sait pas faire est confié à un développeur, jamais passé sous silence. */
export const choixPour = (ligne, modeles) => (CHOIX[ligne.code] ?? (() => [DEVELOPPEUR]))(ligne, modeles);

/** Empreinte de la question posée. */
const question = ({ code, element, text }) => createHash('sha256').update(JSON.stringify([code, element, text])).digest('hex').slice(0, 16);

/** Une valeur retenue hier peut ne plus convenir au modèle d'aujourd'hui (code d'arrivée retiré à son tour) : la question se repose. */
function convient(ligne, choix, valeur, apres) {
  try {
    controler(ligne, choix, valeur, apres, (message, code) => { throw new ErreurDecision(message, code); });
    return true;
  } catch (e) {
    if (e instanceof ErreurDecision) return false;
    throw e;
  }
}

/**
 * Plan complété : chaque ligne à décider reçoit `question`, ses `choices` et, si l'analyste a répondu, sa `decision` ;
 * une perte décidée passe à l'effet « loss ». `pending` compte les questions sans réponse.
 */
export function plierLesDecisions(plan, decisions, modeles) {
  const parQuestion = new Map(decisions.map((d) => [d.question, d]));
  const lines = plan.lines.map((l) => {
    if (l.effect !== 'decision') return l;
    const q = question(l);
    const d = parQuestion.get(q);
    const choices = choixPour(l, modeles);
    const choisi = d && choices.find((c) => c.choice === d.choice && (!c.value || convient(l, c, d.value, modeles.apres)));
    return { ...l, question: q, choices, ...(choisi ? { decision: d, ...(choisi.loss ? { effect: 'loss' } : {}) } : {}) };
  });
  const compte = (e) => lines.filter((l) => l.effect === e).length;
  return { ...plan, summary: { ...plan.summary, decision: compte('decision'), loss: compte('loss') }, pending: lines.filter((l) => l.question && !l.decision).length, lines };
}

/** Réponse de l'analyste à une question du plan, contrôlée ; elle remplace la précédente. */
export function decider(plan, modeles, { question: q, choix, valeur, confirmePerte = false, par, instant }) {
  const refuser = (message, code) => { throw new ErreurDecision(message, code); };
  if (typeof par !== 'string' || !par.trim()) refuser('une décision porte le nom de la personne qui la prend', 'auteur-manquant');
  const ligne = plan.lines.find((l) => l.question === q);
  if (!ligne) refuser('cette question ne se pose pas, ou plus : relisez le plan', 'question-inconnue');
  const choisi = ligne.choices.find((c) => c.choice === choix);
  if (!choisi) refuser(`« ${choix} » n'est pas un des choix offerts (${ligne.choices.map((c) => c.choice).join(', ')})`, 'choix-inconnu');
  if (choisi.loss && !confirmePerte) refuser(`« ${choisi.label} » : ces valeurs seront perdues, il faut le confirmer`, 'perte-a-confirmer');
  if (!choisi.value && valeur !== undefined) refuser(`« ${choisi.label} » ne prend pas de valeur`, 'valeur-inattendue');
  if (choisi.value) controler(ligne, choisi, valeur, modeles.apres, refuser);
  return { question: q, code: ligne.code, element: ligne.element, choice: choix, ...(choisi.value ? { value: valeur } : {}), ...(choisi.loss ? { lossConfirmed: true } : {}), by: par.trim(), at: instant };
}

function controler(ligne, choisi, valeur, apres, refuser) {
  if (valeur === undefined || valeur === null || valeur === '') refuser(`« ${choisi.label} » attend une valeur`, 'valeur-manquante');
  const inconnue = (message) => refuser(message, 'valeur-refusee');
  if (choisi.value === 'code') {
    const codes = (apres.enums[ligne.element.slice(0, ligne.element.lastIndexOf('.'))]?.values ?? []).map((v) => v.code);
    if (!codes.includes(valeur)) inconnue(`« ${valeur} » n'est pas une valeur de la nouvelle liste (${codes.join(', ')})`);
  } else if (choisi.value === 'literal') {
    const membre = membreDe(apres, ligne.element);
    if (!membre.enum && TEXTES.includes(membre.type) && typeof valeur !== 'string') inconnue('un texte est attendu');
    const refus = controlerValeur({ ...membre, type: membre.enum ? 'enum' : membre.type }, valeur, (apres.enums[membre.enum]?.values ?? []).map((v) => v.code));
    if (refus) inconnue(refus.message);
    if (membre.maxLength && String(valeur).length > membre.maxLength) inconnue(`« ${membre.label ?? membre.name} » est limité à ${membre.maxLength} caractères`);
    if (membre.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valeur)) inconnue(`« ${valeur} » n'est pas une adresse électronique`);
    if (membre.pattern && !new RegExp(`^(?:${membre.pattern})$`, 'u').test(valeur)) inconnue(`« ${valeur} » n'a pas la forme attendue pour « ${membre.label ?? membre.name} »`);
  } else if (choisi.value === 'path') {
    // Des relations vers un seul enregistrement, de l'entité jusqu'à l'organisation.
    let ici = ligne.element;
    if (valeur === apres.entities[ici].behaviors.dataScope.join('.')) inconnue(`« ${valeur} » est la relation à remplir : indiquez où lire la structure`);
    for (const m of String(valeur).split('.')) {
      const relation = apres.entities[ici]?.members[m];
      if (!relation?.target || !['manyToOne', 'oneToOne'].includes(relation.relation)) inconnue(`« ${valeur} » : « ${m} » n'est pas une relation vers un seul enregistrement de ${ici}`);
      ici = relation.target;
    }
    if (ici !== apres.organization?.entity) inconnue(`« ${valeur} » ne mène pas à une structure`);
  } else if (typeof valeur !== 'string') inconnue('un texte est attendu');
}
