// Répétition d'une mise à jour (docs/conception-mise-a-jour.md, M9) : la nouvelle version est essayée sur une copie de la
// base en service, chez l'exploitant, et rend un compte rendu fait de nombres, jamais d'une valeur saisie. Ce fichier
// écrit la feuille que la version livrée emporte (ce qu'il y a à compter, sous les noms de la base de départ) et relit
// le compte rendu. Fonctions pures.
import { createHash } from 'node:crypto';
import { traducteur } from './noms.js';

export const FORMAT_FEUILLE = 'defar-feuille-de-repetition/1';
export const FORMAT_REPETITION = 'defar-repetition/1';

/** Empreinte du modèle livré, du plan et des réponses : en changer un périme la répétition. L'auteur et la date n'y comptent pas. */
export function empreinteDuPlan(plan, modele) {
  const lignes = plan.lines.map(({ code, element, text, decision: d }) => JSON.stringify([code, element, text, d?.choice ?? null, d?.value ?? null])).sort();
  return createHash('sha256').update(JSON.stringify([plan.application, plan.from, plan.to, modele, lignes])).digest('hex');
}

const couper = (element) => { const i = element.lastIndexOf('.'); return [element.slice(0, i), element.slice(i + 1)]; };
const nomDe = (ref) => { const [module, entity] = ref.split(':'); return { module, entity }; };
const colonneDe = (membre) => ({ member: membre.name, ...(membre.target || ['file', 'image'].includes(membre.type) ? { link: true } : {}) });
/** Un membre dont la table de l'entité porte la colonne : ni calculé, ni tenu de l'autre côté du lien. */
const enColonne = (m) => m && !m.computed && !['oneToMany', 'manyToMany'].includes(m.relation) && !(m.relation === 'oneToOne' && m.inverse);

const REMPLIS = ['membre-retire', 'calcul-ajoute', 'type-change', 'liste-changee', 'cible-changee', 'format-de-nombre-change'];
const VIDES = ['devenu-obligatoire'];
const TOUS = ['entite-retiree', 'membre-obligatoire-ajoute', 'calcul-retire', 'suppression-logique-retiree', 'entite-cloisonnee'];

/** Ce qu'il faut compter dans la base de départ pour dire combien d'enregistrements une question touche ; null si rien ne se compte. */
function compte(ligne, { avant, suivi }) {
  const ancienne = (ref) => (avant.entities[ref] && !suivi.entites.get(ref) ? ref : [...suivi.entites].find(([, courant]) => courant === ref)?.[0] ?? null);
  if (ligne.kind === 'approval') {
    const [cycle, transition] = couper(ligne.element.split('@')[0]);
    const w = avant.workflows.find((x) => x.id === cycle);
    const courante = w && suivi.entites.get(w.entity);
    return courante && w.transitions.some((t) => t.id === transition) ? { what: 'approvals', entity: courante, transition } : null;
  }
  if (TOUS.includes(ligne.code)) {
    const ref = ligne.kind === 'member' ? couper(ligne.element)[0] : ligne.element;
    const depart = avant.entities[ref] && ligne.code === 'entite-retiree' ? ref : ancienne(ref);
    return depart && { what: ligne.code === 'suppression-logique-retiree' ? 'deleted' : 'rows', ...nomDe(depart) };
  }
  if (REMPLIS.includes(ligne.code) || VIDES.includes(ligne.code)) {
    const [ref, nom] = couper(ligne.element);
    const depart = ligne.code === 'membre-retire' ? ref : ancienne(ref);
    const membre = depart && (ligne.code === 'membre-retire' ? avant.entities[depart].members[nom]
      : avant.entities[depart].members[[...suivi.membres.get(depart)].find(([, courant]) => courant === nom)?.[0]]);
    return enColonne(membre) ? { what: VIDES.includes(ligne.code) ? 'empty' : 'filled', ...nomDe(depart), ...colonneDe(membre) } : null;
  }
  if (['code-retire', 'etat-retire'].includes(ligne.code)) {
    const [liste, code] = couper(ligne.element);
    const champs = Object.entries(avant.entities).flatMap(([ref, e]) => Object.values(e.members).filter((m) => m.enum === liste && enColonne(m)).map((m) => ({ ...nomDe(ref), ...colonneDe(m) })));
    return champs.length ? { what: 'value', value: code, fields: champs } : null;
  }
  return null;
}

/** Feuille emportée par la version livrée : l'empreinte du plan (avec celle du modèle, `modele`) et, par question, ce qu'il faut compter. */
export function feuilleDeRepetition({ plan, modeles, renommages, modele }) {
  const noms = traducteur(modeles.avant, renommages);
  return {
    format: FORMAT_FEUILLE, application: plan.application, from: plan.from, to: plan.to, plan: empreinteDuPlan(plan, modele),
    questions: plan.lines.filter((l) => l.question).map((l) => ({ question: l.question, count: compte(l, noms) })),
  };
}

const entier = (v) => Number.isInteger(v) && v >= 0;
const nombreOuRien = (v) => v === null || entier(v);
const nom = (v) => typeof v === 'string' && /^[\w:.-]{1,200}$/.test(v);
const objet = (cles) => (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === Object.keys(cles).length
  && Object.entries(cles).every(([k, bon]) => Object.hasOwn(v, k) && bon(v[k]));
const liste = (bon) => (v) => Array.isArray(v) && v.every(bon);

/** Codes des écarts d'un compte rendu : des phrases écrites ici, jamais un texte venu de la base. */
export const ECARTS = {
  rows: 'le nombre d\'enregistrements a changé',
  approvals: 'des demandes en cours n\'ont pas été retrouvées',
  definition: 'des demandes en cours ne retrouvent pas leur circuit',
  tasks: '« Mes tâches » ne se lit pas pour un approbateur',
  records: 'un dossier en cours ne se lit pas',
};

const CONFORME = objet({
  format: (v) => v === FORMAT_REPETITION, application: nom, from: nom, to: nom, plan: (v) => /^[0-9a-f]{64}$/.test(v),
  at: (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v)) && v.length <= 40,
  durations: objet({ migration: entier, start: entier }),
  tables: liste(objet({ table: nom, before: nombreOuRien, after: nombreOuRien })),
  approvals: objet({ before: entier, kept: entier, closed: entier, reopened: entier, moved: entier }),
  reading: objet({ people: entier, unreadableTasks: entier, records: entier, unreadableRecords: entier }),
  states: liste(objet({ workflow: nom, state: nom, records: entier })),
  questions: liste(objet({ question: (v) => /^[0-9a-f]{16}$/.test(v), records: nombreOuRien })),
  problems: liste((v) => Object.hasOwn(ECARTS, v)),
  succeeded: (v) => typeof v === 'boolean',
});

/** Vrai pour un compte rendu lisible et fermé : aucune clé ni aucun texte de plus, donc aucune valeur saisie. */
export const compteRenduConforme = (rapport) => CONFORME(rapport) && rapport.succeeded === (rapport.problems.length === 0);

const nombre = (n, un, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;
const duree = (ms) => (ms < 60000 ? nombre(Math.max(1, Math.round(ms / 1000)), 'seconde') : nombre(Math.ceil(ms / 60000), 'minute'));

/** Ce qu'une répétition a compté, en lignes « libellé, valeur » : pour la commande, le studio et le bon. */
export function lignesDeLaRepetition({ tables, approvals: a, reading: r, durations: d }) {
  const communes = tables.filter((t) => t.before !== null && t.after !== null);
  const total = (quand) => communes.reduce((n, t) => n + t[quand], 0);
  const ligne = (libelle, valeur) => ({ libelle, valeur });
  return [
    ligne('Enregistrements avant et après', `${total('before')} et ${total('after')}`),
    ...communes.filter((t) => t.before !== t.after).map((t) => ligne(`Table ${t.table}, avant et après`, `${t.before} et ${t.after}`)),
    ...(a.before ? [ligne('Demandes en cours retrouvées', `${a.kept + a.closed} sur ${a.before}`)] : []),
    ...(a.closed ? [ligne('Dont l\'approbation recommence ou s\'arrête', String(a.closed))] : []),
    ...(a.moved ? [ligne('Enregistrements sortis d\'un état retiré', String(a.moved))] : []),
    ...(r.records ? [ligne('Dossiers en cours relus', `${r.records - r.unreadableRecords} sur ${r.records}`)] : []),
    ligne('Durée de la mise à jour', duree(d.migration + d.start)),
  ];
}
