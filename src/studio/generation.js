// « Générer… » depuis un objet (docs/conception-generer-depuis-un-objet.md, maquette UX-GO) : la page envoie ses choix,
// le studio les complète, dit ce qu'ils donneraient et montre chaque écran, sans rien écrire. À l'écriture, les mêmes
// choix sont composés de nouveau sur l'état relu : la page n'envoie jamais d'opérations. Le contenu vient de
// src/generation-objet.js.
import { appliquerOperations, ErreurEdition } from '../edition.js';
import { attributionDeDepart, departDeLaGeneration, ECRANS_PROPOSES, genererDepuisObjet, SANS_CYCLE, titresProposes } from '../generation-objet.js';
import { cycleDe, modelesProposes } from '../modeles-cycle.js';
import { resoudre } from '../references.js';
import { cleDAnomalie, DemandeInvalide, menuDeLApplication, rendre, titreLibre } from './creation-ecran.js';
import { champsDe, enregistrementsDe, personnesDeLEssai } from './fiche-application.js';
import { verificationPartagee } from './verification.js';
import { lecteurAvecCatalogue } from '../phrases-cloisonnement.js';

const NOM = /^[A-Za-z0-9_-]{1,120}$/;
const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const minuscule = (t) => (/^\p{Lu}\p{Lu}/u.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));

function controler(d) {
  const faux = (quoi) => { throw new DemandeInvalide(`générer depuis un objet : ${quoi}`); };
  if (!estObjet(d)) faux('une demande est attendue ({ module, entite, … })');
  for (const cle of ['module', 'entite']) if (typeof d[cle] !== 'string' || !NOM.test(d[cle])) faux(`« ${cle} » manquant ou illisible`);
  for (const cle of ['modele', 'fonctionnalite', 'montre', 'persona']) if (d[cle] !== undefined && d[cle] !== null && (typeof d[cle] !== 'string' || d[cle].length > 200)) faux(`« ${cle} » est un texte`);
  if (d.ecrans !== undefined && !(Array.isArray(d.ecrans) && d.ecrans.every((f) => ECRANS_PROPOSES.includes(f)))) faux('« ecrans » est une liste de formes');
  for (const cle of ['titres', 'acteurs', 'menu']) if (d[cle] !== undefined && d[cle] !== null && !estObjet(d[cle])) faux(`« ${cle} » est un objet`);
  if (Object.values(d.titres ?? {}).some((t) => typeof t !== 'string' || t.length > 200)) faux('un titre est un texte');
  if (Object.values(d.menu ?? {}).some((t) => t !== null && (typeof t !== 'string' || t.length > 200))) faux('un choix du menu est un texte');
  for (const a of Object.values(d.acteurs ?? {})) if (!estObjet(a) || !['role', 'nouveau'].some((k) => typeof a[k] === 'string' && a[k].length <= 200)) faux('chaque rôle du modèle est donné à un rôle, ou à un nouveau');
}

/**
 * Choix de la page, complétés de ce qu'elle n'a pas encore dit. Rend { depart, modeles, choisi, demande } où `demande` est
 * celle de genererDepuisObjet ; null si l'objet n'existe pas.
 */
function completer(espace, d, organisation) {
  const depart = departDeLaGeneration(espace, d.module, d.entite);
  if (!depart) return null;
  const modeles = depart.sansCycle ? [] : modelesProposes(espace, organisation);
  const choisi = depart.cycle || d.modele === null ? null : modeles.find((m) => m.nom === d.modele) ?? (d.modele === undefined ? modeles[0] ?? null : null);
  if (d.modele && !depart.cycle && !choisi) throw new ErreurEdition('ce modèle de cycle n\'est plus proposé : choisissez-en un autre', { code: 'choix-invalide', champ: 'modele' });
  const aUnCycle = Boolean(choisi ?? depart.cycle);
  const dejaLa = (forme) => depart.objet.ecrans.find((e) => e.forme === forme) ?? null;
  const possible = (forme) => (forme === 'masterDetail' ? (aUnCycle ? null : 'Demande un cycle de vie.') : (forme === 'dashboard' && aUnCycle ? null : depart.objet.formes.find((f) => f.id === forme)?.impossible ?? null));
  const proposes = titresProposes(depart.objet);
  const lieu = d.fonctionnalite === undefined ? depart.fonctionnalite : d.fonctionnalite;
  const titres = Object.fromEntries(ECRANS_PROPOSES.map((f) => [f, lieu ? titreLibre(espace, d.module, lieu, proposes[f]) : proposes[f]]));
  const ecrans = ECRANS_PROPOSES.map((forme) => ({
    forme, impossible: possible(forme), dejaLa: dejaLa(forme)?.titre ?? null, titrePropose: titres[forme], titre: d.titres?.[forme] ?? titres[forme],
    coche: !possible(forme) && (d.ecrans ? d.ecrans.includes(forme) : ['form', 'list', 'masterDetail'].includes(forme) && !dejaLa(forme)),
  }));
  const menus = menuDeLApplication(espace, d.module);
  const groupe = menus.repris ? null : menus.duModule ?? menus.groupes[0] ?? menus.nouveau;
  const menu = d.menu === null ? null : { libelle: d.menu?.libelle ?? depart.label.pluriel, icone: d.menu?.icone ?? null, groupe: menus.repris ? null : d.menu?.groupe ?? groupe };
  const places = choisi?.definition.actors ?? SANS_CYCLE;
  const voulus = Object.fromEntries(Object.entries(d.acteurs ?? {}).filter(([id]) => places.some((p) => p.id === id)));
  const acteurs = { ...attributionDeDepart(places, depart.roles), ...voulus };
  return {
    depart, modeles, choisi, ecrans, menus, places,
    demande: {
      module: d.module, entite: d.entite, fonctionnalite: lieu, modele: choisi?.definition ?? null, acteurs,
      ecrans: ecrans.filter((e) => e.coche).map(({ forme, titre }) => ({ forme, titre })), menu, droits: d.droits !== false, personnes: d.personnes !== false, prevenir: d.prevenir !== false,
    },
  };
}

/** Personnes du jeu d'essai que personne n'incarne encore : elles tiennent les nouveaux rôles. */
function personnesLibres(espace) {
  const pris = new Set(Object.values(espace.fichiers.get('trial.json')?.personas ?? {}).map((p) => p.login));
  return (personnesDeLEssai(espace) ?? []).filter((p) => !pris.has(p.login));
}

/** Opérations de la page « Générer… », composées sur l'état relu au moment d'écrire. */
export function composerLaGeneration(espace, demande, organisation) {
  controler(demande);
  const c = completer(espace, demande, organisation);
  if (!c) throw new ErreurEdition('cet objet n\'existe pas, ou n\'existe plus', { code: 'choix-invalide', champ: 'entite' });
  return genererDepuisObjet(espace, c.demande, { personnesLibres: personnesLibres(espace) });
}

/** Ce que chaque rôle pourra faire, en une phrase. */
function phrasesDesDroits(r, c, module, entite) {
  const { pluriel } = c.depart.label;
  const vus = new Set();
  return c.places.flatMap((p, i) => {
    const nom = r.roles[p.id];
    if (!nom || vus.has(nom)) return [];
    vus.add(nom);
    const role = r.apres.fichiers.get(`modules/${module}/roles.json`).roles[nom];
    const droit = role.entities?.[entite];
    const acces = typeof droit === 'string' ? droit : droit?.access ?? 'none';
    const agit = (cycleDe(r.apres, module, r.fonctionnalite)?.transitions ?? []).length > 0;
    const quoi = minuscule(pluriel);
    const texte = acces === 'none' ? `Ne voit pas « ${pluriel} »` : acces === 'write'
      ? (droit.filter ? `Crée, voit et modifie ses propres fiches (${quoi})` : `Crée, voit et modifie toutes les fiches (${quoi})`)
      : `Voit toutes les fiches (${quoi})${agit && i ? ' et fait avancer celles qui l\'attendent' : ''}`;
    return [{ role: role.label ?? nom, nouveau: r.nouveaux.some((x) => x.nom === nom), texte }];
  });
}

const FICTIFS = 4;
/**
 * Quelques fiches inventées, pour l'aperçu seulement, quand l'objet n'en a pas : un tableau vide ne montre rien. Rend
 * null quand elles ne peuvent pas l'être (une relation obligatoire sans rien à citer).
 */
function fichesInventees(apres, module, entite) {
  if (enregistrementsDe(apres, module, entite).length) return null;
  const jour = String(apres.fichiers.get('trial.json')?.clock ?? '').slice(0, 10) || new Date().toISOString().slice(0, 10);
  const plus = (n) => new Date(Date.parse(`${jour}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const def = apres.fichiers.get(`modules/${module}/domain.json`).entities[entite];
  const connexion = apres.fichiers.get('app.json')?.auth?.user;
  const logins = Object.values(apres.fichiers.get('trial.json')?.personas ?? {}).map((p) => p.login).filter(Boolean);
  // Les personnes de l'essai d'abord : chacune retrouve les siennes.
  const deLaPersonne = (c, ref) => {
    if (typeof connexion?.entity !== 'string') return c.options;
    const cible = resoudre(String(ref), module);
    if (`${cible.module}:${cible.nom}` !== connexion.entity) return c.options;
    const siens = enregistrementsDe(apres, cible.module, cible.nom).filter((x) => logins.includes(x.valeurs[connexion.login]));
    const cle = lecteurAvecCatalogue(apres)(`modules/${cible.module}/domain.json`)?.entities?.[cible.nom]?.key;
    const premiers = c.options.filter((o) => siens.some((x) => x.valeurs[cle] === o.valeur || (o.valeur?.ref && x.valeurs._ref === o.valeur.ref)));
    return premiers.length ? premiers : c.options;
  };
  const fiches = [];
  for (let i = 0; i < FICTIFS; i += 1) {
    const valeurs = {};
    for (const c of champsDe(apres, lecteurAvecCatalogue(apres), module, entite)) {
      const a = def.attributes?.[c.nom] ?? {};
      const v = (() => {
        switch (c.type) {
          case 'text': return c.long ? (c.requis ? 'Texte d\'exemple.' : undefined) : `${c.label} ${i + 1}`.slice(0, a.maxLength ?? 200);
          case 'integer': return Math.max(a.min ?? 1, 1) + i;
          case 'decimal': case 'amount': return Math.max(a.min ?? 0, 0) + 1500 * (i + 1);
          case 'boolean': return i % 2 === 0;
          case 'date': return plus(3 * i + 2);
          case 'datetime': return `${plus(3 * i + 2)}T09:00`;
          case 'time': return `${String(9 + i).padStart(2, '0')}:00`;
          case 'enum': return c.options?.length ? c.options[i % c.options.length].valeur : undefined;
          case 'email': return `exemple${i + 1}@exemple.org`;
          case 'phone': return `+221 33 800 00 0${i}`;
          case 'url': return 'https://exemple.org';
          case 'relation': { const l = deLaPersonne(c, def.relations?.[c.nom]?.target ?? a.reference); return l?.length ? l[i % l.length].valeur : undefined; }
          default: return undefined;
        }
      })();
      if (v !== undefined) valeurs[c.nom] = v; else if (c.requis) return null;
    }
    fiches.push({ op: 'ajouterEnregistrement', entite: `${module}:${entite}`, valeurs });
  }
  return fiches;
}

/** L'espace d'après, avec quelques fiches inventées si le jeu d'essai n'en a pas et qu'elles tiennent. */
async function pourLApercu(apres, module, entite, catalogue) {
  try {
    const fiches = fichesInventees(apres, module, entite);
    if (!fiches) return { espace: apres, inventees: false };
    const espace = { ...appliquerOperations(apres, fiches).espace, dossier: apres.dossier };
    if ((await verificationPartagee(espace, catalogue)).valide) return { espace, inventees: true };
  } catch (e) { if (!(e instanceof ErreurEdition)) throw e; }
  return { espace: apres, inventees: false };
}

/**
 * Ce que donneraient les choix de la page. `demande` : { module, entite, modele? (nom, ou null pour aucun), acteurs?,
 * fonctionnalite? (null : nouvelle), ecrans? (formes cochées), titres?, menu? (null : aucune entrée), droits?,
 * personnes?, montre? (« cycle », ou une forme), persona? } ; ce qui manque est proposé. Un choix qui ne tient pas est un
 * `refus` { message, champ } : la page garde ce qui est saisi.
 */
export async function preparerLaGeneration(espace, demande, organisation, { catalogue } = {}) {
  controler(demande);
  const { module, entite } = demande;
  let c;
  let refusDuModele = null;
  try { c = completer(espace, demande, organisation); } catch (e) {
    if (!(e instanceof ErreurEdition)) throw e;
    refusDuModele = { message: e.message, champ: e.champ };
    c = completer(espace, { ...demande, modele: undefined }, organisation);
  }
  if (!c) throw new DemandeInvalide('cet objet n\'existe pas dans le modèle actuel', 404);
  const { depart, choisi } = c;
  const base = {
    module, entite, label: depart.label, impossible: depart.impossible, sansCycle: depart.sansCycle,
    cycleExistant: depart.cycle, modeles: c.modeles, modele: choisi?.nom ?? null, cycle: choisi?.definition ?? null,
    places: c.places.map((p) => ({ ...p, choix: c.demande.acteurs[p.id] })), roles: depart.roles,
    fonctionnalites: depart.fonctionnalites.map(({ nom, label, cycle }) => ({ nom, label, cycle: Boolean(cycle) })), fonctionnalite: c.demande.fonctionnalite,
    ecrans: c.ecrans, menu: c.demande.menu, menus: c.menus, droits: c.demande.droits, personnes: c.demande.personnes, prevenir: c.demande.prevenir,
  };
  if (depart.impossible) return { ...base, refus: { message: depart.impossible, champ: 'entite' }, remarques: [], phrases: [], ajoutes: [], crees: [], entrees: [], apercu: null };
  let r;
  try {
    if (refusDuModele) return { ...base, refus: refusDuModele, remarques: [], phrases: [], ajoutes: [], crees: [], entrees: [], apercu: null };
    r = genererDepuisObjet(espace, c.demande, { personnesLibres: personnesLibres(espace) });
  } catch (e) {
    if (!(e instanceof ErreurEdition)) throw e;
    return { ...base, refus: { message: e.message, champ: e.champ ?? null }, remarques: [], phrases: [], ajoutes: [], crees: [], entrees: [], apercu: null };
  }
  const [avantV, apresV] = await Promise.all([verificationPartagee(espace, catalogue), verificationPartagee(r.apres, catalogue)]);
  const deja = new Set(avantV.anomalies.map(cleDAnomalie));
  const neuves = apresV.anomalies.filter((a) => !deja.has(cleDAnomalie(a)));
  // Dit une fois, avec le nom des rôles, au lieu d'un avertissement par rôle.
  const sansPersonne = r.nouveaux.filter((x) => neuves.some((a) => a.code === 'role-sans-persona' && a.message.includes(`« ${x.applicatif} »`)));
  const remarques = [
    ...r.remarques, ...neuves.filter((a) => a.code !== 'role-sans-persona').map((a) => a.message),
    ...(sansPersonne.length ? [`Personne, au jeu d'essai, ne tient encore ${sansPersonne.map((x) => `« ${x.label} »`).join(' ni ')} : pour l'essayer, donnez ce rôle à quelqu'un sur la page « Jeu d'essai »`] : []),
  ];
  const montre = r.ecrans.find((e) => e.forme === demande.montre)?.forme ?? (choisi ? 'cycle' : r.ecrans[0]?.forme ?? null);
  const vu = r.ecrans.find((e) => e.forme === montre);
  let rendu = { apercu: null, statique: null };
  let inventees = false;
  if (vu) {
    const p = await pourLApercu(r.apres, module, entite, catalogue);
    inventees = p.inventees;
    rendu = await rendre(p.espace, { module, fonctionnalite: vu.fonctionnalite, ecran: vu.id }, { catalogue, persona: demande.persona ?? null });
  }
  return { ...base, refus: null, remarques, phrases: c.demande.droits ? phrasesDesDroits(r, c, module, entite) : [], ajoutes: r.ajoutes, crees: r.ecrans, entrees: r.entrees, nouvellesPersonnes: r.personnes.map((p) => p.label), messages: r.messages, montre, inventees, ...rendu };
}

/** Ce qui vient d'être généré, pour la page qui le dit : chaque élément avec de quoi l'ouvrir. */
export const resultatDeLaGeneration = (r, module) => ({
  cycle: r.cycle ? { sorte: 'cycle', module, fonctionnalite: r.fonctionnalite, nom: 'workflow' } : null,
  ecrans: r.ecrans.map((e) => ({ titre: e.titre, forme: e.forme, element: { sorte: 'ecran', module, fonctionnalite: e.fonctionnalite, nom: e.id } })),
  messages: r.messages, entrees: r.entrees, roles: r.nouveaux.map((x) => x.label), personnes: r.personnes.map((p) => p.label), droits: Object.keys(r.roles).length > 0,
});
