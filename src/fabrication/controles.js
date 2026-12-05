// Contrôles dérivés du modèle (docs/fabrication.md, rang 4) : des vérifications en boîte noire que
// toute application fabriquée doit passer, déduites du seul modèle résolu et jouées par l'API en mode
// essai. Elles ne remplacent pas les scénarios : elles ratissent ce qu'un analyste n'écrit pas — chaque
// case de la matrice des droits, refus compris, chaque contrainte d'attribut, chaque transition
// interdite, l'accès direct à ce qu'une liste ne montre pas.
//
// Ce qui est attendu se déduit du modèle par des règles simples, écrites une seconde fois, sans
// s'appuyer sur le moteur de référence. Un écart est donc soit un défaut de la cible, soit un défaut de
// ces règles ; dans les deux cas il mérite d'être regardé.
//
// Une seule famille fait exception, et le dit : « reference » compare ce que sert l'application à ce
// que sert l'exécution de référence sur le même modèle et le même jeu d'essai (métadonnées, listes de
// chaque persona, tâches). Elle ne se joue que si un oracle est fourni — donc pour une vraie cible.
const NIVEAUX = { none: 0, read: 1, write: 2 };
const TEXTES = new Set(['text', 'longText', 'richText', 'email', 'phone', 'url']);
const NOMBRES = new Set(['integer', 'decimal', 'amount', 'percent']);
const cheminDe = (ref) => `/api/data/${ref.replace(':', '/')}`;
const taille = 200;

/** Rôles de module d'un persona, par ses rôles applicatifs. */
export function rolesDeModule(modele, persona) {
  const roles = new Set();
  for (const r of persona.roles ?? []) for (const inclus of modele.roles[r]?.includes ?? []) roles.add(inclus);
  return [...roles];
}

/** Droits des rôles d'un persona sur une entité (ceux dont l'accès n'est pas « none »). */
function droitsSur(modele, roles, ref) {
  return roles.map((r) => modele.moduleRoles[r]?.entities?.[ref]).filter((d) => d && d.access !== 'none');
}

/** Niveau le plus élevé qu'un persona peut avoir sur un membre, tous enregistrements confondus. */
function niveauMaximal(droits, membre) {
  let n = 0;
  for (const d of droits) n = Math.max(n, NIVEAUX[d.attributes?.[membre] ?? d.access]);
  return ['none', 'read', 'write'][n];
}

/** Vrai si l'entité est la cible d'une composition d'une entité que les rôles voient (de proche en proche). */
function atteinteParComposition(modele, roles, ref, vues = new Set()) {
  for (const [parent, e] of Object.entries(modele.entities)) {
    if (vues.has(parent)) continue;
    for (const m of Object.values(e.members)) {
      if (m.kind !== 'relation' || !m.composition || m.target !== ref) continue;
      if (droitsSur(modele, roles, parent).length) return true;
      vues.add(parent);
      if (atteinteParComposition(modele, roles, parent, vues)) return true;
    }
  }
  return false;
}

const aUnCircuit = (modele, ref) => modele.workflows.some((w) => w.entity === ref && Object.keys(w.approvals ?? {}).length > 0);

// Un identifiant technique, éventuellement suivi d'un rang (tâche « <uuid>.0 »).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\.\d+)?$/i;
/** Une réponse sans ses identifiants techniques, clés triées : deux applications n'attribuent pas les mêmes. */
function sansIdentifiants(valeur) {
  if (Array.isArray(valeur)) return valeur.map(sansIdentifiants);
  if (valeur === null || typeof valeur !== 'object') return valeur;
  const copie = {};
  for (const cle of Object.keys(valeur).sort()) {
    if (cle === 'id' && typeof valeur[cle] === 'string' && UUID.test(valeur[cle])) continue;
    copie[cle] = sansIdentifiants(valeur[cle]);
  }
  return copie;
}

/** Premier écart entre ce qui est attendu et ce qui est reçu (« chemin : attendu …, reçu … »), ou null. */
export function premierEcart(attendu, recu, chemin = '') {
  const ici = chemin || 'réponse';
  const court = (v) => { const t = JSON.stringify(v) ?? 'rien'; return t.length > 80 ? `${t.slice(0, 77)}…` : t; };
  if (Array.isArray(attendu) && Array.isArray(recu)) {
    if (attendu.length !== recu.length) return `${ici} : ${attendu.length} élément(s) attendu(s), ${recu.length} reçu(s)`;
    for (let i = 0; i < attendu.length; i += 1) {
      const e = premierEcart(attendu[i], recu[i], `${chemin}[${i}]`);
      if (e) return e;
    }
    return null;
  }
  if (attendu && recu && typeof attendu === 'object' && typeof recu === 'object' && !Array.isArray(attendu) && !Array.isArray(recu)) {
    for (const cle of [...new Set([...Object.keys(attendu), ...Object.keys(recu)])].sort()) {
      const suite = chemin ? `${chemin}.${cle}` : cle;
      if (!Object.hasOwn(recu, cle)) return `${suite} : attendu ${court(attendu[cle])}, absent`;
      if (!Object.hasOwn(attendu, cle)) return `${suite} : inattendu (${court(recu[cle])})`;
      const e = premierEcart(attendu[cle], recu[cle], suite);
      if (e) return e;
    }
    return null;
  }
  return Object.is(attendu, recu) ? null : `${ici} : attendu ${court(attendu)}, reçu ${court(recu)}`;
}

/**
 * Joue les contrôles dérivés du modèle.
 * @param {{ modele: object, essai: object, transport: Function, oracle?: Function, familles?: string[] }} options
 *   transport : celui de l'exécuteur de scénarios ((méthode, chemin, { requete, corps, persona }) → { status, corps }) ;
 *   oracle : le même transport vers l'exécution de référence du même modèle (famille « reference »).
 * @returns {Promise<{ ok: boolean, total: number, reussis: number, familles: object, controles: object[] }>}
 */
export async function jouerControles({ modele, essai, transport, oracle = null, familles = null }) {
  const controles = [];
  const personas = Object.entries(essai.personas ?? {}).map(([id, p]) => ({ id, ...p, roles: p.roles ?? [], module: rolesDeModule(modele, p) }));
  const entites = Object.keys(modele.entities);
  const voulue = (f) => !familles || familles.includes(f);

  const noter = (famille, description, ok, detail = null) => {
    controles.push({ famille, description, ok: Boolean(ok), ...(ok || detail === null ? {} : { detail }) });
    return Boolean(ok);
  };
  const vers = (t) => async (methode, chemin, options) => {
    try {
      return await t(methode, chemin, options);
    } catch (e) {
      return { status: 0, corps: { code: 'injoignable', detail: e.message } };
    }
  };
  const appel = vers(transport);
  const dire = (r) => `${r.status}${r.corps?.code ? ` ${r.corps.code}` : ''}${r.corps?.detail ? ` — ${r.corps.detail}` : ''}`;
  const reinitialiser = async () => {
    const r = await appel('POST', '/api/essai/reinitialiser', { corps: {} });
    if (r.status >= 400 || r.status === 0) throw new Error(`réinitialisation du jeu d'essai impossible : ${dire(r)}`);
  };
  /** Tous les enregistrements d'une entité que voit un persona (null s'il n'y a pas accès). */
  const lister = async (persona, ref, par = appel) => {
    const items = [];
    for (let page = 1; page <= 25; page += 1) {
      const r = await par('GET', cheminDe(ref), { persona: persona.id, requete: { page, size: taille } });
      if (r.status !== 200) return null;
      items.push(...(r.corps.items ?? []));
      if (items.length >= (r.corps.total ?? 0) || !(r.corps.items ?? []).length) break;
    }
    return items;
  };

  // ------------------------------------------------------------------ accès anonyme
  if (voulue('anonyme')) {
    await reinitialiser();
    const chemins = ['/api/meta/session', '/api/meta/app', '/api/tasks', '/api/notifications', ...entites.map(cheminDe)];
    for (const chemin of chemins) {
      const r = await appel('GET', chemin, {});
      noter('anonyme', `sans authentification, GET ${chemin} est refusé (401)`, r.status === 401, `réponse : ${dire(r)}`);
    }
    const r = await appel('GET', '/api/meta/public', {});
    noter('anonyme', 'GET /api/meta/public répond sans authentification', r.status === 200, `réponse : ${dire(r)}`);
  }

  // ------------------------------------------------------------------ matrice des droits par entité
  if (voulue('droits')) {
    await reinitialiser();
    for (const persona of personas) {
      const meta = await appel('GET', '/api/meta/app', { persona: persona.id });
      noter('droits', `${persona.id} : les métadonnées de l'application sont servies`, meta.status === 200, `réponse : ${dire(meta)}`);
      for (const ref of entites) {
        const droits = droitsSur(modele, persona.module, ref);
        const e = modele.entities[ref];
        const servie = meta.corps?.entities?.[ref];
        // Une entité de composition se sert avec son parent, même sans droit propre (docs/contrat-api.md).
        const parComposition = !droits.length && atteinteParComposition(modele, persona.module, ref);
        const attendue = droits.length > 0 || parComposition;
        noter('droits', `${persona.id} : ${ref} ${attendue ? 'figure' : 'ne figure pas'} dans les métadonnées${parComposition ? ' (lignes d\'une composition)' : ''}`, Boolean(servie) === attendue);

        const liste = await appel('GET', cheminDe(ref), { persona: persona.id, requete: { size: 5 } });
        if (!droits.length) {
          noter('droits', `${persona.id} ne peut pas lister ${ref} (403)`, liste.status === 403, `réponse : ${dire(liste)}`);
        } else if (noter('droits', `${persona.id} peut lister ${ref}`, liste.status === 200, `réponse : ${dire(liste)}`)) {
          for (const [nom, m] of Object.entries(e.members)) {
            if (m.hidden) continue;
            const niveau = niveauMaximal(droits, nom);
            if (servie) {
              const sert = servie.members?.[nom];
              noter('droits', `${persona.id} : ${ref}.${nom} est ${niveau === 'none' ? 'absent des' : 'présent dans les'} métadonnées`, niveau === 'none' ? !sert : Boolean(sert));
              const modifiable = niveau === 'write' && !m.readOnly && !m.state && !(m.kind === 'attribute' && m.computed);
              if (sert) noter('droits', `${persona.id} : ${ref}.${nom} est annoncé en ${modifiable ? 'écriture' : 'lecture seule'}`, sert.access === (modifiable ? 'write' : 'read'), `annoncé : ${sert.access}`);
            }
            // Un approbateur voit en lecture tout l'enregistrement qu'il doit juger : l'absence ne se vérifie pas là.
            if (niveau === 'none' && !aUnCircuit(modele, ref)) {
              const fuite = (liste.corps.items ?? []).find((x) => Object.hasOwn(x, nom));
              noter('droits', `${persona.id} ne reçoit jamais ${ref}.${nom}`, !fuite, `présent dans l'enregistrement ${fuite?.id}`);
            }
          }
        }

        const peutCreer = droits.some((d) => d.create);
        const defauts = await appel('GET', `${cheminDe(ref)}/defaults`, { persona: persona.id });
        noter('droits', `${persona.id} ${peutCreer ? 'obtient' : 'n\'obtient pas'} les valeurs par défaut de ${ref}`, peutCreer ? defauts.status === 200 : defauts.status === 403, `réponse : ${dire(defauts)}`);
        // Une création vide : le droit se juge avant la validation.
        const creation = await appel('POST', cheminDe(ref), { persona: persona.id, corps: {} });
        if (peutCreer) noter('droits', `${persona.id} a le droit de créer ${ref} (la création vide n'est refusée que par la validation)`, [201, 422].includes(creation.status), `réponse : ${dire(creation)}`);
        else noter('droits', `${persona.id} ne peut pas créer ${ref} (403)`, creation.status === 403, `réponse : ${dire(creation)}`);
        if (creation.status >= 200 && creation.status < 300) await reinitialiser();
      }
    }
  }

  // ------------------------------------------------------------------ accès direct à ce qu'on ne voit pas
  if (voulue('cloisonnement')) {
    await reinitialiser();
    for (const ref of entites) {
      const vus = new Map();
      for (const persona of personas) vus.set(persona.id, await lister(persona, ref));
      const tous = new Map();
      for (const items of vus.values()) for (const x of items ?? []) tous.set(x.id, x);
      for (const persona of personas) {
        const siens = vus.get(persona.id);
        const sansAcces = siens === null;
        const invisibles = [...tous.keys()].filter((id) => sansAcces || !siens.some((x) => x.id === id)).slice(0, 3);
        const attendu = sansAcces ? 403 : 404;
        for (const id of invisibles) {
          const transition = modele.workflows.find((w) => w.entity === ref)?.transitions[0]?.id;
          const essais = [
            ['GET', `${cheminDe(ref)}/${id}`, null, 'lire'],
            ['PATCH', `${cheminDe(ref)}/${id}`, {}, 'modifier'],
            ...(transition ? [['POST', `${cheminDe(ref)}/${id}/transitions/${transition}`, {}, `déclencher « ${transition} » sur`]] : []),
            ['DELETE', `${cheminDe(ref)}/${id}`, null, 'supprimer'],
          ];
          let ecrit = false;
          for (const [methode, chemin, corps, verbe] of essais) {
            const r = await appel(methode, chemin, { persona: persona.id, corps });
            noter('cloisonnement', `${persona.id} ne peut pas ${verbe} un enregistrement de ${ref} qu'il ne voit pas (${attendu})`, r.status === attendu, `enregistrement ${tous.get(id)?._display ?? id} — réponse : ${dire(r)}`);
            if (r.status >= 200 && r.status < 300 && methode !== 'GET') ecrit = true;
          }
          // Une écriture passée à tort a changé les données : on repart du jeu d'essai, et les identifiants relevés ne valent plus.
          if (ecrit) { await reinitialiser(); break; }
        }
      }
    }
  }

  // ------------------------------------------------------------------ transitions
  if (voulue('transitions')) {
    for (const w of modele.workflows) {
      await reinitialiser();
      const ref = w.entity;
      for (const persona of personas) {
        const items = await lister(persona, ref);
        if (!items) continue;
        const parEtat = new Map();
        for (const x of items) {
          const etat = x[w.stateField];
          if (!parEtat.has(etat)) parEtat.set(etat, []);
          if (parEtat.get(etat).length < 2) parEtat.get(etat).push(x);
        }
        let ecrit = false;
        for (const [etat, enregistrements] of parEtat) {
          for (const x of enregistrements) {
            if (ecrit) break;
            const nom = x._display ?? x.id;
            const permises = x._allowed?.transitions ?? [];
            const hors = permises.filter((id) => !w.transitions.some((t) => t.id === id && t.from.includes(etat)));
            // Plusieurs workflows peuvent porter sur l'entité : seules les transitions de celui-ci sont jugées.
            const horsDeCeWorkflow = hors.filter((id) => w.transitions.some((t) => t.id === id));
            noter('transitions', `${persona.id} : les transitions annoncées pour « ${nom} » (${etat}) partent bien de cet état`, horsDeCeWorkflow.length === 0, `annoncées à tort : ${horsDeCeWorkflow.join(', ')}`);
            for (const t of w.transitions) {
              if (permises.includes(t.id)) continue;
              const r = await appel('POST', `${cheminDe(ref)}/${x.id}/transitions/${t.id}`, { persona: persona.id, corps: { _version: x._version } });
              const depuisCetEtat = t.from.includes(etat);
              const attendus = depuisCetEtat ? [403, 409] : [409];
              noter('transitions', `${persona.id} ne peut pas déclencher « ${t.id} » sur « ${nom} » (${etat})${depuisCetEtat ? '' : ' : la transition ne part pas de cet état'}`, attendus.includes(r.status), `réponse : ${dire(r)}`);
              // Le motif annoncé (_allowed.unavailable) correspond au refus obtenu.
              const motif = x._allowed?.unavailable?.[t.id];
              const statutDuMotif = { state: 409, condition: 409, approval: 403, forbidden: 403 }[motif?.code];
              noter('transitions', `${persona.id} : le motif annoncé pour « ${t.id} » sur « ${nom} » (${motif?.code ?? 'aucun'}) correspond au refus`,
                Boolean(motif?.message) && statutDuMotif === r.status && (motif.code !== 'state' || !depuisCetEtat), `motif : ${JSON.stringify(motif ?? null)}, réponse : ${dire(r)}`);
              if (r.status >= 200 && r.status < 300) { ecrit = true; break; }
            }
            if (ecrit) break;
            // L'état ne se change que par une transition.
            const autre = [...new Set(w.transitions.flatMap((t) => [...t.from, t.to]))].find((s) => s !== etat);
            if (autre !== undefined) {
              const r = await appel('PATCH', `${cheminDe(ref)}/${x.id}`, { persona: persona.id, corps: { [w.stateField]: autre, _version: x._version } });
              noter('transitions', `${persona.id} ne peut pas changer l'état de « ${nom} » sans transition`, [403, 409].includes(r.status), `réponse : ${dire(r)}`);
              if (r.status >= 200 && r.status < 300) ecrit = true;
            }
          }
          if (ecrit) break;
        }
        if (ecrit) await reinitialiser();
      }
    }
  }

  // ------------------------------------------------------------------ contraintes des attributs
  if (voulue('validation')) {
    await reinitialiser();
    for (const ref of entites) {
      const e = modele.entities[ref];
      const persona = personas.find((p) => droitsSur(modele, p.module, ref).some((d) => d.create));
      if (!persona) continue;
      const droits = droitsSur(modele, persona.module, ref);
      const saisissable = (nom, m) => !m.hidden && !m.readOnly && !m.state && !(m.kind === 'attribute' && m.computed) && niveauMaximal(droits, nom) === 'write';
      const fautes = [];
      for (const [nom, m] of Object.entries(e.members)) {
        if (!saisissable(nom, m) || m.kind !== 'attribute') continue;
        if (TEXTES.has(m.type) && m.maxLength) fautes.push([nom, 'x'.repeat(m.maxLength + 1), 'maxLength', `plus de ${m.maxLength} caractères`]);
        if (NOMBRES.has(m.type)) {
          fautes.push([nom, 'douze', 'format', 'un texte à la place d\'un nombre']);
          if (typeof m.min === 'number') fautes.push([nom, m.min - 1, 'min', `en dessous de ${m.min}`]);
          if (typeof m.max === 'number') fautes.push([nom, m.max + 1, 'max', `au-dessus de ${m.max}`]);
          if (m.type === 'integer') fautes.push([nom, 1.5, 'format', 'un nombre à virgule à la place d\'un entier']);
        }
        if (m.type === 'boolean') fautes.push([nom, 'oui', 'format', 'un texte à la place d\'un booléen']);
        if (m.type === 'date') fautes.push([nom, '2027-02-30', 'format', 'une date qui n\'existe pas']);
        if (m.type === 'datetime') fautes.push([nom, 'demain matin', 'format', 'un texte à la place d\'une date et heure']);
        if (m.type === 'time') fautes.push([nom, '25:99', 'format', 'une heure qui n\'existe pas']);
        if (m.type === 'enum') fautes.push([nom, '__VALEUR_INCONNUE__', 'format', 'une valeur hors de l\'énumération']);
        if (m.type === 'email') fautes.push([nom, 'pas-une-adresse', 'format', 'une adresse électronique mal formée']);
        if (m.type === 'url') fautes.push([nom, 'pas une adresse', 'format', 'une adresse web mal formée']);
      }
      for (const [nom, valeur, code, quoi] of fautes) {
        const r = await appel('POST', cheminDe(ref), { persona: persona.id, corps: { [nom]: valeur } });
        const trouvee = r.status === 422 && (r.corps?.errors ?? []).some((x) => x.path === nom && x.code === code);
        noter('validation', `${ref}.${nom} : ${quoi} est refusé (422, ${code})`, trouvee, `réponse : ${dire(r)}${r.status === 422 ? ` — erreurs : ${JSON.stringify((r.corps.errors ?? []).map((x) => `${x.path}:${x.code}`))}` : ''}`);
        if (r.status >= 200 && r.status < 300) await reinitialiser();
      }
      // Création vide : chaque membre obligatoire, saisissable et sans valeur par défaut est réclamé.
      const obligatoires = Object.entries(e.members).filter(([nom, m]) => m.required && m.default === undefined && saisissable(nom, m)).map(([nom]) => nom);
      if (obligatoires.length) {
        const r = await appel('POST', cheminDe(ref), { persona: persona.id, corps: {} });
        const reclames = new Set((r.corps?.errors ?? []).filter((x) => x.code === 'required').map((x) => x.path));
        const oublies = obligatoires.filter((nom) => !reclames.has(nom));
        noter('validation', `${ref} : une création vide réclame tous les membres obligatoires (${obligatoires.join(', ')})`, r.status === 422 && oublies.length === 0, `réponse : ${dire(r)}${oublies.length ? ` — non réclamés : ${oublies.join(', ')}` : ''}`);
        if (r.status >= 200 && r.status < 300) await reinitialiser();
      }
    }
  }

  // ------------------------------------------------------------------ mêmes réponses que l'exécution de référence
  if (oracle && voulue('reference')) {
    const reference = vers(oracle);
    await reinitialiser();
    const r0 = await reference('POST', '/api/essai/reinitialiser', { corps: {} });
    if (r0.status >= 400 || r0.status === 0) throw new Error(`réinitialisation de l'exécution de référence impossible : ${dire(r0)}`);
    const [h1, h2] = [await reference('GET', '/api/essai/horloge'), await appel('GET', '/api/essai/horloge')];
    const ecartHorloge = h1.status !== h2.status ? `statut attendu ${h1.status}, reçu ${dire(h2)}` : premierEcart(h1.corps, h2.corps);
    noter('reference', 'GET /api/essai/horloge répond comme l\'exécution de référence', !ecartHorloge, ecartHorloge);
    const trie = (liste) => liste.map(sansIdentifiants).map((x) => [JSON.stringify(x), x]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([, x]) => x);
    for (const persona of personas) {
      // Les métadonnées pilotent le client : elles se comparent telles quelles, ordre compris.
      for (const chemin of ['/api/meta/session', '/api/meta/app']) {
        const [attendu, recu] = [await reference('GET', chemin, { persona: persona.id }), await appel('GET', chemin, { persona: persona.id })];
        const ecart = attendu.status !== recu.status ? `statut attendu ${attendu.status}, reçu ${dire(recu)}`
          : chemin.endsWith('session') ? premierEcart(sansIdentifiants(attendu.corps), sansIdentifiants(recu.corps)) : premierEcart(attendu.corps, recu.corps);
        noter('reference', `${persona.id} : GET ${chemin} répond comme l'exécution de référence`, !ecart, ecart);
      }
      // Les listes : mêmes enregistrements, mêmes valeurs, mêmes actions permises (l'ordre par défaut n'est pas comparé).
      for (const ref of entites) {
        const [attendus, recus] = [await lister(persona, ref, reference), await lister(persona, ref)];
        if (attendus === null || recus === null) {
          noter('reference', `${persona.id} : ${ref} est ${attendus === null ? 'refusée' : 'servie'}, comme par l'exécution de référence`, (attendus === null) === (recus === null));
          continue;
        }
        const [a, b] = [trie(attendus), trie(recus)];
        const ecart = a.length !== b.length
          ? `${a.length} enregistrement(s) attendu(s), ${b.length} reçu(s)${b.length > a.length ? ` — en trop, par exemple : ${b.find((x) => !a.some((y) => JSON.stringify(y) === JSON.stringify(x)))?._display ?? '?'}` : ''}`
          : a.map((x, i) => premierEcart(x, b[i], `« ${x._display ?? i} »`)).find(Boolean);
        noter('reference', `${persona.id} : la liste de ${ref} est celle de l'exécution de référence`, !ecart, ecart);
      }
      const [attendues, recues] = [await reference('GET', '/api/tasks', { persona: persona.id }), await appel('GET', '/api/tasks', { persona: persona.id })];
      const ecart = attendues.status !== recues.status ? `statut attendu ${attendues.status}, reçu ${dire(recues)}`
        : premierEcart(trie(attendues.corps?.items ?? []), trie(recues.corps?.items ?? []), 'tâches');
      noter('reference', `${persona.id} : ses tâches sont celles de l'exécution de référence`, !ecart, ecart);
    }
  }

  await reinitialiser();
  const parFamille = {};
  for (const c of controles) {
    parFamille[c.famille] ??= { total: 0, reussis: 0 };
    parFamille[c.famille].total += 1;
    if (c.ok) parFamille[c.famille].reussis += 1;
  }
  const reussis = controles.filter((c) => c.ok).length;
  return { ok: reussis === controles.length, total: controles.length, reussis, familles: parFamille, controles };
}

export const FAMILLES = {
  anonyme: 'Rien n\'est servi sans authentification',
  droits: 'Matrice des droits : chaque persona, chaque entité, chaque attribut, refus compris',
  cloisonnement: 'Accès direct refusé à ce qu\'une liste ne montre pas',
  transitions: 'Transitions interdites refusées, avec le motif annoncé ; l\'état ne change que par une transition',
  validation: 'Contraintes des attributs et membres obligatoires',
  reference: 'Mêmes métadonnées, mêmes listes et mêmes tâches que l\'exécution de référence',
};

/** Compte rendu lisible des contrôles : les échecs en détail, le reste en chiffres. */
export function rapportControles(bilan) {
  const lignes = [];
  for (const [famille, titre] of Object.entries(FAMILLES)) {
    const f = bilan.familles[famille];
    if (!f) continue;
    lignes.push(`${f.reussis === f.total ? '✔' : '✘'} ${titre} : ${f.reussis}/${f.total}`);
    for (const c of bilan.controles.filter((x) => x.famille === famille && !x.ok)) lignes.push(`    ${c.description}${c.detail ? ` — ${c.detail}` : ''}`);
  }
  lignes.push('');
  lignes.push(`${bilan.total} contrôle(s) dérivé(s) du modèle : ${bilan.reussis} réussi(s), ${bilan.total - bilan.reussis} en échec`);
  return lignes.join('\n');
}
