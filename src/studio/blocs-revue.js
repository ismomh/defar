// Ce que l'analyste décide dans une revue (docs/conception-decider-des-changements.md) : les lignes ordinaires réunies en
// blocs qui vont ensemble, les autres posées en questions. Les dépendances viennent du modèle, jamais de l'IA : une ligne
// dépend d'une autre si elle ne s'applique pas sans elle, ou si elle cite un élément que l'autre crée. L'IA peut nommer et
// découper les blocs ; elle ne peut ni en exclure une ligne, ni y ranger ce qui demande une réponse. Fonctions pures.
import { appliquerOperations } from '../edition.js';
import { elementDuLieu, cleElement, indexDesUtilisations, segmentsDuPointeur } from '../utilisations.js';
import { lecteurEspace, libelles, pluriel } from '../lieux.js';
import { aTrancher, titreLigne } from './interface.js';
import { composer } from './rejeu.js';

const sansNotes = ({ pourquoi, hypothese, ...op }) => op;
/** Au-delà, chercher ce que l'absence de chaque ligne empêche coûterait trop : seules les citations comptent. */
const ESSAIS_MAX = 60;

/** Clé d'utilisation de ce que désigne un changement : un attribut plutôt que son objet. */
function cleDuChangement(espace, c) {
  const e = c.fichier ? elementDuLieu(espace, c.fichier, segmentsDuPointeur(c.chemin)) : null;
  return !e ? null : cleElement(e.membre ? { sorte: 'membre', module: e.module, entite: e.nom, nom: e.membre } : e);
}

/** Dépendances entre lignes : [{ ligne, de }], « la ligne ne vaut pas sans l'autre ». */
export function dependancesDesLignes(espace, { operations, lignes }) {
  if (operations.length < 2) return [];
  const paires = new Set();
  const relier = (ligne, de) => { if (de !== null && de !== undefined && ligne !== de) paires.add(`${ligne}|${de}`); };
  const etats = [espace];
  for (const op of operations) etats.push(appliquerOperations(etats.at(-1), [sansNotes(op)]).espace);
  // Ce qu'une ligne crée, et les endroits où chaque ligne cite quelque chose de plus qu'avant elle.
  const createur = new Map();
  lignes.forEach((l, i) => { for (const c of l.changements ?? []) if (c.nature === 'ajout') { const cle = cleDuChangement(etats[i + 1], c); if (cle && !createur.has(cle)) createur.set(cle, i); } });
  if (createur.size) {
    let avant = indexDesUtilisations(espace);
    operations.forEach((_, i) => {
      const apres = indexDesUtilisations(etats[i + 1]);
      for (const [cle, k] of createur) {
        if (k === i) continue;
        const lieux = (x) => (x.utilisations.get(cle) ?? []).length;
        if (lieux(apres) > lieux(avant)) relier(i, k);
      }
      avant = apres;
    });
  }
  if (operations.length <= ESSAIS_MAX) {
    const toutes = [...operations.keys()];
    for (const i of toutes.slice(0, -1)) for (const e of composer(espace, operations, toutes.filter((j) => j !== i)).entraines) relier(e.indice, i);
  }
  return [...paires].map((p) => p.split('|').map(Number)).map(([ligne, de]) => ({ ligne, de })).sort((a, b) => a.ligne - b.ligne || a.de - b.de);
}

/** Libellé de l'objet que touche une ligne isolée : plusieurs réglages du même objet se décident ensemble. */
function objetTouche(espace, l) {
  const c = l.changements?.[0];
  const e = c?.fichier ? elementDuLieu(espace, c.fichier, segmentsDuPointeur(c.chemin)) : null;
  return e?.sorte === 'entite' ? { cle: cleElement(e), label: libelles(lecteurEspace(espace)).entite(e.module, e.nom) } : null;
}

/**
 * Blocs des lignes ordinaires d'une proposition : [{ titre, effet?, lignes, agent? }]. D'abord ceux que l'IA a nommés
 * (`p.blocs`), sans les lignes à trancher ; puis, pour le reste, les lignes qui dépendent les unes des autres.
 */
export function blocsDeLaRevue(espace, p, dependances) {
  const ordinaires = new Set(p.lignes.filter((l) => !aTrancher(l)).map((l) => l.indice));
  const blocs = (p.blocs ?? []).map((b) => ({ titre: b.titre, ...(b.effet ? { effet: b.effet } : {}), lignes: b.lignes.filter((i) => ordinaires.has(i)), agent: true })).filter((b) => b.lignes.length);
  const reste = [...ordinaires].filter((i) => !blocs.some((b) => b.lignes.includes(i)));
  const chef = new Map(reste.map((i) => [i, i]));
  const racine = (i) => (chef.get(i) === i ? i : racine(chef.get(i)));
  const unir = (a, b) => { if (chef.has(a) && chef.has(b)) { const [x, y] = [racine(a), racine(b)].sort((m, n) => m - n); chef.set(y, x); } };
  for (const { ligne, de } of dependances) unir(ligne, de);
  for (const l of p.liens ?? []) for (const i of l.lignes) unir(i, l.activation);
  const groupes = new Map();
  for (const i of reste) { const r = racine(i); groupes.set(r, [...(groupes.get(r) ?? []), i]); }
  const parObjet = new Map();
  for (const lignes of groupes.values()) {
    const l = p.lignes[lignes[0]];
    const objet = lignes.length === 1 ? objetTouche(espace, l) : null;
    if (objet && parObjet.has(objet.cle)) { parObjet.get(objet.cle).lignes.push(...lignes); continue; }
    const bloc = { titre: titreLigne(l), lignes: [...lignes] };
    if (objet) parObjet.set(objet.cle, Object.assign(bloc, { objet: objet.label }));
    blocs.push(bloc);
  }
  return blocs.map(({ objet, ...b }) => (objet && b.lignes.length > 1 ? { ...b, titre: `Réglages de « ${objet} »` } : b));
}

// ---- Questions ---------------------------------------------------------------------------------------------------

const ARTICLES = [[/^de l'/, 'l\''], [/^du /, 'le '], [/^de la /, 'la '], [/^des /, 'les '], [/^d'/, ''], [/^de /, '']];
const sansPoint = (t) => String(t).replace(/\.$/, '');
const auMilieu = (t) => (/^[A-ZÉÈÀ][a-zéèàç' ]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);

/** Ce que le jeu d'essai perdrait avec un attribut supprimé : la seule trace qu'on ait de son usage. */
function pertes(espace, op) {
  if (op.op !== 'supprimerAttribut') return null;
  const lignes = [...espace.fichiers].filter(([f, d]) => f.startsWith(`modules/${op.module}/data/`) && (d?.entity === op.entite || d?.entity === `${op.module}:${op.entite}`)).flatMap(([, d]) => (Array.isArray(d.rows) ? d.rows : []));
  if (!lignes.length) return null;
  const n = lignes.filter((r) => r?.[op.attribut] !== undefined && r[op.attribut] !== null && r[op.attribut] !== '').length;
  return n ? `${pluriel(n, 'enregistrement')} du jeu d'essai ${n > 1 ? 'en ont' : 'en a'} une valeur, qui disparaît avec.` : 'Aucun enregistrement du jeu d\'essai ne s\'en sert.';
}

/** Personnes du jeu d'essai qui portent le rôle applicatif dont les droits changent : c'est à elles que la question s'adresse. */
function porteurs(espace, l) {
  const roles = new Set((l.sensibles ?? []).filter((x) => x.ref?.sorte === 'roleApplicatif').map((x) => x.ref.nom));
  if (!roles.size) return null;
  const noms = Object.entries(espace.fichiers.get('trial.json')?.personas ?? {}).filter(([, p]) => (Array.isArray(p?.roles) ? p.roles : []).some((r) => roles.has(r))).map(([id, p]) => String(p.label ?? id).split(',')[0]);
  const quel = roles.size > 1 ? 'Ces rôles sont portés' : 'Ce rôle est porté';
  if (!noms.length) return roles.size > 1 ? 'Personne ne porte ces rôles dans le jeu d\'essai.' : 'Personne ne porte ce rôle dans le jeu d\'essai.';
  const montres = noms.slice(0, 5);
  const reste = noms.length - montres.length;
  return `${quel} par ${reste ? `${montres.join(', ')} et ${reste} de plus` : [montres.slice(0, -1).join(', '), montres.at(-1)].filter(Boolean).join(' et ')} dans le jeu d'essai.`;
}

/**
 * Question que pose une ligne à trancher, avec ses deux réponses en toutes lettres : { question, precision?, oui, non }.
 * « Oui » fait toujours ce que la proposition demande, « Non » laisse toujours le projet comme il est.
 */
export function questionDeLaLigne(espace, l) {
  const titre = sansPoint(titreLigne(l));
  const signale = (s) => l.signalements.includes(s);
  const un = l.sensibles?.length === 1 ? sansPoint(l.sensibles[0].titre) : null;
  const retire = /^Suppression (.+)$/.exec(titre);
  if (retire && (signale('suppression') || !l.sensibles?.length)) {
    const [motif, article] = ARTICLES.find(([m]) => m.test(retire[1])) ?? [/^/, ''];
    const precision = pertes(espace, l.operation);
    return { question: `Faut-il supprimer ${article}${retire[1].replace(motif, '')} ?`, ...(precision ? { precision } : {}), oui: { titre: 'Oui, supprimer', detail: 'N\'existera plus dans l\'application' }, non: { titre: 'Non, garder', detail: 'Rien ne change sur ce point' } };
  }
  if (signale('attente modifiée') || l.sensibles?.some((x) => x.nature === 'attente')) return { question: `Le résultat attendu a-t-il vraiment changé ?`, precision: `${un ?? titre}.`, oui: { titre: 'Oui, il a changé', detail: 'Le scénario attendra le nouveau résultat' }, non: { titre: 'Non, garder l\'ancien', detail: 'Le scénario ne change pas' } };
  const qui = porteurs(espace, l);
  if (l.sensibles?.length) return { question: un ? `${un} : est-ce voulu ?` : 'Ces changements sensibles sont-ils voulus ?', ...(un && !qui ? {} : { precision: [un ? null : `${titre}.`, qui].filter(Boolean).join(' ') }), oui: { titre: 'Oui, faire ce changement', detail: 'Comme décrit dans « Après »' }, non: { titre: 'Non, ne rien changer', detail: 'Reste comme dans « Avant »' } };
  if (signale('suppression')) return { question: 'Faut-il faire ce retrait ?', precision: `${titre}.`, oui: { titre: 'Oui, retirer', detail: 'N\'existera plus dans l\'application' }, non: { titre: 'Non, garder', detail: 'Rien ne change sur ce point' } };
  if (signale('ajouté par hypothèse')) return { question: 'Cette supposition est-elle juste ?', precision: `Votre demande ne le disait pas : ${auMilieu(titre)}.`, oui: { titre: 'Oui, c\'est bien ça', detail: 'Le changement est fait' }, non: { titre: 'Non, sans cela', detail: 'Rien ne change sur ce point' } };
  return { question: 'Voulez-vous aussi ce changement ?', precision: `Il va au-delà de votre demande : ${auMilieu(titre)}.`, oui: { titre: 'Oui, le faire aussi', detail: 'Le changement est fait' }, non: { titre: 'Non, m\'en tenir à ma demande', detail: 'Rien ne change sur ce point' } };
}

/** Tout ce que la page ajoute à une proposition en attente : dépendances, blocs, questions. */
export function composerRevue(espace, p) {
  let dependances = [];
  // Une proposition qui ne s'applique plus n'a ni dépendances ni choix : la revue le dit autrement.
  try { dependances = dependancesDesLignes(espace, p); } catch { /* lignes isolées */ }
  return { dependances, blocs: blocsDeLaRevue(espace, p, dependances), questions: Object.fromEntries(p.lignes.filter(aTrancher).map((l) => [l.indice, questionDeLaLigne(espace, l)])) };
}
