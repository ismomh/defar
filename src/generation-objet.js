// Générer depuis un objet (docs/conception-generer-depuis-un-objet.md, G1, G2 et G4) : les choix d'une page (un modèle de
// cycle, des écrans, une entrée de menu, des droits) deviennent des opérations typées ordinaires. Fonctions pures sur un
// espace en mémoire. Rien n'est écrasé : un cycle, un écran, un rôle ou un droit déjà là reste tel quel.
import { contrainteProposee } from './capacites.js';
import { appliquerOperations, ErreurEdition } from './edition.js';
import { choixDeDepart, composerEcran, nomDeRegle, objetPourUnEcran } from './gabarits-ecran.js';
import { cycleDe } from './modeles-cycle.js';
import { lecteurAvecCatalogue } from './phrases-cloisonnement.js';
import { libre, nomDeChamp, nomDObjet, nomEnTirets } from './noms.js';
import { lireCatalogueDisponible } from './projet.js';
import { resoudre } from './references.js';

/** Écrans proposés, dans l'ordre où ils se créent : la fiche d'abord, que la liste et le calendrier ouvrent. */
export const ECRANS_PROPOSES = Object.freeze(['form', 'list', 'masterDetail', 'dashboard', 'calendar']);
/** Place d'un objet sans modèle de cycle : une seule, celle de qui s'en sert. */
export const SANS_CYCLE = Object.freeze([{ id: 'utilisateur', label: 'Utilisateur' }]);
const TYPE = 'workflow';

const refus = (message, champ) => { throw new ErreurEdition(message, { code: 'choix-invalide', ...(champ ? { champ } : {}) }); };
const minuscule = (t) => (/^\p{Lu}\p{Lu}/u.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));
const plat = (t) => nomEnTirets(t ?? '');
const accesDe = (d) => (typeof d === 'string' ? d : d?.access ?? 'none');

/** Fonctionnalités d'un module : [{ nom, label, cycle (son objet, ou null), objets (ceux de ses écrans) }]. */
function fonctionnalitesDe(espace, module) {
  return (espace.fichiers.get(`modules/${module}/module.json`)?.features ?? []).map((nom) => {
    const prefixe = `modules/${module}/features/${nom}/`;
    return {
      nom, label: espace.fichiers.get(`${prefixe}feature.json`)?.label ?? nom, cycle: cycleDe(espace, module, nom)?.entity ?? null,
      objets: [...espace.fichiers].filter(([f]) => f.startsWith(`${prefixe}screens/`)).map(([, d]) => d?.entity).filter(Boolean),
    };
  });
}

/** Module du catalogue ou du projet qui apporte le type « cycle de vie » : [nom, version, déclaré par le module ?], ou null. */
function fournisseurDuCycle(espace, module) {
  const desc = espace.fichiers.get(`modules/${module}/module.json`);
  const declare = (desc?.dependsOn ?? []).find((d) => (d.uses ?? []).includes(`elementTypes.${TYPE}`));
  if (declare) return { nom: declare.module, declare: true };
  const trouve = Object.entries(lireCatalogueDisponible(espace.catalogue)).find(([, d]) => (d.elementTypes ?? []).includes(TYPE));
  return trouve ? { nom: trouve[0], version: contrainteProposee(trouve[1].version), declare: false } : null;
}

/** Relation de l'objet déjà remplie par la personne connectée, ou null. */
const relationDeLaPersonne = (def, module, personne) => Object.entries(def.relations ?? {})
  .find(([, r]) => r.kind === 'manyToOne' && r.default?.expr?.currentUser && qualifie(r.target, module) === personne)?.[0] ?? null;
const qualifie = (ref, module) => { const r = resoudre(String(ref), module); return `${r.module}:${r.nom}`; };

/**
 * Ce qu'on peut générer pour un objet, et ce qui existe déjà. Rend null si l'objet n'est pas dans le module.
 * { label, impossible, cycle: { fonctionnalite, label } | null, sansCycle (raison), roles, fonctionnalites, fonctionnalite, ecrans }
 */
export function departDeLaGeneration(espace, module, entite) {
  const o = objetPourUnEcran(espace, module, entite);
  if (!o) return null;
  const fonctionnalites = fonctionnalitesDe(espace, module);
  const porteur = fonctionnalites.find((f) => f.cycle && resoudre(f.cycle, module).nom === entite) ?? null;
  const dejaLa = porteur ?? fonctionnalites.find((f) => !f.cycle && f.objets.includes(entite)) ?? null;
  return {
    objet: o, label: o.label,
    impossible: o.parents.length ? `« ${o.label.singulier} » se saisit dans « ${o.parents[0].label} » : ses écrans et ses droits sont ceux de cet objet.` : null,
    cycle: porteur ? { fonctionnalite: porteur.nom, label: cycleDe(espace, module, porteur.nom).label ?? 'Cycle de vie' } : null,
    sansCycle: fournisseurDuCycle(espace, module) ? null : 'Le catalogue de ce projet n\'apporte pas les cycles de vie.',
    roles: Object.entries(espace.fichiers.get(`modules/${module}/roles.json`)?.roles ?? {}).map(([nom, r]) => ({ nom, label: r?.label ?? nom })),
    fonctionnalites, fonctionnalite: dejaLa?.nom ?? null,
  };
}

/** Rôle proposé pour chaque place : celui du module qui porte le même nom, sinon un nouveau. */
export const attributionDeDepart = (acteurs, roles) => Object.fromEntries(acteurs.map((a) => {
  const meme = roles.find((r) => plat(r.label) === plat(a.label) || r.nom === a.id);
  return [a.id, meme ? { role: meme.nom } : { nouveau: a.label }];
}));

/** États où quelqu'un d'autre que la première place a un bouton : ce qui est « à traiter ». Ceux d'un circuit, à part. */
function etatsATraiter(w, premier) {
  const departs = (garder) => [...new Set((w.transitions ?? []).filter((t) => !t.system && garder(t)).flatMap((t) => [t.from].flat()))];
  const circuits = departs((t) => t.approval);
  return { tous: departs((t) => t.approval || (t.roles ?? []).some((r) => r !== premier)), circuits };
}

/**
 * Ce qui attend la personne connectée : dans un circuit, ce dont sa décision est attendue (une demande qu'elle a déjà
 * signée quitte la liste) ; ailleurs, l'état où son rôle a un bouton. `decision` : la règle du module des cycles, ou null.
 */
function attente(champ, { tous, circuits }, decision) {
  const autres = decision ? tous.filter((e) => !circuits.includes(e)) : tous;
  const parEtat = { in: [{ var: champ }, autres] };
  if (!decision || !circuits.length) return { expr: parEtat };
  return autres.length ? { expr: { or: [{ rule: decision }, parEtat] } } : { rule: decision };
}

/**
 * Compose tout ce que la page demande. `demande` : { module, entite, fonctionnalite (nom, ou null pour une nouvelle),
 * modele (définition, ou null), acteurs: { id: { role } | { nouveau: libellé } }, ecrans: [{ forme, titre? }],
 * menu: { libelle, icone?, groupe? } | null, droits, personnes, prevenir }. Rend { operations, apres, fonctionnalite, cycle, roles,
 * ajoutes, ecrans, entrees, personnes, remarques } ; un choix qui ne tient pas est une ErreurEdition avec son champ.
 */
export function genererDepuisObjet(espace, demande, { personnesLibres = [] } = {}) {
  const { module, entite, modele = null, ecrans = [], menu = null, droits = true } = demande;
  const depart = departDeLaGeneration(espace, module, entite) ?? refus('cet objet n\'existe pas dans ce module', 'entite');
  if (depart.impossible) refus(depart.impossible, 'entite');
  if (modele && depart.cycle) refus(`« ${depart.label.singulier} » a déjà un cycle de vie : il est gardé`, 'modele');
  if (!modele && !ecrans.length) refus('cochez au moins un cycle de vie ou un écran', 'ecrans');
  const operations = [];
  let courant = espace;
  const faire = (...ops) => {
    if (!ops.length) return;
    courant = { ...appliquerOperations(courant, ops).espace, dossier: espace.dossier };
    operations.push(...ops);
  };
  const remarques = [];
  const lire = (f) => courant.fichiers.get(`modules/${module}/${f}`);
  const objet = () => lire('domain.json').entities[entite];
  const { singulier, pluriel } = depart.label;

  // ---- Fonctionnalité : celle qui porte déjà l'objet, une autre choisie, ou une nouvelle.
  const noms = depart.fonctionnalites.map((f) => f.nom);
  let fonctionnalite = demande.fonctionnalite === undefined ? depart.fonctionnalite : demande.fonctionnalite;
  if (fonctionnalite) {
    const f = depart.fonctionnalites.find((x) => x.nom === fonctionnalite) ?? refus('cette fonctionnalité n\'existe pas', 'fonctionnalite');
    if (modele && f.cycle) refus(`« ${f.label} » porte déjà un cycle de vie : choisissez une autre fonctionnalité, ou une nouvelle`, 'fonctionnalite');
  } else {
    fonctionnalite = nomEnTirets(pluriel, noms);
    faire({ op: 'ajouterFonctionnalite', module, fonctionnalite, label: pluriel });
  }

  // ---- Rôles : ceux du module, ou des nouveaux, réunis chacun dans un rôle de l'application pour être donnés à quelqu'un.
  const places = modele?.actors ?? SANS_CYCLE;
  const attribution = { ...attributionDeDepart(places, depart.roles), ...demande.acteurs };
  const roles = {};
  const nouveaux = [];
  if (modele || droits) {
    for (const p of places) {
      const a = attribution[p.id];
      if (a?.role) {
        if (!depart.roles.some((r) => r.nom === a.role)) refus(`le rôle choisi pour « ${p.label} » n'existe pas dans ce module`, 'acteurs');
        roles[p.id] = a.role;
        continue;
      }
      const label = String(a?.nouveau ?? p.label).trim() || p.label;
      const meme = nouveaux.find((r) => plat(r.label) === plat(label));
      if (meme) { roles[p.id] = meme.nom; continue; }
      const nom = nomEnTirets(label, Object.keys(lire('roles.json')?.roles ?? {}));
      const application = courant.fichiers.get('app.json')?.roles ?? {};
      const moduleLabel = lire('module.json').label ?? module;
      const labelApplicatif = Object.values(application).some((r) => plat(r.label) === plat(label)) ? `${label} (${moduleLabel})` : label;
      const applicatif = nomEnTirets(labelApplicatif, Object.keys(application));
      faire({ op: 'ajouterRole', module, role: nom, label, fonctionnalites: [] }, { op: 'exporter', module, genre: 'role', element: nom },
        { op: 'ajouterRoleApplication', role: applicatif, label: labelApplicatif, inclut: [`${module}:${nom}`] });
      nouveaux.push({ nom, label, applicatif, labelApplicatif });
      roles[p.id] = nom;
    }
  }
  const premier = roles[places[0].id];
  const autres = [...new Set(places.slice(1).map((p) => roles[p.id]))].filter((r) => r && r !== premier);

  // ---- Cycle de vie, copié du modèle.
  const ajoutes = [];
  const champs = new Map();
  let relation = null;
  const messages = [];
  if (modele) {
    const f = fournisseurDuCycle(courant, module) ?? refus(depart.sansCycle, 'modele');
    if (!f.declare) {
      const actif = (courant.fichiers.get('app.json').modules?.catalog ?? []).some((c) => c.name === f.nom);
      faire(actif ? { op: 'ajouterDependance', module, dependance: f.nom, version: f.version, utilise: [`elementTypes.${TYPE}`] } : { op: 'activerCapacite', capacite: f.nom, module, version: f.version });
    }
    // La première place donne à l'objet la personne qui l'a créé, pour « voir les siennes ».
    const personne = courant.fichiers.get('app.json').auth?.user?.entity;
    if (typeof personne === 'string') {
      const cible = resoudre(personne, module);
      relation = relationDeLaPersonne(objet(), module, `${cible.module}:${cible.nom}`);
      if (!relation) {
        if (cible.module !== module) {
          const local = (courant.fichiers.get('app.json').modules?.local ?? []).includes(cible.module);
          const autre = courant.fichiers.get(`modules/${cible.module}/module.json`);
          if (local && !autre?.exports?.entities?.[cible.nom]) faire({ op: 'exporter', module: cible.module, genre: 'entite', element: cible.nom });
          const dep = (lire('module.json').dependsOn ?? []).find((d) => d.module === cible.module);
          if (!dep || (dep.uses && !dep.uses.includes(`entities.${cible.nom}`))) {
            const version = (courant.fichiers.get('app.json').modules?.catalog ?? []).find((c) => c.name === cible.module)?.version;
            faire({ op: 'ajouterDependance', module, dependance: cible.module, ...(dep || local ? {} : { version }), utilise: [`entities.${cible.nom}`] });
          }
        }
        relation = nomDeChamp(places[0].label, membresDe(objet()));
        // Des fiches d'essai déjà là n'ont pas de personne : l'exiger les rendrait fausses.
        const requis = !fichesDEssai(courant, module, entite);
        faire({ op: 'ajouterRelation', module, entite, relation, definition: { kind: 'manyToOne', target: cible.module === module ? cible.nom : personne, label: places[0].label, ...(requis ? { required: true } : {}), readOnly: true, default: { expr: { currentUser: [] } } } });
        ajoutes.push(places[0].label);
      }
    } else remarques.push(`Le projet ne dit pas encore qui se connecte : « ${places[0].label} » verra toutes les fiches, pas seulement les siennes. Cela se règle sur la page « Application », puis dans les droits.`);

    const enumeration = nomDObjet(`État ${singulier}`, Object.keys(lire('domain.json').enums ?? {}));
    const etat = nomDeChamp('État', membresDe(objet()));
    const depart0 = modele.states[0].code;
    faire({ op: 'ajouterEnumeration', module, enumeration, label: `État : ${singulier}`, valeurs: modele.states.map(({ code, label }) => ({ code, label })) },
      { op: 'ajouterAttribut', module, entite, attribut: etat, definition: { type: 'enum', enum: enumeration, label: 'État', default: depart0, readOnly: true } });
    ajoutes.push('État');
    for (const c of modele.fields ?? []) {
      // Un renseignement du même nom et du même type est repris ; il n'est jamais changé.
      const existant = Object.entries(objet().attributes ?? {}).find(([nom, a]) => a.type === c.type && !a.computed && !a.sequence && !a.readOnly && (nom === c.name || plat(a.label) === plat(c.label)));
      if (existant) { champs.set(c.name, existant[0]); continue; }
      const nom = libre(c.name, membresDe(objet()));
      const { name: _n, ...definition } = c;
      faire({ op: 'ajouterAttribut', module, entite, attribut: nom, definition });
      champs.set(c.name, nom);
      ajoutes.push(c.label);
    }
    const lieu = { module, fonctionnalite };
    const modifiables = modele.states.filter((e) => e.editable).map((e) => e.code);
    const final = modele.states.filter((e) => e.final).map((e) => e.code);
    faire({ op: 'ajouterWorkflow', ...lieu, entite, attributEtat: etat, initial: depart0, label: `Cycle de vie : ${singulier}`, ...(final.length ? { final } : {}), ...(modifiables.length === 1 && modifiables[0] === depart0 ? {} : { modifiables }) });
    // La personne de la demande apprend ce que les autres en décident (docs/conception-delais-et-destinataires.md, D7).
    const dAutrui = (t) => t.approval || (modele.approvals ?? []).some((c) => c.onReject === t.id) || (t.actors && !t.actors.some((a) => roles[a] === premier));
    const annoncer = (t) => {
      if (demande.prevenir === false || !relation || !autres.length || !dAutrui(t)) return {};
      const etatAtteint = modele.states.find((e) => e.code === t.to)?.label ?? t.label;
      const nom = nomEnTirets(`${singulier} ${etatAtteint}`, [...Object.keys(lire('notifications.json')?.notifications ?? {}), ...messages.map((m) => m.notification)]);
      const nommant = objet().display ?? objet().key;
      const dits = (t.requires ?? []).map((c) => champs.get(c)).map((c) => `${objet().attributes[c]?.label ?? c} : {{${c}}}`);
      messages.push({ op: 'ajouterNotification', module, notification: nom, definition: { label: `${singulier} : ${etatAtteint}`, entity: entite, subject: `${singulier}${nommant ? ` « {{${nommant}}} »` : ''} : ${minuscule(etatAtteint)}`, ...(dits.length ? { body: dits.join('\n') } : {}) } });
      return { onComplete: [{ notify: { to: { var: relation }, template: nom } }] };
    };
    for (const t of modele.transitions) {
      faire({ op: 'ajouterTransition', ...lieu, transition: {
        id: t.id, label: t.label, from: t.from.length === 1 ? t.from[0] : [...t.from], to: t.to,
        ...(t.actors ? { roles: [...new Set(t.actors.map((a) => roles[a]))] } : {}), ...(t.requires ? { requires: t.requires.map((c) => champs.get(c)) } : {}),
        ...(t.approval ? { approval: t.approval } : {}), ...(t.bulk ? { bulk: true } : {}), ...annoncer(t),
      } });
    }
    for (const { id, steps, ...c } of modele.approvals ?? []) {
      steps.forEach((s, i) => faire({ op: 'ajouterEtapeApprobation', ...lieu, circuit: id, ...(i ? {} : { nouveauCircuit: c }), etape: { label: s.label, approver: { role: roles[s.actor] } } }));
    }
  }
  const cycle = modele ? fonctionnalite : depart.cycle?.fonctionnalite ?? null;
  const w = cycle ? cycleDe(courant, module, cycle) : null;

  // ---- Droits : la première place crée et voit les siennes, les autres voient tout. Un droit déjà donné est gardé.
  const role = (nom) => lire('roles.json').roles[nom];
  const donner = (nom, droit) => {
    if (role(nom).entities?.[entite] !== undefined) {
      if (accesDe(role(nom).entities[entite]) !== 'none') remarques.push(`« ${role(nom).label ?? nom} » a déjà des droits sur « ${pluriel} » : ils sont gardés.`);
      else remarques.push(`Les droits de « ${role(nom).label ?? nom} » lui cachent « ${pluriel} » : ils sont gardés, à revoir sur la page Droits.`);
      return;
    }
    faire({ op: 'modifierDroits', module, role: nom, entite, ...droit });
  };
  // Une fiche montre les objets qu'elle cite (le pays d'une mission, l'agent qui la demande) : sans leur lecture, ces
  // choix resteraient vides. Ceux du module s'ouvrent au rôle ; ceux du catalogue, par un rôle que leur module exporte.
  const donnerLesLies = (nom) => {
    const catalogue = lecteurAvecCatalogue(courant);
    for (const cible of objetsLies(objet(), module)) {
      if (cible.module === module) {
        if (cible.nom !== entite && role(nom).entities?.[cible.nom] === undefined) faire({ op: 'modifierDroits', module, role: nom, entite: cible.nom, acces: 'read' });
        continue;
      }
      if (courant.fichiers.has(`modules/${cible.module}/module.json`)) continue;
      const nouveau = nouveaux.find((r) => r.nom === nom);
      if (!nouveau) continue;
      const exportes = catalogue(`modules/${cible.module}/module.json`)?.exports?.roles ?? [];
      const tous = catalogue(`modules/${cible.module}/roles.json`)?.roles ?? {};
      const lit = (r) => accesDe(tous[r]?.entities?.[cible.nom]) !== 'none' && !tous[r]?.for;
      const inclus = courant.fichiers.get('app.json').roles[nouveau.applicatif].includes ?? [];
      if (exportes.some((r) => lit(r) && inclus.includes(`${cible.module}:${r}`))) continue;
      // Le moins de droits : un rôle qui lit sans écrire, sinon aucun n'est donné d'office.
      const lecteur = exportes.find((r) => lit(r) && Object.values(tous[r].entities).every((d) => accesDe(d) !== 'write'));
      if (lecteur) faire({ op: 'modifierRoleApplication', role: nouveau.applicatif, inclure: [`${cible.module}:${lecteur}`] });
      else remarques.push(`« ${nouveau.label} » ne verra pas « ${catalogue(`modules/${cible.module}/domain.json`)?.entities?.[cible.nom]?.label?.singular ?? cible.nom} » : aucun rôle de « ${catalogue(`modules/${cible.module}/module.json`)?.label ?? cible.module} » ne le montre sans permettre de le modifier.`);
    }
  };
  const ouvrir = (nom, f) => { if (!(role(nom).features ?? []).includes(f)) faire({ op: 'accorderFonctionnalite', module, role: nom, fonctionnalite: f }); };
  if (droits) {
    // Ce qu'un autre doit remplir (le motif d'un refus) se lit, mais ne se tape pas, par la première place.
    const duPremier = new Set((modele?.transitions ?? []).filter((t) => !t.approval && (t.actors ?? [places[0].id]).some((a) => roles[a] === premier)).flatMap((t) => t.requires ?? []));
    const reserves = autres.length ? [...champs].filter(([c]) => !duPremier.has(c) && ajoutes.length).map(([, nom]) => nom) : [];
    const siennes = relation && !places.slice(1).some((p) => roles[p.id] === premier);
    donner(premier, {
      acces: 'write', ...(reserves.length ? { attributs: Object.fromEntries(reserves.map((n) => [n, 'read'])) } : {}),
      ...(siennes ? { filtre: { rule: 'currentUser', field: relation, description: `${role(premier).label ?? premier} : ne voit que ses fiches` } } : {}),
    });
    for (const nom of autres) donner(nom, { acces: 'read' });
    for (const nom of [premier, ...autres]) { ouvrir(nom, fonctionnalite); donnerLesLies(nom); }
  }

  // ---- Écrans. « À traiter » vit dans sa propre fonctionnalité quand elle ne concerne pas la première place.
  const crees = [];
  const entrees = [];
  const voulus = ECRANS_PROPOSES.map((forme) => ecrans.find((e) => e.forme === forme)).filter(Boolean);
  const suivis = [...champs.values()];
  let fiche = null;
  for (const { forme, titre: voulu } of voulus) {
    let o = objetPourUnEcran(courant, module, entite);
    let lieu = fonctionnalite;
    const choix = choixDeDepart(o, forme);
    let titre = String(voulu ?? '').trim() || titresProposes(o)[forme];
    if (forme === 'form') {
      const [infos, suivi] = choix.sections;
      infos.champs = infos.champs.filter((c) => !suivis.includes(c));
      choix.sections = [...(infos.champs.length ? [infos] : []), ...(suivi || suivis.length ? [{ titre: 'Suivi', champs: [...(suivi?.champs ?? []), ...suivis] }] : [])];
    }
    if (forme === 'list' || forme === 'calendar') {
      const ouvre = fiche ?? o.ecrans.find((e) => e.forme === 'form')?.id;
      choix.ouvre = ouvre ? { ecran: ouvre } : null;
    }
    if (forme === 'masterDetail') {
      if (!w) refus('« À traiter » demande un cycle de vie', 'ecrans');
      if (droits && autres.length && modele) {
        lieu = nomEnTirets(`${pluriel} à traiter`, lire('module.json').features);
        faire({ op: 'ajouterFonctionnalite', module, fonctionnalite: lieu, label: `${pluriel} à traiter` });
        for (const nom of autres) ouvrir(nom, lieu);
      }
      const regles = [...courant.fichiers].filter(([f]) => f.startsWith(`modules/${module}/features/`) && f.endsWith('/rules.json')).flatMap(([, d]) => Object.keys(d.rules ?? {}));
      const etats = etatsATraiter(w, modele ? premier : createurDe(courant, module, entite));
      if (etats.tous.length) {
        const f = fournisseurDuCycle(courant, module);
        const exportee = lecteurAvecCatalogue(courant)(`modules/${f?.nom}/module.json`)?.exports?.rules?.some((r) => (r?.name ?? r) === 'awaitingDecision');
        const decision = exportee && etats.circuits.length ? `${f.nom}:awaitingDecision` : null;
        const utilises = (lire('module.json').dependsOn ?? []).find((d) => d.module === f?.nom)?.uses ?? [];
        if (decision && !utilises.includes('rules.awaitingDecision')) faire({ op: 'ajouterDependance', module, dependance: f.nom, utilise: ['rules.awaitingDecision'] });
        const regle = nomDeRegle(`${pluriel} à traiter`, new Set(regles));
        faire({ op: 'ajouterRegle', module, fonctionnalite: lieu, regle, definition: { label: `${pluriel} à traiter`, usage: 'filter', entity: entite, ...attente(w.stateField, etats, decision) } });
        choix.filtre = regle;
        o = objetPourUnEcran(courant, module, entite);
        choix.transitions = o.transitions.filter((t) => { const x = w.transitions.find((y) => y.id === t.id); return [x.from].flat().some((e) => etats.tous.includes(e)); }).map((t) => t.id);
      }
    }
    const auMenu = menu && forme !== 'form';
    const principal = auMenu && !entrees.length;
    const libelle = principal ? String(menu.libelle ?? '').trim() || titre : titre;
    let r;
    try {
      r = composerEcran(courant, {
        module, fonctionnalite: lieu, entite, forme, titre, nom: null, choix, roles: [],
        menu: auMenu ? { libelle, ...(principal && menu.icone ? { icone: menu.icone } : {}), groupe: menu.groupe ?? null } : null,
      });
    } catch (e) {
      // Dire lequel des écrans est en cause.
      if (e instanceof ErreurEdition && ['titre', 'forme'].includes(e.champ)) e.champ = `${e.champ}:${forme}`;
      throw e;
    }
    faire(...r.operations);
    if (forme === 'form') fiche = r.ecran;
    crees.push({ forme, id: r.ecran, titre, fonctionnalite: lieu });
    if (auMenu) entrees.push(libelle);
    for (const x of r.remarques) if (!['sans-acces', 'role-sans-droit'].includes(x.code) && !remarques.includes(x.message)) remarques.push(x.message);
  }
  if (crees.length && !droits) remarques.push('Aucun droit n\'est donné : ces écrans ne se verront qu\'une fois les droits réglés.');
  if (menu && crees.length && !entrees.length) remarques.push('Une fiche s\'ouvre depuis une liste : elle n\'a pas d\'entrée de menu.');

  // ---- Une personne d'essai par nouveau rôle, pour voir et essayer tout de suite.
  // Chaque message ouvre la fiche de la demande, maintenant qu'elle existe.
  const ouverte = fiche ?? objetPourUnEcran(courant, module, entite).ecrans.find((e) => e.forme === 'form')?.id;
  for (const m of messages) faire({ ...m, definition: { ...m.definition, ...(ouverte ? { screen: ouverte } : {}) } });
  const personnes = [];
  if (demande.personnes !== false && droits) {
    const libres = [...personnesLibres];
    const connexion = courant.fichiers.get('app.json').auth?.user?.entity;
    for (const r of nouveaux) {
      const p = libres.shift();
      if (connexion && !p) break;
      const label = p ? `${p.label}, ${minuscule(r.labelApplicatif)}` : r.labelApplicatif;
      const persona = nomEnTirets(p?.label ?? r.applicatif, Object.keys(courant.fichiers.get('trial.json')?.personas ?? {}));
      faire({ op: 'ajouterPersona', persona, label, ...(p ? { login: p.login } : {}), roles: [r.applicatif] });
      personnes.push({ persona, label });
    }
  }
  return { operations, apres: courant, fonctionnalite, cycle: modele ? { module, fonctionnalite } : null, roles, nouveaux, ajoutes, ecrans: crees, entrees, personnes, messages: messages.map((m) => m.definition.label), remarques };
}

/** Titres proposés pour chaque écran. */
export const titresProposes = (o) => ({
  form: o.label.singulier, list: o.label.pluriel, masterDetail: `${o.label.pluriel} à traiter`,
  dashboard: `Suivi : ${minuscule(o.label.pluriel)}`, calendar: `Calendrier : ${minuscule(o.label.pluriel)}`,
});

/** Objets qu'une fiche montre par un lien : ceux de ses relations vers un seul et de ses attributs « référence ». */
function objetsLies(def, module) {
  const refs = [...Object.values(def.relations ?? {}).filter((r) => !r.composition && typeof r.target === 'string').map((r) => r.target), ...Object.values(def.attributes ?? {}).filter((a) => typeof a.reference === 'string').map((a) => a.reference)];
  return [...new Map(refs.map((x) => resoudre(x, module)).map((r) => [`${r.module}:${r.nom}`, r])).values()];
}
const membresDe = (def) => [...Object.keys(def.attributes ?? {}), ...Object.keys(def.relations ?? {})];
/** Rôle qui ne voit que les siennes : celui qui crée, dans un cycle déjà là. */
const createurDe = (espace, module, entite) => Object.entries(espace.fichiers.get(`modules/${module}/roles.json`)?.roles ?? {}).find(([, r]) => r?.entities?.[entite]?.filter?.rule === 'currentUser')?.[0] ?? null;
/** L'objet a-t-il déjà des fiches livrées avec le projet ou au jeu d'essai ? */
const fichesDEssai = (espace, module, entite) => [...espace.fichiers].some(([f, d]) => (f.startsWith(`modules/${module}/data/`) && d?.entity === entite)
  || (f === 'trial.json' && (d?.data ?? []).some((x) => x.entity === `${module}:${entite}`)));
