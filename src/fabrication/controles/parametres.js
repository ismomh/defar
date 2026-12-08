// Famille « parametres-applicatifs » (docs/conception-parametres.md, section 11 ; docs/fabrication.md) : ce
// que le modèle dit des paramètres applicatifs, vérifié par l'API (docs/contrat-api.md, « Paramètres
// applicatifs »). Ne joue rien pour un modèle sans paramètre.
//
//  - matrice persona × paramètre : chaque persona lit chaque paramètre (définition du modèle, défaut livré,
//    editable selon la rubrique settings de ses rôles), /api/meta/app lui annonce ceux qu'il peut modifier,
//    et sans droit write il ne peut ni le modifier, ni le ramener au défaut, ni lire son journal (403) ;
//  - refus à borne − 1, à borne + 1, sur un mauvais type et sur un code inconnu (422), bornes comprises
//    acceptées ;
//  - relecture par tous, journal, valeur inchangée sans écriture, version périmée (409) et retour au défaut ;
//  - effet : chaque paramètre lu par un when d'affichage ou de transition, ou par le filtre d'une liste d'écran,
//    est posé à ses extrêmes (min puis max), et les conditions d'affichage, les listes avec leurs actions
//    permises (_allowed) et les listes filtrées sont comparées à l'exécution de référence. Cette partie, comme
//    la famille « reference », ne se joue qu'avec un oracle, donc pour une vraie cible.
//
// L'attendu des trois premières parties se déduit du seul modèle résolu, par des règles écrites une seconde
// fois ; seul le contrôle d'une valeur (src/parametres.js, controlerValeur) n'est pas réécrit : on choisit des
// valeurs hors bornes évidentes. Les valeurs sont posées par la réinitialisation (clé settings) : jamais par
// l'état laissé par une autre famille.
import { cheminDe, sansIdentifiants, premierEcart, dire, taille } from './contexte.js';

const estObjet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const court = (v) => JSON.stringify(v);
const NOMBRES = new Set(['integer', 'decimal', 'amount']);

/** Le jour AAAA-MM-JJ décalé de n jours. */
function decalerJour(jour, n) {
  const [a, m, j] = jour.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, j + n)).toISOString().slice(0, 10);
}

/** Codes de l'énumération d'un paramètre de type enum. */
const codesDe = (modele, def) => (def.type === 'enum' ? (modele.enums?.[def.enum]?.values ?? []).map((v) => v.code) : []);

/**
 * Paramètres lus par une expression du modèle résolu, de proche en proche à travers les règles appelées
 * (opérateur rule, règles « call » et leur with), sans boucler. Les noms sont qualifiés dans le modèle résolu.
 */
export function parametresLus(modele, expr, lus = new Set(), vues = new Set()) {
  const regle = (nom) => {
    if (typeof nom !== 'string' || vues.has(nom)) return;
    vues.add(nom);
    const r = modele.rules?.[nom];
    if (!r) return;
    if (r.expr !== undefined) parametresLus(modele, r.expr, lus, vues);
    if (r.with !== undefined) parametresLus(modele, r.with, lus, vues);
    if (r.kind === 'call') regle(r.rule);
  };
  const parcourir = (v) => {
    if (Array.isArray(v)) { v.forEach(parcourir); return; }
    if (!estObjet(v)) return;
    const cles = Object.keys(v);
    if (cles.length === 1 && cles[0] === 'setting') {
      const arg = Array.isArray(v.setting) ? v.setting[0] : v.setting;
      if (typeof arg === 'string') lus.add(arg);
      return;
    }
    if (cles.length === 1 && cles[0] === 'rule') {
      const arg = v.rule;
      if (typeof arg === 'string') regle(arg);
      else if (Array.isArray(arg)) { regle(arg[0]); arg.slice(1).forEach(parcourir); }
      return;
    }
    Object.values(v).forEach(parcourir);
  };
  parcourir(expr);
  return lus;
}

/** Les attributs when et filter (noms de règles) d'un contenu d'écran, à toute profondeur : [{ cle, regle, corps }]. */
function reglesDuContenu(contenu) {
  const trouves = [];
  const visiter = (n) => {
    if (Array.isArray(n)) { n.forEach(visiter); return; }
    if (!estObjet(n)) return;
    for (const cle of ['when', 'filter']) if (typeof n[cle] === 'string') trouves.push({ cle, regle: n[cle], corps: n });
    Object.values(n).forEach(visiter);
  };
  visiter(contenu);
  return trouves;
}

/**
 * Lieux où chaque paramètre a un effet observable par l'API, déduits du modèle :
 * { "module:nom": { conditions: [écran], transitions: [entité], filtres: [{ ecran, regle, entite }] } }.
 */
export function lieuxDEffet(modele) {
  const lieux = {};
  const lieu = (id) => (lieux[id] ??= { conditions: new Set(), transitions: new Set(), filtres: new Map() });
  for (const [ref, ecran] of Object.entries(modele.screens ?? {})) {
    for (const { cle, regle, corps } of reglesDuContenu(ecran.content)) {
      for (const id of parametresLus(modele, { rule: regle })) {
        if (cle === 'when') lieu(id).conditions.add(ref);
        else {
          const entite = corps.entity ?? ecran.entity;
          if (entite) lieu(id).filtres.set(`${ref} ${regle}`, { ecran: ref, regle, entite });
        }
      }
    }
  }
  for (const w of modele.workflows ?? []) {
    for (const t of w.transitions ?? []) {
      if (t.when === undefined || t.when === null) continue;
      for (const id of parametresLus(modele, t.when)) lieu(id).transitions.add(w.entity);
    }
  }
  return Object.fromEntries(Object.entries(lieux).map(([id, l]) => [id, { conditions: [...l.conditions], transitions: [...l.transitions], filtres: [...l.filtres.values()] }]));
}

/** Une valeur valide différente du défaut, ou undefined (énumération à un seul code). */
function valeurAutre(def, codes) {
  if (NOMBRES.has(def.type)) return def.min !== def.default ? def.min : def.max;
  if (def.type === 'boolean') return !def.default;
  if (def.type === 'enum') return codes.find((c) => c !== def.default);
  if (def.min !== undefined && def.min !== def.default) return def.min;
  if (def.max !== undefined && def.max !== def.default) return def.max;
  return def.max === undefined ? decalerJour(def.default, 1) : decalerJour(def.default, -1);
}

/** Valeurs extrêmes d'un paramètre, posées pour en mesurer l'effet : [{ valeur, nom }]. */
function extremes(def, codes) {
  if (NOMBRES.has(def.type)) return [{ valeur: def.min, nom: 'min' }, { valeur: def.max, nom: 'max' }];
  if (def.type === 'boolean') return [{ valeur: false, nom: 'faux' }, { valeur: true, nom: 'vrai' }];
  if (def.type === 'enum') return codes.length ? [{ valeur: codes[0], nom: 'premier code' }, { valeur: codes.at(-1), nom: 'dernier code' }] : [];
  // Une date sans borne : le défaut décalé d'un an de part et d'autre.
  return [{ valeur: def.min ?? decalerJour(def.default, -365), nom: def.min === undefined ? 'défaut − 1 an' : 'min' },
    { valeur: def.max ?? decalerJour(def.default, 365), nom: def.max === undefined ? 'défaut + 1 an' : 'max' }];
}

/** Valeurs refusées d'un paramètre : [{ valeur, quoi, code }] (borne − 1, borne + 1, mauvais type, code inconnu). */
function refusees(def) {
  const liste = [];
  if (NOMBRES.has(def.type)) {
    liste.push({ valeur: def.min - 1, quoi: `borne − 1 (${def.min - 1})`, code: 'range' }, { valeur: def.max + 1, quoi: `borne + 1 (${def.max + 1})`, code: 'range' });
  }
  if (def.type === 'date') {
    if (def.min !== undefined) liste.push({ valeur: decalerJour(def.min, -1), quoi: `la veille de la borne (${decalerJour(def.min, -1)})`, code: 'range' });
    if (def.max !== undefined) liste.push({ valeur: decalerJour(def.max, 1), quoi: `le lendemain de la borne (${decalerJour(def.max, 1)})`, code: 'range' });
  }
  liste.push(def.type === 'enum' ? { valeur: 1, quoi: 'un mauvais type (1)', code: 'format' } : { valeur: '?', quoi: 'un mauvais type ("?")', code: 'format' });
  if (def.type === 'enum') liste.push({ valeur: '?', quoi: 'un code inconnu ("?")', code: 'format' });
  if (def.type === 'integer') liste.push({ valeur: def.min + 0.5, quoi: `un nombre non entier (${def.min + 0.5})`, code: 'format' });
  return liste;
}

/** Bornes comprises, acceptées : [valeur]. */
const bornes = (def) => (NOMBRES.has(def.type) || def.type === 'date' ? [def.min, def.max].filter((v) => v !== undefined) : []);

/** Ce que l'API doit servir d'un paramètre, hors valeur et état (définition du modèle résolu). */
function definitionServie(id, def) {
  const sortie = { id, module: def.module, name: id.slice(id.indexOf(':') + 1), label: def.label, type: def.type, default: def.default };
  for (const cle of ['description', 'min', 'max', 'enum', 'unit']) if (def[cle] !== undefined) sortie[cle] = def[cle];
  return sortie;
}

/** Un refus de valeur : 422, code validation, une erreur sur value du code attendu. */
const refusDeValeur = (r, code) => r.status === 422 && r.corps?.code === 'validation' && (r.corps.errors ?? []).some((e) => e.path === 'value' && e.code === code);

export async function controlerParametres({ modele, personas, appel, reference, noter, reinitialiser, reinitialiserReference }) {
  const definitions = modele.settings ?? {};
  const ids = Object.keys(definitions);
  if (!ids.length) return;
  const chemin = (id) => `/api/settings/${id.replace(':', '/')}`;
  const ecrivain = (persona, id) => persona.module.some((r) => modele.moduleRoles[r]?.settings?.[id] === 'write');
  const lire = async (persona) => {
    const r = await appel('GET', '/api/settings', { persona: persona.id });
    return { r, items: r.status === 200 && Array.isArray(r.corps?.items) ? r.corps.items : null };
  };
  const item = (items, id) => items?.find((x) => x.id === id) ?? null;

  // 1. Matrice persona × paramètre.
  await reinitialiser();
  const anonyme = await appel('GET', '/api/settings', {});
  noter('sans authentification, GET /api/settings est refusé (401)', anonyme.status === 401, `réponse : ${dire(anonyme)}`);
  let ecrit = false;
  for (const persona of personas) {
    const { r, items } = await lire(persona);
    if (!noter(`${persona.id} : GET /api/settings sert les paramètres du modèle, dans son ordre`, items && court(items.map((x) => x.id)) === court(ids),
      items ? `reçus : ${items.map((x) => x.id).join(', ')}` : `réponse : ${dire(r)}`)) continue;
    const modifiables = ids.filter((id) => ecrivain(persona, id));
    const meta = await appel('GET', '/api/meta/app', { persona: persona.id });
    noter(`${persona.id} : /api/meta/app annonce les paramètres qu'il peut modifier (${modifiables.join(', ') || 'aucun'})`,
      meta.status === 200 && court(meta.corps?.settings) === court(modifiables), `reçu : ${meta.status === 200 ? court(meta.corps?.settings) : dire(meta)}`);
    for (const id of ids) {
      const def = definitions[id];
      const x = item(items, id);
      const attendu = { ...definitionServie(id, def), value: def.default, isDefault: true, editable: ecrivain(persona, id), _version: 0 };
      const ecart = premierEcart(attendu, x, id);
      noter(`${persona.id} : ${id} est servi tel que le modèle le déclare, au défaut livré (${court(def.default)}), ${attendu.editable ? 'modifiable' : 'non modifiable'}`, !ecart, ecart);
      const journal = await appel('GET', `${chemin(id)}/history`, { persona: persona.id });
      if (attendu.editable) {
        noter(`${persona.id} lit le journal de ${id}, vide`, journal.status === 200 && journal.corps?.total === 0 && Array.isArray(journal.corps?.items) && !journal.corps.items.length, `réponse : ${dire(journal)}${journal.status === 200 ? `, total ${journal.corps?.total}` : ''}`);
        continue;
      }
      noter(`${persona.id} ne lit pas le journal de ${id} (403)`, journal.status === 403, `réponse : ${dire(journal)}`);
      const valeur = valeurAutre(def, codesDe(modele, def));
      const put = await appel('PUT', chemin(id), { persona: persona.id, corps: { value: valeur ?? def.default, _version: 0 } });
      const del = await appel('DELETE', chemin(id), { persona: persona.id, corps: { _version: 0 } });
      if (put.status < 300 || del.status < 300) ecrit = true;
      noter(`${persona.id} ne peut ni modifier ${id} ni le ramener au défaut (403)`, put.status === 403 && del.status === 403, `PUT : ${dire(put)} ; DELETE : ${dire(del)}`);
      if (ecrit) { await reinitialiser(); ecrit = false; }
    }
  }

  // 2 et 3. Refus, bornes, relecture, journal, version et retour au défaut, par un persona qui peut le modifier.
  for (const id of ids) {
    const def = definitions[id];
    const codes = codesDe(modele, def);
    const auteur = personas.find((p) => ecrivain(p, id));
    if (!auteur) continue; // aucun rôle ne l'écrit : le relevé le dit au bon
    await reinitialiser();
    const ecrire = (corps) => appel('PUT', chemin(id), { persona: auteur.id, corps });
    for (const { valeur, quoi, code } of refusees(def)) {
      const r = await ecrire({ value: valeur, _version: 0 });
      noter(`${id} : ${quoi} est refusé (422, ${code})`, refusDeValeur(r, code), `réponse : ${dire(r)}${r.corps?.errors ? ` ${court(r.corps.errors.map((e) => [e.path, e.code]))}` : ''}`);
      if (r.status < 300) await reinitialiser();
    }
    const apres = item((await lire(auteur)).items, id);
    noter(`${id} : après les refus, la valeur et la version sont inchangées (${court(def.default)}, version 0)`,
      apres && court(apres.value) === court(def.default) && apres.isDefault === true && apres._version === 0, `reçu : ${court(apres && { value: apres.value, isDefault: apres.isDefault, _version: apres._version })}`);
    let version = apres?._version ?? 0;
    for (const borne of bornes(def)) {
      const r = await ecrire({ value: borne, _version: version });
      noter(`${id} : la borne ${court(borne)} est acceptée`, r.status === 200 && court(r.corps?.value) === court(borne), `réponse : ${dire(r)}`);
      if (r.status === 200) version = r.corps?._version ?? version;
    }
    await reinitialiser();

    const valeur = valeurAutre(def, codes);
    if (valeur === undefined) continue;
    const modifie = await ecrire({ value: valeur, _version: 0 });
    if (!noter(`${id} : ${auteur.id} le passe de ${court(def.default)} à ${court(valeur)} (version 1)`,
      modifie.status === 200 && court(modifie.corps?.value) === court(valeur) && modifie.corps?.isDefault === false && modifie.corps?._version === 1,
      `réponse : ${dire(modifie)}${modifie.status === 200 ? ` ${court({ value: modifie.corps.value, isDefault: modifie.corps.isDefault, _version: modifie.corps._version })}` : ''}`)) {
      await reinitialiser();
      continue;
    }
    const nonRelus = [];
    for (const persona of personas) {
      const x = item((await lire(persona)).items, id);
      if (!x || court(x.value) !== court(valeur) || x.isDefault !== false || x._version !== 1) nonRelus.push(persona.id);
    }
    noter(`${id} : la nouvelle valeur est relue par chaque persona (lisible par tout utilisateur connecté)`, !nonRelus.length, `non relue par ${nonRelus.join(', ')}`);
    const journal1 = await appel('GET', `${chemin(id)}/history`, { persona: auteur.id });
    const e1 = journal1.corps?.items?.[0];
    noter(`${id} : le journal consigne le changement (auteur ${auteur.id}, avant ${court(def.default)}, après ${court(valeur)})`,
      journal1.status === 200 && journal1.corps?.total === 1 && e1?.by?.login === (auteur.login ?? auteur.id) && court(e1?.before) === court(def.default) && court(e1?.after) === court(valeur) && e1?.reset === false && typeof e1?.at === 'string',
      `réponse : ${dire(journal1)}${journal1.status === 200 ? ` ${court(journal1.corps?.items)}` : ''}`);
    const meme = await ecrire({ value: valeur, _version: 1 });
    const journalMeme = await appel('GET', `${chemin(id)}/history`, { persona: auteur.id });
    noter(`${id} : la même valeur ne change rien (200, version 1, rien de plus au journal)`, meme.status === 200 && meme.corps?._version === 1 && journalMeme.corps?.total === 1,
      `réponse : ${dire(meme)}, version ${meme.corps?._version}, journal ${journalMeme.corps?.total}`);
    const perime = await ecrire({ value: def.default, _version: 0 });
    const perimeDel = await appel('DELETE', chemin(id), { persona: auteur.id, corps: { _version: 0 } });
    noter(`${id} : une version périmée est refusée, en modification comme en retour au défaut (409, conflict)`,
      perime.status === 409 && perime.corps?.code === 'conflict' && perimeDel.status === 409 && perimeDel.corps?.code === 'conflict', `PUT : ${dire(perime)} ; DELETE : ${dire(perimeDel)}`);
    const defaut = await appel('DELETE', chemin(id), { persona: auteur.id, corps: { _version: 1 } });
    noter(`${id} : le retour au défaut rend ${court(def.default)} (version 2)`,
      defaut.status === 200 && court(defaut.corps?.value) === court(def.default) && defaut.corps?.isDefault === true && defaut.corps?._version === 2, `réponse : ${dire(defaut)}${defaut.status === 200 ? ` ${court({ value: defaut.corps.value, isDefault: defaut.corps.isDefault, _version: defaut.corps._version })}` : ''}`);
    const journal2 = await appel('GET', `${chemin(id)}/history`, { persona: auteur.id });
    const e2 = journal2.corps?.items?.[0];
    noter(`${id} : le journal consigne le retour au défaut, le plus récent d'abord`,
      journal2.status === 200 && journal2.corps?.total === 2 && e2?.reset === true && court(e2?.before) === court(valeur) && court(e2?.after) === court(def.default) && e2?.by?.login === (auteur.login ?? auteur.id),
      `réponse : ${dire(journal2)}${journal2.status === 200 ? ` ${court(journal2.corps?.items)}` : ''}`);
    await reinitialiser();
  }

  // 4. Effet d'une valeur aux extrêmes, comparé à l'exécution de référence (seulement avec un oracle).
  if (!reference) return;
  const lieux = lieuxDEffet(modele);
  const trie = (liste) => liste.map(sansIdentifiants).map((x) => [JSON.stringify(x), x]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([, x]) => x);
  const comparer = (a, b) => (a.status !== b.status ? `statut attendu ${a.status}, reçu ${dire(b)}` : premierEcart(a.corps, b.corps));
  const lister = async (transport, persona, entite, requete = {}) => {
    const r = await transport('GET', cheminDe(entite), { persona: persona.id, requete: { page: 1, size: taille, ...requete } });
    return r.status === 200 ? { status: 200, corps: { total: r.corps?.total, items: trie(r.corps?.items ?? []) } } : { status: r.status, corps: { code: r.corps?.code } };
  };
  for (const id of ids.filter((x) => lieux[x])) {
    const def = definitions[id];
    const { conditions, transitions, filtres } = lieux[id];
    for (const { valeur, nom } of extremes(def, codesDe(modele, def))) {
      const ici = `${id} à ${court(valeur)} (${nom})`;
      await reinitialiser({ settings: { [id]: valeur } });
      await reinitialiserReference({ settings: { [id]: valeur } });
      const pose = item((await lire(personas[0] ?? { id: null })).items, id);
      noter(`${ici} : la valeur posée à la réinitialisation est relue`, pose && court(pose.value) === court(valeur) && pose.isDefault === false, `reçu : ${court(pose?.value)}`);
      for (const persona of personas) {
        for (const entite of transitions) {
          const ecart = comparer(await lister(reference, persona, entite), await lister(appel, persona, entite));
          noter(`${persona.id} : ${ici}, la liste de ${entite} et ses actions permises sont celles de l'exécution de référence`, !ecart, ecart);
        }
        for (const { ecran, regle, entite } of filtres) {
          const requete = { filter: JSON.stringify({ rule: regle }) };
          const ecart = comparer(await lister(reference, persona, entite, requete), await lister(appel, persona, entite, requete));
          noter(`${persona.id} : ${ici}, la liste de ${ecran} (filtre ${regle}) est celle de l'exécution de référence`, !ecart, ecart);
        }
        for (const ecran of conditions) {
          const route = `/api/screens/${ecran.replace(':', '/')}/conditions`;
          const entite = modele.screens[ecran]?.entity;
          // Le brouillon vide, puis chaque enregistrement que voit le persona (dix au plus), désigné par son
          // identifiant chez chacune des deux applications (les identifiants ne sont pas les mêmes) et
          // reconnu par ses valeurs.
          let ecart = comparer(await reference('POST', route, { persona: persona.id, corps: {} }), await appel('POST', route, { persona: persona.id, corps: {} }));
          if (!ecart && entite) {
            const [chezRef, chezApp] = [
              await reference('GET', cheminDe(entite), { persona: persona.id, requete: { page: 1, size: taille } }),
              await appel('GET', cheminDe(entite), { persona: persona.id, requete: { page: 1, size: taille } }),
            ];
            const parCle = (items) => new Map((items ?? []).map((x) => [JSON.stringify(sansIdentifiants(x)), x.id]));
            const [ref, app] = [parCle(chezRef.corps?.items), parCle(chezApp.corps?.items)];
            for (const [cle, idRef] of [...ref].slice(0, 10)) {
              if (!app.has(cle)) { ecart = `enregistrement absent de l'application : ${cle.slice(0, 80)}`; break; }
              ecart = comparer(await reference('POST', route, { persona: persona.id, corps: { id: idRef } }), await appel('POST', route, { persona: persona.id, corps: { id: app.get(cle) } }));
              if (ecart) break;
            }
          }
          noter(`${persona.id} : ${ici}, les conditions d'affichage de ${ecran} sont celles de l'exécution de référence`, !ecart, ecart);
        }
      }
    }
  }
  await reinitialiser();
  await reinitialiserReference();
}
