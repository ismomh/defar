// Jeu d'essai du cloisonnement par structure (docs/conception-cloisonnement.md, décision 12, section 10,
// étape 6) : erreur jeu-essai-insuffisant quand le jeu d'essai ne permet pas à la famille de contrôles « portee »
// de distinguer une portée d'une autre, ou un rôle réservé (for) d'un rôle qui vaut partout.
//
// Appelé par verifierProjet sur un projet sans erreur (les autres codes passent d'abord, cascade de la section
// 9), dont le jeu d'essai est complet : le projet est résolu, et les attendus se lisent avec les mêmes aides que
// la chaîne (src/fabrication/controles/rattachements.js : organigramme du jeu d'essai, structure d'une ligne le
// long de dataScope, portée par les vecteurs de src/portee.js). Rien n'interroge un moteur.
//
// Pour chaque rôle de portée restreinte (structure, descendants, { level }) qui lit une entité cloisonnée par
// son propre chemin (un enfant de composition suit sa racine), parmi les personas pour qui le rôle vaut :
// - deux personas dont les portées ne se recouvrent pas (deux structures sœurs), chacune avec au moins une ligne
//   de chaque entité qu'il lit ;
// - structure et descendants : une ligne dans une structure fille du rattachement d'un de ces personas (exclue
//   par structure, vue par descendants) ;
// - { level } : une ligne d'une cousine (même structure du niveau, hors du sous-arbre du rattachement du
//   persona) ; une ligne d'une autre structure de ce niveau est déjà dans les deux portées disjointes.
// Pour chaque rôle réservé (for) qu'un persona tient : un persona pour qui il vaut (rattaché sous la structure)
// et un autre pour qui il ne vaut pas (rattaché au-dehors).
// Lieu : scope ou for du rôle dans roles.json ; le message dit ce qui manque au jeu d'essai (trial.json).
import { pointeur } from './anomalies.js';
import { activeeDansLeNoyau } from './capacites.js';
import { resoudreProjet } from './resolution.js';
import { descendantsDe, ancetreDeNiveau } from './portee.js';
import {
  organigrammeDuJeu, lignesDuJeu, structureDeLaLigne, porteeDuRole, couvre, roleVaut, cheminDeCloisonnement,
} from './fabrication/controles/rattachements.js';

const formeDe = (scope) => (typeof scope === 'object' && scope ? `{ level: ${scope.level} }` : scope);
const liste = (xs) => xs.map((x) => `« ${x} »`).join(', ');

/** Rôles de module d'un persona par ses rôles applicatifs (comme la chaîne, controles/contexte.js). */
function rolesDeModule(modele, persona) {
  const roles = new Set();
  for (const r of persona.roles ?? []) for (const inclus of modele.roles[r]?.includes ?? []) roles.add(inclus);
  return [...roles];
}

/**
 * Anomalies jeu-essai-insuffisant d'un projet chargé (voir chargerProjet), déjà vérifié sans erreur. Rend la
 * liste des anomalies à ajouter (vide sans organisation, sans jeu d'essai ou sans for ni portée restreinte).
 */
export function verifierEssaiDuCloisonnement(projet) {
  // Sans la capacité organization (activée dans le noyau), ni for ni portée : rien à résoudre.
  if (!projet.trial?.document || !activeeDansLeNoyau(projet.app ?? {}, 'organization')) return [];
  let modele;
  let essai;
  try {
    ({ modele, essai } = resoudreProjet(projet));
  } catch {
    return []; // la résolution d'un projet sans erreur ne devrait pas échouer : d'autres tests le disent
  }
  if (!modele.organization || !essai) return [];
  const restreints = Object.entries(modele.moduleRoles).filter(([, r]) => r.for || (r.scope !== undefined && r.scope !== 'all'));
  if (!restreints.length) return [];

  const anomalies = [];
  const organigramme = organigrammeDuJeu(modele, essai);
  const jeu = lignesDuJeu(modele, essai);
  const login = (id, p) => String(p.login ?? id);
  const personas = Object.entries(essai.personas ?? {}).map(([id, p]) => ({ id, login: login(id, p), inclus: rolesDeModule(modele, p) }));
  const enfants = new Set(Object.values(modele.entities).flatMap((e) => Object.values(e.members).filter((m) => m.kind === 'relation' && m.composition).map((m) => m.target)));
  const lieuDe = (role, cle) => {
    const [nomModule, nom] = role.split(':');
    return { fichier: projet.modules.get(nomModule)?.fichiers?.roles ?? `modules/${nomModule}/roles.json`, chemin: pointeur('roles', nom, cle) };
  };
  const signaler = (role, cle, message) => {
    const { fichier, chemin } = lieuDe(role, cle);
    anomalies.push({ gravite: 'erreur', code: 'jeu-essai-insuffisant', fichier, chemin, message: `${message} (trial.json)` });
  };
  const structuresDe = (ref) => jeu.lignes(ref).map((l) => structureDeLaLigne(modele, jeu, ref, l));

  for (const [role, r] of restreints) {
    // Rôle réservé : quelqu'un pour qui il vaut, quelqu'un pour qui il ne vaut pas.
    if (r.for) {
      const porteurs = personas.filter((p) => p.inclus.includes(role));
      const vaut = porteurs.filter((p) => roleVaut(modele, organigramme, role, p.login));
      const dehors = porteurs.filter((p) => !roleVaut(modele, organigramme, role, p.login));
      if (porteurs.length && (!vaut.length || !dehors.length)) {
        signaler(role, 'for', `le jeu d'essai ne permet pas de vérifier que le rôle « ${role} », réservé à « ${r.for.structure} », ne vaut que là : il faut un persona qui le tient rattaché ${r.for.includeDescendants ? 'sous' : 'à'} « ${r.for.structure} » et un autre rattaché au-dehors`
          + ` (${vaut.length ? `il vaut pour ${liste(vaut.map((p) => p.id))}, pour personne au-dehors` : `aucun de ${liste(porteurs.map((p) => p.id))} n'y est rattaché`})`);
      }
    }
    if (r.scope === undefined || r.scope === 'all') continue;
    const lues = Object.entries(r.entities ?? {}).filter(([ref, d]) => d.access !== 'none' && cheminDeCloisonnement(modele, ref) && !enfants.has(ref)).map(([ref]) => ref);
    if (!lues.length) continue;
    const forme = formeDe(r.scope);
    const tenants = personas.filter((p) => p.inclus.includes(role) && roleVaut(modele, organigramme, role, p.login) && organigramme.rattachement(p.login) !== null);
    const ensembles = new Map(tenants.map((p) => [p.id, porteeDuRole(modele, organigramme, role, p.login)]));
    const garnie = (p) => lues.every((ref) => structuresDe(ref).some((s) => couvre(ensembles.get(p.id), s)));
    const disjointes = (a, b) => ![...ensembles.get(a.id).structures].some((s) => ensembles.get(b.id).structures.has(s));
    const garnis = tenants.filter(garnie);
    const paire = garnis.some((a) => garnis.some((b) => a !== b && disjointes(a, b)));
    if (!paire) {
      signaler(role, 'scope', `le jeu d'essai ne permet pas de distinguer la portée ${forme} du rôle « ${role} » d'une autre : il faut deux personas de ce rôle rattachés à deux structures sœurs, dont les portées ne se recouvrent pas,`
        + ` chacune avec au moins une ligne de ${liste(lues)} (personas du rôle : ${tenants.length ? liste(tenants.map((p) => `${p.id} à ${organigramme.rattachement(p.login)}`)) : 'aucun rattaché'})`);
      continue;
    }
    // Forme : ce qui sépare cette forme de la plus proche.
    const lignesHors = (ref, p, garder) => structuresDe(ref).some((s) => s !== null && garder(s, organigramme.rattachement(p.login)));
    if (r.scope === 'structure' || r.scope === 'descendants') {
      const fille = (s, rat) => s !== rat && descendantsDe(organigramme.index, rat).has(s);
      const manque = lues.filter((ref) => !tenants.some((p) => lignesHors(ref, p, fille)));
      if (manque.length) {
        signaler(role, 'scope', `le jeu d'essai ne permet pas de distinguer la portée ${forme} du rôle « ${role} » de la portée ${r.scope === 'structure' ? 'descendants' : 'structure'} : il faut une ligne de ${liste(manque)}`
          + ` dans une structure fille de celle d'un persona du rôle (${liste(tenants.map((p) => `${p.id} à ${organigramme.rattachement(p.login)}`))})`);
      }
    } else if (typeof r.scope === 'object') {
      const niveau = r.scope.level;
      const cousine = (s, rat) => {
        const site = ancetreDeNiveau(organigramme.index, rat, niveau);
        return site !== null && site !== rat && descendantsDe(organigramme.index, site).has(s) && !descendantsDe(organigramme.index, rat).has(s);
      };
      // (Une ligne d'un autre niveau : déjà dans les deux portées disjointes de la première exigence.)
      const sansCousine = lues.filter((ref) => !tenants.some((p) => lignesHors(ref, p, cousine)));
      if (sansCousine.length) {
        signaler(role, 'scope', `le jeu d'essai ne permet pas de distinguer la portée ${forme} du rôle « ${role} » de la portée descendants : il faut une ligne de ${liste(sansCousine)}`
          + ` dans le même ${niveau} qu'un persona du rôle rattaché en dessous, hors de sa propre structure et de ses filles (${liste(tenants.map((p) => `${p.id} à ${organigramme.rattachement(p.login)}`))})`);
      }
    }
  }
  return anomalies;
}
