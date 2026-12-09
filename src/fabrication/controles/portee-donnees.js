// Famille « portee », cloisonnement des données (docs/conception-cloisonnement.md, décisions 2, 6, 9 et 12,
// section 10, étape 6 ; docs/fabrication.md, « Contrôles dérivés du modèle ») : les entités cloisonnées
// (behaviors.dataScope) et la portée des rôles (scope).
//
// Les attendus se calculent sur les données du jeu d'essai : structure de chaque ligne le long du chemin de
// cloisonnement, rattachement de chaque persona, portée de chaque rôle par la fonction des vecteurs
// (rattachements.js, src/portee.js) ; jamais en interrogeant un moteur. Les réponses de l'application ne servent
// qu'à trouver l'identifiant d'une ligne du jeu d'essai (par sa clé métier ou son affichage). Un rôle dont le
// filtre (filter) restreint l'entité n'a pas d'attendu exact : ses lignes sont bornées (au moins celles des rôles
// sans filtre, au plus celles de la portée de tous ses rôles).
//
// Canaux contrôlés, chacun avec son mutant (tests/fabrication-portee.test.js) :
//   1. liste, et chaque forme de portée sur elle (structure exclut la fille ; descendants voit la fille, pas la
//      sœur ; { level } voit la cousine, pas l'autre site) ;
//   2. recherche q, tri, filtre ;
//   3. fiche (404 hors portée) ; relation vers plusieurs (9d) servie dans la fiche et par /{id}/{relation}, filtre
//      et tri du client qui la traversent refusés (400) ;
//   4. agrégat (compte) ;
//   5. défaut de la relation directe (/defaults) ; création, modification et set d'une transition hors portée (403) ;
//   6. relation écrite vers une cible invisible (9a) : réponse identique à celle d'un identifiant inexistant,
//      sur l'écriture et les validations à blanc ; validation à blanc d'un enregistrement caché désigné par son id ;
//   7. chemins qui traversent une relation vers une entité cloisonnée (9b) : suite omise de fields, 403 pour un
//      filtre, un tri ou une colonne d'agrégat, 400 pour une règle d'un filtre du client.
// Les désignations (9c : approbateurs, escalade, notify, roleMembers) se contrôlent avec celles des rôles
// réservés (portee.js, section 3) ; la notification d'un abonnement à la création d'une entité cloisonnée par une
// relation directe, ici (6 ter).
import { cheminDe, dire, droitsSur, parcourirEcran } from './contexte.js';
import {
  roleDesigne, cheminDeCloisonnement, lignesDuJeu, structureDeLaLigne, porteeDuRole, couvre, signatureDeLigne, signatureServie,
} from './rattachements.js';
import { descendantsDe } from '../../portee.js';

const trie = (l) => [...l].sort();
const court = (l) => JSON.stringify(trie(l));
const NIVEAUX = { none: 0, read: 1, write: 2 };
const A_UN = new Set(['manyToOne', 'oneToOne']);
/** Identifiant d'un enregistrement que personne n'a : la réponse de référence d'une cible inexistante (9a). */
export const INEXISTANT = '00000000-0000-4000-8000-000000000000';

/** Une portée en clair : « structure », « descendants », « { level: SITE } », « all ». */
export const formeDe = (scope) => (scope === undefined ? 'sans portée' : typeof scope === 'object' ? `{ level: ${scope.level} }` : scope);

/** Rang (à partir de 1) de la première étape d'un assistant qui lie le membre, ou null. */
function etapeQuiLie(contenu, nom) {
  const assistant = parcourirEcran(contenu, { retenu: (n) => n === 'wizard' })[0];
  const etapes = assistant ? parcourirEcran(assistant.corps.content, { retenu: (n) => n === 'step' }) : [];
  const lie = (corps) => corps.relation === nom || (corps.entity === undefined && [].concat(corps.bind ?? []).some((b) => typeof b === 'string' && b.split('.')[0] === nom));
  const i = etapes.findIndex((x) => parcourirEcran(x.corps.content, { retenu: (_, corps) => lie(corps) }).length);
  return i < 0 ? null : i + 1;
}

/** Multiset a inclus dans b (signatures). */
function inclus(a, b) {
  const reste = new Map();
  for (const x of b) reste.set(x, (reste.get(x) ?? 0) + 1);
  for (const x of a) {
    if (!reste.get(x)) return false;
    reste.set(x, reste.get(x) - 1);
  }
  return true;
}

export async function controlerPorteeDesDonnees({ modele, essai, personas, organigramme, appel, noter, reinitialiser, lister }) {
  const o = modele.organization;
  const cloisonnees = Object.keys(modele.entities).filter((ref) => cheminDeCloisonnement(modele, ref));
  if (!cloisonnees.length || !o || !organigramme) return;
  const jeu = lignesDuJeu(modele, essai);
  const loginDe = (p) => p.login ?? p.id;
  const moduleRole = (r) => modele.moduleRoles[r] ?? {};
  const droits = (r, ref) => moduleRole(r).entities?.[ref];
  const lit = (r, ref) => (droits(r, ref)?.access ?? 'none') !== 'none';
  const filtre = (r, ref) => Boolean(droits(r, ref)?.filter);

  const portees = new Map();
  const portee = (r, p) => {
    const cle = `${r} ${p.id}`;
    if (!portees.has(cle)) portees.set(cle, porteeDuRole(modele, organigramme, r, loginDe(p)));
    return portees.get(cle);
  };
  const structures = new Map();
  const structureDe = (ref, ligne) => {
    if (!structures.has(ligne)) structures.set(ligne, structureDeLaLigne(modele, jeu, ref, ligne));
    return structures.get(ligne);
  };
  const sig = (ref, ligne) => signatureDeLigne(modele, ref, ligne);
  const sigServie = (ref, item) => signatureServie(modele, ref, item);
  const cleS = modele.entities[o.entity].key;
  const parentDe = (cle) => organigramme.index.parents.get(cle) ?? null;
  const sousArbre = (cle) => descendantsDe(organigramme.index, cle);

  /** Rôles qui valent pour le persona et lisent l'entité. */
  const rolesQuiLisent = (p, ref) => p.module.filter((r) => lit(r, ref));
  /** Attendus d'une liste : sur (lignes des rôles sans filtre), possibles (portée de tous ses rôles), exact. */
  const attendus = (p, ref) => {
    const roles = rolesQuiLisent(p, ref);
    const lignes = jeu.lignes(ref);
    const couvertPar = (l, avecFiltre) => roles.some((r) => (avecFiltre || !filtre(r, ref)) && couvre(portee(r, p), structureDe(ref, l)));
    return {
      roles,
      exact: roles.every((r) => !filtre(r, ref)),
      sur: lignes.filter((l) => couvertPar(l, false)),
      possibles: lignes.filter((l) => couvertPar(l, true)),
    };
  };
  const formes = (p, ref) => rolesQuiLisent(p, ref).map((r) => `${formeDe(moduleRole(r).scope)} de ${r}${filtre(r, ref) ? ', filtré' : ''}`).join(' ; ');

  await reinitialiser();
  // Identifiants des lignes du jeu d'essai, lus dans les listes des personas (union) : ils ne servent qu'à
  // désigner une ligne, l'attendu ne vient jamais de ce qu'une liste montre.
  const identifiants = new Map(); // ref → Map(signature → id)
  const vus = new Map(); // `${persona} ${ref}` → items servis
  const listeDe = async (p, ref) => {
    const cle = `${p.id} ${ref}`;
    if (!vus.has(cle)) vus.set(cle, await lister(p, ref));
    return vus.get(cle);
  };
  const idDe = async (ref, ligne) => {
    if (!identifiants.has(ref)) {
      const m = new Map();
      for (const p of personas) for (const x of (await listeDe(p, ref)) ?? []) if (!m.has(sigServie(ref, x))) m.set(sigServie(ref, x), x.id);
      identifiants.set(ref, m);
    }
    return identifiants.get(ref).get(sig(ref, ligne)) ?? null;
  };
  const idDeStructure = async (cle) => {
    const ligne = jeu.lignes(o.entity).find((l) => String(l[cleS]) === String(cle));
    return ligne ? idDe(o.entity, ligne) : null;
  };
  const afficheDe = (ref, ligne) => ligne[modele.entities[ref].display];
  const signatures = (ref, items) => (items ?? []).map((x) => sigServie(ref, x));
  const sigs = (ref, lignes) => lignes.map((l) => sig(ref, l));
  /** Reçu conforme aux attendus : exactement sur (exact), sinon entre sur et possibles. */
  const conforme = (ref, recus, a) => (a.exact ? court(recus) === court(sigs(ref, a.sur)) : inclus(sigs(ref, a.sur), recus) && inclus(recus, sigs(ref, a.possibles)));
  const resume = (ref, lignes) => court(lignes.map((l) => afficheDe(ref, l) ?? sig(ref, l)));

  // 1 à 4 — lecture : liste et formes, recherche, tri, filtre, fiche, relation vers plusieurs, agrégat.
  for (const ref of cloisonnees) {
    const e = modele.entities[ref];
    const affichage = e.display && e.members[e.display]?.kind === 'attribute' && e.members[e.display].type === 'text' ? e.display : null;
    for (const p of personas) {
      const a = attendus(p, ref);
      if (!a.roles.length) continue;
      const items = await listeDe(p, ref);
      const recus = signatures(ref, items);
      noter(`${p.id} : la liste de ${ref} montre ${a.exact ? 'exactement' : 'au plus'} les lignes de la portée de ses rôles (${formes(p, ref)}) : ${a.exact ? resume(ref, a.sur) : `entre ${a.sur.length} et ${a.possibles.length}`}`,
        items !== null && conforme(ref, recus, a), items === null ? 'liste refusée' : `reçues : ${court((items ?? []).map((x) => x._display))}`);
      const presente = (l) => recus.includes(sig(ref, l));

      // Formes : chaque rôle restreint sans filtre, sur une ligne que les autres rôles du persona ne couvrent pas.
      const rattachement = organigramme.rattachement(loginDe(p));
      for (const r of a.roles.filter((x) => !filtre(x, ref))) {
        const scope = moduleRole(r).scope;
        if (scope === undefined || scope === 'all' || rattachement === null || items === null) continue;
        const hors = (l) => !a.possibles.includes(l);
        const lignes = jeu.lignes(ref);
        const dans = (l, ensemble) => ensemble.has(structureDe(ref, l));
        const filles = new Set([...sousArbre(rattachement)].filter((c) => c !== rattachement));
        if (scope === 'structure') {
          const fille = lignes.find((l) => dans(l, filles) && hors(l));
          if (fille) noter(`${p.id} : la portée structure de ${r} exclut ${afficheDe(ref, fille)} de ${structureDe(ref, fille)}, structure fille de ${rattachement}`, !presente(fille));
        } else if (scope === 'descendants') {
          const fille = lignes.find((l) => dans(l, filles));
          if (fille) noter(`${p.id} : la portée descendants de ${r} voit ${afficheDe(ref, fille)} de ${structureDe(ref, fille)}, structure fille de ${rattachement}`, presente(fille));
          const pere = parentDe(rattachement);
          const soeurs = new Set(pere === null ? [] : [...(organigramme.index.enfants.get(pere) ?? [])].filter((c) => c !== rattachement).flatMap((c) => [...sousArbre(c)]));
          const soeur = lignes.find((l) => dans(l, soeurs) && hors(l));
          if (soeur) noter(`${p.id} : la portée descendants de ${r} ne voit pas ${afficheDe(ref, soeur)} de ${structureDe(ref, soeur)}, sœur de ${rattachement}`, !presente(soeur));
        } else {
          const site = [...portee(r, p).structures].find((c) => parentDe(c) === null || !portee(r, p).structures.has(parentDe(c)));
          const cousines = new Set([...portee(r, p).structures].filter((c) => !sousArbre(rattachement).has(c)));
          const cousine = lignes.find((l) => dans(l, cousines));
          if (cousine) noter(`${p.id} : la portée { level: ${scope.level} } de ${r} voit ${afficheDe(ref, cousine)} de ${structureDe(ref, cousine)}, dans ${site} sans dépendre de ${rattachement}`, presente(cousine));
          const autres = new Set(organigramme.index.ordre.filter((c) => c !== site && organigramme.index.niveaux.get(c) === scope.level).flatMap((c) => [...sousArbre(c)]));
          const ailleurs = lignes.find((l) => dans(l, autres) && hors(l));
          if (ailleurs) noter(`${p.id} : la portée { level: ${scope.level} } de ${r} ne voit pas ${afficheDe(ref, ailleurs)} de ${structureDe(ref, ailleurs)}, d'un autre ${scope.level}`, !presente(ailleurs));
        }
      }

      // Recherche, tri, filtre : une ligne hors de toute portée n'en sort pas ; une ligne sûre y figure.
      const cachee = a.possibles.length < jeu.lignes(ref).length ? jeu.lignes(ref).find((l) => !a.possibles.includes(l) && afficheDe(ref, l)) : null;
      const sure = a.sur.find((l) => afficheDe(ref, l));
      if (affichage && cachee) {
        const r = await appel('GET', cheminDe(ref), { persona: p.id, requete: { q: afficheDe(ref, cachee), size: 200 } });
        noter(`${p.id} : la recherche « ${afficheDe(ref, cachee)} » dans ${ref} ne sort pas la ligne hors de sa portée (${structureDe(ref, cachee)})`,
          r.status === 200 && !signatures(ref, r.corps?.items).includes(sig(ref, cachee)), `réponse : ${dire(r)}`);
        const f = await appel('GET', cheminDe(ref), { persona: p.id, requete: { filter: JSON.stringify({ '==': [{ var: affichage }, afficheDe(ref, cachee)] }), size: 200 } });
        noter(`${p.id} : le filtre ${affichage} = « ${afficheDe(ref, cachee)} » sur ${ref} ne sort pas la ligne hors de sa portée`,
          f.status === 200 && !signatures(ref, f.corps?.items).includes(sig(ref, cachee)), `réponse : ${dire(f)}`);
      }
      if (affichage && sure) {
        const r = await appel('GET', cheminDe(ref), { persona: p.id, requete: { q: afficheDe(ref, sure), size: 200 } });
        noter(`${p.id} : la recherche « ${afficheDe(ref, sure)} » dans ${ref} sort la ligne de sa portée`,
          r.status === 200 && signatures(ref, r.corps?.items).includes(sig(ref, sure)), `réponse : ${dire(r)}`);
      }
      if (affichage) {
        const t = await appel('GET', cheminDe(ref), { persona: p.id, requete: { sort: `-${affichage}`, size: 200 } });
        noter(`${p.id} : la liste de ${ref} triée par ${affichage} montre les mêmes lignes de sa portée`,
          t.status === 200 && conforme(ref, signatures(ref, t.corps?.items), a), `réponse : ${dire(t)}${t.status === 200 ? `, ${court((t.corps.items ?? []).map((x) => x._display))}` : ''}`);
      }

      // Fiche : 404 hors de toute portée, 200 dans la portée d'un rôle sans filtre.
      const idCachee = cachee ? await idDe(ref, cachee) : null;
      if (idCachee) {
        const r = await appel('GET', `${cheminDe(ref)}/${idCachee}`, { persona: p.id });
        noter(`${p.id} : la fiche de ${afficheDe(ref, cachee)} (${ref}, ${structureDe(ref, cachee)}) lui est refusée, hors de sa portée (404)`, r.status === 404, `réponse : ${dire(r)}`);
      }
      const idSure = sure ? await idDe(ref, sure) : null;
      if (idSure) {
        const r = await appel('GET', `${cheminDe(ref)}/${idSure}`, { persona: p.id });
        noter(`${p.id} : la fiche de ${afficheDe(ref, sure)} (${ref}, ${structureDe(ref, sure)}) lui est servie, dans sa portée (200)`, r.status === 200, `réponse : ${dire(r)}`);
      }

      // Agrégat : le compte est celui de la liste attendue.
      const g = await appel('GET', `${cheminDe(ref)}/aggregate`, { persona: p.id, requete: { measure: 'count' } });
      const compte = g.status === 200 ? (g.corps?.rows ?? []).reduce((s, x) => s + (x.count ?? 0), 0) : null;
      noter(`${p.id} : l'agrégat de ${ref} compte ${a.exact ? a.sur.length : `entre ${a.sur.length} et ${a.possibles.length}`} ligne(s), celles de sa portée`,
        g.status === 200 && compte >= a.sur.length && compte <= (a.exact ? a.sur.length : a.possibles.length), g.status === 200 ? `compte : ${compte}` : `réponse : ${dire(g)}`);
    }
  }

  // 3 bis — relation vers plusieurs vers une entité cloisonnée (9d) : cibles visibles seulement, dans la fiche et
  // par /{id}/{relation}.
  for (const [refS, eS] of Object.entries(modele.entities)) {
    for (const [nom, m] of Object.entries(eS.members)) {
      if (m.kind !== 'relation' || m.relation !== 'manyToMany' || m.hidden || !cheminDeCloisonnement(modele, m.target)) continue;
      const refT = m.target;
      for (const p of personas) {
        const rolesS = p.module.filter((r) => lit(r, refS));
        if (!rolesS.length || rolesS.some((r) => filtre(r, refS) || NIVEAUX[droits(r, refS).attributes?.[nom] ?? droits(r, refS).access] === 0)) continue;
        const rolesT = rolesQuiLisent(p, refT);
        if (rolesT.some((r) => filtre(r, refT))) continue;
        const sources = jeu.lignes(refS).filter((l) => Array.isArray(l[nom]) && l[nom].length && (!cheminDeCloisonnement(modele, refS) || rolesS.some((r) => couvre(portee(r, p), structureDe(refS, l)))));
        const x = sources[0];
        if (!x) continue;
        const cibles = x[nom].map((v) => jeu.ligneDe(refT, v)).filter(Boolean);
        const juges = rolesT.length ? rolesT : rolesS.filter((r) => !cheminDeCloisonnement(modele, refS) || couvre(portee(r, p), structureDe(refS, x)));
        const visibles = cibles.filter((t) => juges.some((r) => couvre(portee(r, p), structureDe(refT, t))));
        const idX = await idDe(refS, x);
        if (!idX) continue;
        const fiche = await appel('GET', `${cheminDe(refS)}/${idX}`, { persona: p.id });
        const recues = (fiche.corps?.[nom] ?? []).map((c) => c._display);
        noter(`${p.id} : ${nom} de ${afficheDe(refS, x)} (${refS}) ne sert que ses cibles visibles (${court(visibles.map((t) => afficheDe(refT, t)))} sur ${cibles.length})`,
          fiche.status === 200 && court(recues) === court(visibles.map((t) => afficheDe(refT, t))), `réponse : ${dire(fiche)}, reçues : ${court(recues)}`);
        // Un filtre ou un tri du client qui traverse la relation vers plusieurs est refusé (400) : évalué, il lirait les
        // cibles que la fiche cache (lien, affichage, structure). La valeur cherchée n'importe pas.
        const affichageT = modele.entities[refT].display ?? 'id';
        const sondes = [
          [`un filtre « in » sur ${nom}`, '', { filter: JSON.stringify({ in: [INEXISTANT, { var: nom }] }) }],
          [`un filtre sur ${nom}.0.${affichageT}`, '', { filter: JSON.stringify({ '==': [{ var: `${nom}.0.${affichageT}` }, 'x'] }) }],
          [`un tri sur ${nom}.0.${affichageT}`, '', { sort: `${nom}.0.${affichageT}` }],
          [`un agrégat filtré par « in » sur ${nom}`, '/aggregate', { measure: 'count', filter: JSON.stringify({ in: [INEXISTANT, { var: nom }] }) }],
        ];
        for (const [quoi, suffixe, requete] of sondes) {
          const r = await appel('GET', `${cheminDe(refS)}${suffixe}`, { persona: p.id, requete });
          noter(`${p.id} : ${quoi} (${refS}) est refusé (400) : un filtre ne suit que les relations vers un enregistrement`, r.status === 400, `réponse : ${dire(r)}`);
        }
        if (rolesT.length) {
          const r = await appel('GET', `${cheminDe(refS)}/${idX}/${nom}`, { persona: p.id, requete: { size: 200 } });
          noter(`${p.id} : GET …/${nom} de ${afficheDe(refS, x)} ne liste que ses cibles visibles`,
            r.status === 200 && court(signatures(refT, r.corps?.items)) === court(sigs(refT, visibles)), `réponse : ${dire(r)}${r.status === 200 ? `, ${court((r.corps.items ?? []).map((y) => y._display))}` : ''}`);
        }
      }
    }
  }

  // 5 — écritures : défaut de la relation directe, création, modification, set d'une transition hors portée.
  const ecrivains = (p, ref, droit) => p.module.filter((r) => droits(r, ref)?.access === 'write' && droits(r, ref)?.[droit]);
  for (const ref of cloisonnees) {
    const e = modele.entities[ref];
    const chemin = cheminDeCloisonnement(modele, ref);
    const w = modele.workflows.find((x) => x.entity === ref);
    const etatDe = (l) => (w ? l[w.stateField] ?? w.initial : null);
    const modifiable = (l) => !w || !w.editableStates || w.editableStates.includes(etatDe(l));
    const directe = chemin.length === 1 ? chemin[0] : null;
    for (const p of personas) {
      const createurs = ecrivains(p, ref, 'create');
      const rattachement = organigramme.rattachement(loginDe(p));
      // Défaut de la relation directe : le rattachement du persona (décision 6, section 5).
      if (directe && createurs.length && e.members[directe].default === undefined) {
        const r = await appel('GET', `${cheminDe(ref)}/defaults`, { persona: p.id });
        const attendu = rattachement === null ? null : await idDeStructure(rattachement);
        const recu = r.corps?.[directe]?.id ?? null;
        noter(`${p.id} : à la création, ${directe} de ${ref} vaut par défaut sa structure de rattachement (${rattachement ?? 'aucune'})`,
          r.status === 200 && recu === attendu, `réponse : ${dire(r)}, ${directe} : ${JSON.stringify(r.corps?.[directe] ?? null)}`);
      }
      // Création hors portée : refusée (403) ; dans la portée, acceptée (201).
      if (directe && createurs.length && createurs.every((r) => !filtre(r, ref) && moduleRole(r).scope !== 'all')) {
        const corps = await corpsDeCreation(ref, directe);
        const horsCle = organigramme.index.ordre.find((c) => !createurs.some((r) => couvre(portee(r, p), c)));
        const hors = horsCle ? await idDeStructure(horsCle) : null;
        const dedans = rattachement !== null && createurs.some((r) => couvre(portee(r, p), rattachement)) ? await idDeStructure(rattachement) : null;
        if (corps && hors) {
          const r = await appel('POST', cheminDe(ref), { persona: p.id, corps: { ...corps, [directe]: hors } });
          noter(`${p.id} : créer ${ref} dans ${horsCle}, hors de sa portée, lui est refusé (403)`, r.status === 403, `réponse : ${dire(r)}`);
          if (r.status < 400) await reinitialiser();
        }
        if (corps && dedans) {
          const r = await appel('POST', cheminDe(ref), { persona: p.id, corps: { ...corps, [directe]: dedans } });
          noter(`${p.id} : créer ${ref} dans ${rattachement}, sa structure, lui est permis (201)`, r.status === 201, `réponse : ${dire(r)}`);
          if (r.status < 400) await reinitialiser();
        }
      }
      // Modification qui sort l'enregistrement de la portée : refusée (403).
      const modifieurs = ecrivains(p, ref, 'update');
      if (modifieurs.length && modifieurs.every((r) => !filtre(r, ref))) {
        const x = jeu.lignes(ref).find((l) => modifiable(l) && modifieurs.some((r) => couvre(portee(r, p), structureDe(ref, l))));
        const premier = e.members[chemin[0]];
        if (x && premier && A_UN.has(premier.relation) && !cheminDeCloisonnement(modele, premier.target)) {
          // Une cible du premier maillon dont la structure, au bout du chemin, sort de la portée de tous ses rôles qui modifient.
          const cible = jeu.lignes(premier.target).find((t) => {
            const s = structureDeLaLigne(modele, jeu, ref, { [chemin[0]]: premier.target === o.entity ? t[cleS] : enValeur(premier.target, t) });
            return s !== null && !modifieurs.some((r) => couvre(portee(r, p), s));
          });
          const idX = await idDe(ref, x);
          const idCible = cible ? await idDe(premier.target, cible) : null;
          if (idX && idCible) {
            const r = await appel('PATCH', `${cheminDe(ref)}/${idX}`, { persona: p.id, corps: { [chemin[0]]: idCible } });
            noter(`${p.id} : déplacer ${afficheDe(ref, x)} (${ref}) hors de sa portée par ${chemin[0]} lui est refusé (403)`, r.status === 403, `réponse : ${dire(r)}`);
            if (r.status < 400) await reinitialiser();
          }
        }
      }
    }
    // set d'une transition sur la relation directe, vers la structure parente : 403 s'il sort la ligne de la portée.
    if (!w || !directe) continue;
    for (const t of w.transitions.filter((x) => !x.approval && !x.system && !x.when)) {
      const set = (t.onComplete ?? []).map((act) => act.set).find((s) => s?.field === directe);
      if (!set || JSON.stringify(set.value) !== JSON.stringify({ var: `${directe}.${o.parent}` })) continue;
      for (const p of personas) {
        const permis = p.module.filter((r) => (t.roles?.length ? t.roles.includes(r) : droits(r, ref)?.update) && lit(r, ref) && !filtre(r, ref));
        if (!permis.length) continue;
        const depart = jeu.lignes(ref).filter((l) => [].concat(t.from).includes(etatDe(l)) && permis.some((r) => couvre(portee(r, p), structureDe(ref, l))));
        const sortante = depart.find((l) => !permis.some((r) => couvre(portee(r, p), parentDe(structureDe(ref, l)))));
        const restante = depart.find((l) => parentDe(structureDe(ref, l)) !== null && permis.some((r) => couvre(portee(r, p), parentDe(structureDe(ref, l)))));
        for (const [l, sort] of [[sortante, true], [restante, false]]) {
          const id = l ? await idDe(ref, l) : null;
          if (!id) continue;
          const r = await appel('POST', `${cheminDe(ref)}/${id}/transitions/${t.id}`, { persona: p.id, corps: {} });
          noter(`${p.id} : la transition ${t.id} de ${afficheDe(ref, l)} (${structureDe(ref, l)} vers ${parentDe(structureDe(ref, l)) ?? 'aucune structure'}) ${sort ? 'sortirait de sa portée : refusée (403)' : 'reste dans sa portée : permise (200)'}`,
            r.status === (sort ? 403 : 200), `réponse : ${dire(r)}`);
          if (r.status < 400) await reinitialiser();
        }
      }
    }
  }

  // 6 — relation écrite vers une cible invisible (9a) : même réponse qu'un identifiant inexistant. L'enregistrement
  // modifié est pris dans la liste du persona (il doit pouvoir le modifier) : la liste ne sert qu'à le désigner.
  for (const [refS, eS] of Object.entries(modele.entities)) {
    for (const [nom, m] of Object.entries(eS.members)) {
      if (m.kind !== 'relation' || m.composition || m.hidden || !(A_UN.has(m.relation) || m.relation === 'manyToMany') || !cheminDeCloisonnement(modele, m.target)) continue;
      const refT = m.target;
      const valeur = (id) => (m.relation === 'manyToMany' ? [id] : id);
      for (const p of personas) {
        const ecrit = (r) => NIVEAUX[droits(r, refS).attributes?.[nom] ?? 'write'] === 2;
        const modifieurs = ecrivains(p, refS, 'update').filter(ecrit);
        if (!modifieurs.length) continue;
        const rolesT = rolesQuiLisent(p, refT);
        if (rolesT.some((r) => filtre(r, refT))) continue;
        // Cible invisible : hors de la portée de ses rôles sur la cible, ou, s'il n'en a pas, de ses rôles qui écrivent la source.
        const juges = rolesT.length ? rolesT : [...new Set([...modifieurs, ...ecrivains(p, refS, 'create')])];
        const cachee = jeu.lignes(refT).find((t) => !juges.some((r) => couvre(portee(r, p), structureDe(refT, t))));
        const x = ((await listeDe(p, refS)) ?? []).find((y) => y._allowed?.update);
        const idH = cachee ? await idDe(refT, cachee) : null;
        if (!idH || !x) continue;
        const paires = [
          ['PATCH', `${cheminDe(refS)}/${x.id}`, (id) => ({ [nom]: valeur(id) }), {}, 'la modification'],
          ['POST', `${cheminDe(refS)}/validate`, (id) => ({ [nom]: valeur(id) }), {}, 'la validation à blanc'],
        ];
        const wS = modele.workflows.find((y) => y.entity === refS);
        // Une transition n'accepte que les valeurs qu'elle attend (requires) : sinon 400 pour toute cible, sans rien prouver.
        const t = wS?.transitions.find((y) => (x._allowed?.transitions ?? []).includes(y.id) && !y.approval && !y.system && y.requires?.includes(nom));
        if (t) paires.push(['POST', `${cheminDe(refS)}/${x.id}/transitions/${t.id}/validate`, (id) => ({ values: { [nom]: valeur(id) } }), {}, `la validation à blanc de ${t.id}`]);
        for (const [ref, ecran] of Object.entries(modele.screens)) {
          const etape = ecran.template === 'wizard' && ecran.entity === refS && p.module.some((r) => moduleRole(r).features?.includes(ecran.feature)) ? etapeQuiLie(ecran.content, nom) : null;
          if (etape) {
            paires.push(['POST', `/api/screens/${ref.replace(':', '/')}/validate`, (id) => ({ [nom]: valeur(id) }), { step: String(etape) }, `la validation de l'étape ${etape} de ${ref}`]);
            break;
          }
        }
        for (const [methode, chemin, f, requete, quoi] of paires) {
          const r = await appel(methode, chemin, { persona: p.id, corps: f(idH), requete });
          if (r.status < 300 && methode === 'PATCH') await reinitialiser();
          const absent = await appel(methode, chemin, { persona: p.id, corps: f(INEXISTANT), requete });
          const refus = r.status >= 400 || (r.corps?.errors ?? []).some((y) => String(y.path ?? '').startsWith(nom));
          noter(`${p.id} : ${quoi} de ${nom} (${refS}) vers ${afficheDe(refT, cachee)}, hors de sa portée, répond comme un identifiant inexistant`,
            refus && r.status === absent.status && JSON.stringify(r.corps) === JSON.stringify(absent.corps), `hors portée : ${dire(r)} ${JSON.stringify(r.corps).slice(0, 160)} ; inexistant : ${dire(absent)}`);
        }
      }
    }
  }

  // 6 bis — validation à blanc d'un enregistrement caché, désigné par son id (9a) : même réponse (404) qu'un
  // identifiant inexistant, création suivie d'une transition comprise. Ni l'un ni l'autre ne se modifie.
  for (const ref of cloisonnees) {
    const w = modele.workflows.find((x) => x.entity === ref);
    const t = w?.transitions.find((x) => x.from.includes(w.initial) && !x.approval && !x.system);
    for (const p of personas) {
      if (!ecrivains(p, ref, 'update').length) continue;
      const lecteurs = rolesQuiLisent(p, ref);
      const cachee = jeu.lignes(ref).find((l) => !lecteurs.some((r) => couvre(portee(r, p), structureDe(ref, l))));
      const idC = cachee ? await idDe(ref, cachee) : null;
      if (!idC) continue;
      for (const requete of t ? [{}, { transition: t.id }] : [{}]) {
        const r = await appel('POST', `${cheminDe(ref)}/validate`, { persona: p.id, corps: { id: idC }, requete });
        const absent = await appel('POST', `${cheminDe(ref)}/validate`, { persona: p.id, corps: { id: INEXISTANT }, requete });
        noter(`${p.id} : la validation à blanc${requete.transition ? ` (?transition=${requete.transition})` : ''} de ${afficheDe(ref, cachee)} (${ref}), désignée par son id hors de sa portée, répond comme un identifiant inexistant (404)`,
          r.status === 404 && absent.status === 404 && JSON.stringify(r.corps) === JSON.stringify(absent.corps), `caché : ${dire(r)} ; inexistant : ${dire(absent)}`);
      }
      break; // un persona par entité suffit : le défaut ne dépend pas de la forme de la portée
    }
  }

  // 6 ter — notification d'un abonnement (9c) : événement de cycle de vie « created » d'une entité cloisonnée par
  // une relation directe, notify à un rôle à portée ({ role } ou roleMembers, directement ou par une règle) : les
  // porteurs dont la portée couvre l'enregistrement de l'événement, comme pour un circuit. On crée l'enregistrement
  // dans la structure du persona qui crée ; l'attendu se calcule sur le rattachement et la portée des personas.
  for (const a of modele.subscriptions ?? []) {
    const ev = modele.events?.[a.event];
    const role = roleDesigne(modele, a.reaction?.notify?.to);
    const ref = ev?.entity;
    if (!role || !ref || ev.lifecycle?.on !== 'created' || a.when !== undefined || moduleRole(role).scope === undefined) continue;
    const chemin = cheminDeCloisonnement(modele, ref);
    if (chemin?.length !== 1) continue;
    const directe = chemin[0];
    const createur = personas.find((p) => organigramme.rattachement(loginDe(p)) !== null
      && ecrivains(p, ref, 'create').some((r) => !filtre(r, ref) && couvre(portee(r, p), organigramme.rattachement(loginDe(p)))));
    const corps = createur ? await corpsDeCreation(ref, directe) : null;
    if (!corps) continue;
    const ou = organigramme.rattachement(loginDe(createur));
    const depuis = (await appel('GET', '/api/essai/notifications', {})).corps?.total ?? 0;
    const r = await appel('POST', cheminDe(ref), { persona: createur.id, corps: { ...corps, [directe]: await idDeStructure(ou) } });
    const journal = await appel('GET', '/api/essai/notifications', { requete: { depuis } });
    const recus = [...new Set((journal.corps?.items ?? []).filter((y) => y.template === a.reaction.notify.template).map((y) => y.to))];
    const attendus = personas.filter((p) => p.module.includes(role) && couvre(portee(role, p), ou)).map(loginDe);
    noter(`${createur.id} : à la création de ${ref} dans ${ou}, l'abonnement ${a.id} notifie les porteurs de ${role} dont la portée couvre la ligne (${court(attendus)})`,
      r.status === 201 && journal.status === 200 && court(recus) === court(attendus), `création : ${dire(r)} ; destinataires reçus : ${court(recus)}`);
    await reinitialiser();
  }

  // 7 — chemins qui traversent une relation vers une entité cloisonnée (9b).
  for (const [refS, eS] of Object.entries(modele.entities)) {
    for (const [nom, m] of Object.entries(eS.members)) {
      if (m.kind !== 'relation' || !A_UN.has(m.relation) || m.hidden || !cheminDeCloisonnement(modele, m.target)) continue;
      const eT = modele.entities[m.target];
      const suite = eT.display && eT.members[eT.display]?.kind === 'attribute' ? eT.display : null;
      if (!suite) continue;
      const chemin = `${nom}.${suite}`;
      const lecteurs = personas.filter((x) => droitsSur(modele, x.module, refS).some((d) => NIVEAUX[d.attributes?.[nom] ?? d.access] > 0));
      const p = lecteurs[0];
      if (!p) continue;
      // fields : sur la liste du premier lecteur qui voit un enregistrement lié.
      for (const q of lecteurs) {
        const items = await appel('GET', cheminDe(refS), { persona: q.id, requete: { fields: chemin, size: 200 } });
        const lies = (items.corps?.items ?? []).filter((x) => x[nom] && typeof x[nom] === 'object');
        if (!lies.length) continue;
        noter(`${q.id} : fields=${chemin} sur ${refS} omet la suite au-delà de ${nom}, vers l'entité cloisonnée ${m.target}`,
          items.status === 200 && lies.every((x) => !Object.hasOwn(x[nom], suite)), `réponse : ${dire(items)}, ${JSON.stringify(lies.map((x) => x[nom]))}`);
        break;
      }
      const filtreTraverse = await appel('GET', cheminDe(refS), { persona: p.id, requete: { filter: JSON.stringify({ '==': [{ var: chemin }, 'x'] }) } });
      noter(`${p.id} : un filtre sur ${chemin} (${refS}) est refusé (403), au-delà d'une relation vers une entité cloisonnée`, filtreTraverse.status === 403, `réponse : ${dire(filtreTraverse)}`);
      const tri = await appel('GET', cheminDe(refS), { persona: p.id, requete: { sort: chemin } });
      noter(`${p.id} : un tri sur ${chemin} (${refS}) est refusé (403), au-delà d'une relation vers une entité cloisonnée`, tri.status === 403, `réponse : ${dire(tri)}`);
      const colonne = await appel('GET', `${cheminDe(refS)}/aggregate`, { persona: p.id, requete: { group: chemin, measure: 'count' } });
      noter(`${p.id} : un agrégat regroupé par ${chemin} (${refS}) est refusé (403), au-delà d'une relation vers une entité cloisonnée`, colonne.status === 403, `réponse : ${dire(colonne)}`);
      // Règle d'un filtre du client dont l'expression lit au-delà de la relation : 400.
      for (const [nomRegle, regle] of Object.entries(modele.rules)) {
        if (regle.kind !== 'expr' || regle.usage !== 'filter' || regle.entity !== refS || !JSON.stringify(regle.expr).includes(`"${nom}.`)) continue;
        const r = await appel('GET', cheminDe(refS), { persona: p.id, requete: { filter: JSON.stringify({ rule: nomRegle }) } });
        noter(`${p.id} : un filtre du client qui appelle ${nomRegle}, qui lit au-delà de ${nom}, est refusé (400)`, r.status === 400, `réponse : ${dire(r)}`);
      }
    }
  }

  await reinitialiser();

  /** Valeur d'une ligne d'une entité comme valeur de relation du jeu d'essai : sa clé, sinon { ref }. */
  function enValeur(ref, ligne) {
    const cle = modele.entities[ref]?.key;
    return cle && ligne[cle] !== undefined ? ligne[cle] : ligne._ref !== undefined ? { ref: ligne._ref } : null;
  }

  /**
   * Corps d'une création de l'entité : ses attributs obligatoires et relations vers un obligatoires (hors la
   * relation directe du cloisonnement), repris d'une ligne du jeu d'essai ; null si l'une manque.
   */
  async function corpsDeCreation(ref, directe) {
    const e = modele.entities[ref];
    const ligne = jeu.lignes(ref)[0];
    if (!ligne) return null;
    const w = modele.workflows.find((x) => x.entity === ref);
    const corps = {};
    for (const [nom, m] of Object.entries(e.members)) {
      if (!m.required || m.hidden || nom === directe || (w && nom === w.stateField) || m.computed || m.composition) continue;
      if (m.kind === 'attribute') {
        if (ligne[nom] === undefined) return null;
        corps[nom] = ligne[nom];
      } else if (A_UN.has(m.relation)) {
        const cible = jeu.ligneDe(m.target, ligne[nom]);
        const id = cible ? await idDe(m.target, cible) : null;
        if (!id) return null;
        corps[nom] = id;
      }
    }
    return corps;
  }
}
