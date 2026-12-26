// « Effet sur les données » dans le studio (docs/conception-mise-a-jour.md, M12 ; maquette docs/design/maquettes/UX-D/) :
// le plan d'une mise à jour (src/mise-a-jour/plan.js) mis en mots et en choix pour la page. Rien n'est calculé ici sur
// les données : le studio n'a pas accès à la base en service. Les nombres viennent de la dernière répétition déposée ;
// sans elle, il dit qu'il les ignore au lieu d'en inventer.
import { ECARTS, lignesDeLaRepetition } from '../mise-a-jour/repetition.js';
import { miseAJourAVenir, repetitionDeposee } from '../mise-a-jour/versions.js';

const TYPES_DE_CHAMP = { integer: 'number', decimal: 'number', amount: 'number', date: 'date', boolean: 'boolean' };
const LONGUEUR_D_UN_CHEMIN = 3;
const UN_SEUL = ['manyToOne', 'oneToOne'];

/** Espaces insécables : un « ? » ou un guillemet ne passe pas seul à la ligne. */
const typographie = (s) => s.replace(/« /g, '«\u00a0').replace(/ (?=[»?:;!])/g, '\u00a0');
const majuscule = (s) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
/** « Titre : précision » en deux morceaux ; la précision est facultative. */
function enDeux(texte) {
  const i = texte.indexOf(' : ');
  return i < 0 ? { titre: texte, detail: null } : { titre: texte.slice(0, i), detail: `${majuscule(texte.slice(i + 3))}.` };
}
const coupe = (element) => [element.slice(0, element.lastIndexOf('.')), element.slice(element.lastIndexOf('.') + 1)];
const codesDe = (liste) => (liste?.values ?? []).map((v) => ({ valeur: v.code, libelle: v.label ?? v.code }));

/** Relations d'une entité qui mènent à une structure, sans celle qu'il s'agit de remplir. */
function cheminsVersLaStructure(modele, entite) {
  const aRemplir = modele.entities[entite].behaviors.dataScope.join('.');
  const trouves = [];
  const suivre = (ici, chemin, libelles) => {
    for (const [nom, m] of Object.entries(modele.entities[ici]?.members ?? {})) {
      if (!m.target || !UN_SEUL.includes(m.relation) || m.hidden) continue;
      const [c, l] = [[...chemin, nom], [...libelles, m.label ?? nom]];
      if (m.target === modele.organization?.entity) { if (c.join('.') !== aRemplir) trouves.push({ valeur: c.join('.'), libelle: l.join(', puis ') }); } else if (c.length < LONGUEUR_D_UN_CHEMIN) suivre(m.target, c, l);
    }
  };
  suivre(entite, [], []);
  return trouves;
}

/** Ce que la page demande pour un choix qui attend une valeur : une liste d'options, ou un champ. */
function saisieDe(ligne, choix, { apres }) {
  if (!choix.value) return null;
  const [porteur, nom] = coupe(ligne.element);
  if (choix.value === 'code') return { champ: 'liste', libelle: ligne.code === 'etat-retire' ? 'Nouvel état' : 'Nouvelle valeur', options: codesDe(apres.enums[porteur]) };
  if (choix.value === 'path') return { champ: 'liste', libelle: 'Relation à suivre', options: cheminsVersLaStructure(apres, ligne.element) };
  if (choix.value === 'literal') {
    const membre = apres.entities[porteur].members[nom];
    if (membre.enum) return { champ: 'liste', libelle: 'Valeur donnée à tous', options: codesDe(apres.enums[membre.enum]) };
    return { champ: TYPES_DE_CHAMP[membre.type] ?? 'text', libelle: 'Valeur donnée à tous' };
  }
  return { champ: 'text', libelle: 'Code de la structure' };
}

/** Étapes d'un circuit modifié, avant et après ; null si l'une des deux versions ne se retrouve pas (renommage, action retirée). */
function circuitsDe(ligne, { avant, apres }) {
  if (ligne.code !== 'circuit-change') return null;
  const [cycle, action] = coupe(ligne.element);
  const etapes = (modele) => {
    const w = modele.workflows.find((x) => x.id === cycle);
    const t = w?.transitions.find((x) => x.id === action);
    return w?.approvals?.[t?.approval]?.steps.map((s) => s.label ?? s.name ?? 'Étape') ?? null;
  };
  const [a, b] = [etapes(avant), etapes(apres)];
  return a && b ? { avant: a.map((libelle) => ({ libelle })), apres: b.map((libelle) => ({ libelle, ...(a.includes(libelle) ? {} : { neuf: true }) })) } : null;
}

function questionDe(ligne, modeles, touches) {
  const choix = ligne.choices.map((c) => ({ choix: c.choice, ...enDeux(c.label), propose: Boolean(c.proposed), perte: Boolean(c.loss), saisie: saisieDe(ligne, c, modeles) }));
  const d = ligne.decision;
  const pris = d && choix.find((c) => c.choix === d.choice);
  const valeur = d?.value === undefined ? null : pris.saisie?.options?.find((o) => o.valeur === d.value)?.libelle ?? (typeof d.value === 'boolean' ? (d.value ? 'oui' : 'non') : String(d.value));
  return {
    id: ligne.question, texte: typographie(ligne.text), choix, touches: touches.get(ligne.question) ?? null, circuits: circuitsDe(ligne, modeles),
    decision: d ? { choix: d.choice, valeur: d.value ?? null, texte: `${pris.titre}${valeur === null ? '' : ` : ${valeur}`}`, perte: pris.perte, par: d.by, le: d.at } : null,
  };
}

/** Dernière répétition déposée ; son compte rendu ne vaut plus si le projet a changé depuis la préparation. */
const repetitionDe = ({ rapport, perimee }, aJour) => ({
  le: rapport.at, etat: perimee || !aJour ? 'perimee' : rapport.succeeded ? 'conforme' : 'ecart',
  ecarts: rapport.problems.map((c) => majuscule(ECARTS[c])), lignes: lignesDeLaRepetition(rapport),
});

/**
 * Effet du modèle courant sur l'application en service, pour la page.
 * @param {{ modele: object, copie?: string, catalogue?: string }} etat voir miseAJourAVenir
 */
export function vueMiseAJour(dossierProjet, etat) {
  const { enService, preparee, aJour, inchange, plan, modeles } = miseAJourAVenir(dossierProjet, etat);
  const lignes = (effet) => (plan?.lines ?? []).filter((l) => l.effect === effet && !l.question).map((l) => typographie(l.text));
  const deposee = repetitionDeposee(dossierProjet);
  const touches = new Map(deposee?.rapport.questions.map((q) => [q.question, q.records]));
  return {
    version: etat.modele.app.version,
    enService: enService && { version: enService.version, depuis: enService.inServiceAt },
    preparee: preparee && { version: preparee.version, le: preparee.preparedAt, aJour },
    inchange,
    questions: (plan?.lines ?? []).filter((l) => l.question).map((l) => questionDe(l, modeles, touches)),
    // valable : pour la version préparée elle-même, même si le projet a changé depuis.
    repetition: deposee && { ...repetitionDe(deposee, aJour), valable: deposee.valable },
    enAttente: plan?.pending ?? 0, automatiques: lignes('automatic'), sansEffet: lignes('none'),
  };
}
