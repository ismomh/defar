// Exécuteur de scénarios (docs/scenarios.md). Il ne parle qu'à l'API du contrat et à son mode essai,
// par une fonction de transport : en direct avec le moteur de référence (transportLocal), ou en HTTP
// avec n'importe quelle application fabriquée (transportHttp). Mêmes scénarios, même verdict.
import { lireHeure, lireInstant } from '../operateurs.js';
import { estObjet } from './commun.js';
import { composantParId } from '../agregats.js';
import { vueDeLEcran } from '../vues.js';
import { lirePeriode, requeteCalendrier, ordonnerLignes, valeurDuChemin } from '../calendrier.js';

/** Transport direct : appelle le routeur du moteur de référence. */
export const transportLocal = (api) => async (methode, chemin, { requete = {}, corps = null, persona = null } = {}) => (
  api.traiter({ methode, chemin, requete, corps, identifiant: persona })
);

/** Transport HTTP : une application en mode essai, authentification Basic au nom du persona. */
export const transportHttp = (base) => async (methode, chemin, { requete = {}, corps = null, persona = null, multipart = false } = {}) => {
  const url = new URL(chemin, base);
  for (const [nom, valeur] of Object.entries(requete)) if (valeur !== undefined && valeur !== null) url.searchParams.set(nom, String(valeur));
  const entetes = { accept: 'application/json' };
  if (persona) entetes.authorization = `Basic ${Buffer.from(`${persona}:${persona}`).toString('base64')}`;
  let envoi;
  if (corps !== null && multipart) {
    // Dépôt d'un fichier (étape import) : { name, contentType, content (base64), ...champs } → multipart/form-data,
    // champ file et champs texte ; le transport direct passe le même objet tel quel (serveur.js, lireMultipart).
    const { name, contentType, content, ...champs } = corps;
    envoi = new FormData();
    envoi.set('file', new Blob([Buffer.from(content, 'base64')], { type: contentType ?? 'application/octet-stream' }), name ?? 'fichier');
    for (const [nom, valeur] of Object.entries(champs)) if (valeur !== undefined && valeur !== null) envoi.set(nom, String(valeur));
  } else if (corps !== null) {
    entetes['content-type'] = 'application/json';
    envoi = JSON.stringify(corps);
  }
  const reponse = await fetch(url, { method: methode, headers: entetes, body: envoi });
  // Un contenu binaire servi (PDF d'un document, fichier déposé) est rendu comme par transportLocal : ses octets en
  // base64 et son type (famille « documents » des contrôles dérivés).
  const type = (reponse.headers.get('content-type') ?? '').split(';')[0].trim();
  if (reponse.ok && type && !/json$/.test(type) && !type.startsWith('text/')) {
    return { status: reponse.status, corps: Buffer.from(await reponse.arrayBuffer()).toString('base64'), type };
  }
  const texte = await reponse.text();
  let lu = null;
  try {
    lu = texte === '' ? null : JSON.parse(texte);
  } catch {
    lu = { code: 'internal', detail: texte.slice(0, 500), errors: [] };
  }
  return { status: reponse.status, corps: lu };
};

const estRef = (v) => estObjet(v) && typeof v.ref === 'string' && Object.keys(v).length === 1;
const cheminDe = (ref) => `/api/data/${ref.replace(':', '/')}`;
const ecrire = (v) => JSON.stringify(v);

/** Motifs d'un refus : code du problème, codes de ses erreurs, règles en cause (avec et sans module). */
function motifs(probleme) {
  const erreurs = Array.isArray(probleme?.errors) ? probleme.errors : [];
  return [...new Set([probleme?.code, ...erreurs.map((e) => e.code), ...erreurs.flatMap((e) => (e.rule ? [e.rule, e.rule.split(':').pop()] : []))].filter(Boolean))];
}

function decrireRefus(probleme) {
  const erreurs = (probleme?.errors ?? []).map((e) => e.message).filter(Boolean);
  return `${probleme?.code ?? 'erreur'} — ${probleme?.detail ?? ''}${erreurs.length > 1 ? ` (${erreurs.join(' ; ')})` : ''}`;
}

/** Le corps observé contient-il le corps attendu ? Objets par inclusion des clés, à toute profondeur ; le reste par égalité JSON. */
function inclus(attendu, observe) {
  if (estObjet(attendu)) return estObjet(observe) && Object.entries(attendu).every(([k, v]) => Object.hasOwn(observe, k) && inclus(v, observe[k]));
  if (Array.isArray(attendu)) return Array.isArray(observe) && attendu.length === observe.length && attendu.every((v, i) => inclus(v, observe[i]));
  return ecrire(attendu ?? null) === ecrire(observe ?? null);
}

/** Une tentative observée répond-elle à la tentative attendue ? Seuls les champs cités comptent ; le service avec ou sans module. */
function tentativeConvient(a, o) {
  const service = a.service === undefined || o.service === a.service || (!a.service.includes(':') && o.service.split(':').pop() === a.service);
  return service
    && (a.operation === undefined || o.operation === a.operation)
    && (a.body === undefined || inclus(a.body, o.body))
    && (a.status === undefined || (a.status ?? null) === (o.status ?? null))
    && (a.timeout === undefined || a.timeout === Boolean(o.timeout))
    && (a.outcome === undefined || a.outcome === o.outcome);
}

/**
 * Tentatives attendues et observées en correspondance exacte (chaque attendue avec une observée distincte,
 * aucune observée de reste) : recherche d'un couplage, les tentatives attendues pouvant se recouvrir.
 */
function couplage(attendues, observees) {
  if (attendues.length !== observees.length) return false;
  const prises = new Array(observees.length).fill(false);
  const placer = (i) => {
    if (i === attendues.length) return true;
    for (let j = 0; j < observees.length; j += 1) {
      if (prises[j] || !tentativeConvient(attendues[i], observees[j])) continue;
      prises[j] = true;
      if (placer(i + 1)) return true;
      prises[j] = false;
    }
    return false;
  };
  return placer(0);
}

const decrireTentative = (t) => `${t.service ?? '?'} ${t.operation ?? '?'}${t.status !== undefined ? ` ${t.status}` : ''}${t.timeout ? ' délai dépassé' : ''}${t.outcome ? ` (${t.outcome})` : ''}`;

/** Texte JSON aux clés triées : égalité profonde de deux valeurs. */
const ecrireTrie = (v) => JSON.stringify(v ?? null, (_, x) => (estObjet(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));

/** Multiensembles égaux ? (comparaison de listes sans tenir compte de l'ordre) */
function memesElements(a, b) {
  const [x, y] = [a.map(ecrire).sort(), b.map(ecrire).sort()];
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

/** Persona de chaque identifiant de connexion du jeu d'essai. */
const personasDe = (essai) => new Map(Object.entries(essai.personas ?? {}).map(([id, p]) => [p.login ?? id, id]));

/**
 * Joue des scénarios.
 * @param {{ modele: object, essai: object, transport: Function, scenarios?: object[], historique?: boolean, courriels?: boolean }} options
 *   modele, essai : résultat de resoudreProjet ; transport : (méthode, chemin, { requete, corps, persona }) → { status, corps } ;
 *   scenarios : ceux à jouer (par défaut, tous ceux du jeu d'essai) ; historique : faux pour une cible qui ne
 *   sert pas encore l'historique (contrat des cibles, historique) : ses constats history ne sont pas rejoués,
 *   et le bilan les compte (historiqueNonRejoue) ; courriels : faux pour une cible qui n'envoie pas encore les
 *   courriels (contrat des cibles, courriels) : ses constats emailed ne sont pas rejoués, et le bilan les compte
 *   (courrielsNonRejoues) ; apres : (scenario, { noms, appel }) → valeur, appelée à la fin d'un
 *   scénario réussi, avant le suivant (instances nommées par ses étapes, transport) : sa valeur est rendue dans
 *   le résultat du scénario (apres). L'approbation d'un document y lit le rendu de l'enregistrement nommé
 *   (docs/conception-documents.md, décision 9).
 *   detail : chaque étape jouée rend aussi ses attentes une à une (attentes), son refus (refus) et ce que l'application
 *   a constaté (constats) : voir docs/scenarios.md, « Compte rendu détaillé ». Le verdict et les messages sont les mêmes ;
 *   seules des lectures s'ajoutent.
 *   mettreAJour : (instant) → { modele, essai, transport, entiteDe }, joue l'étape { update: true } d'un scénario de mise à
 *   jour (src/mise-a-jour/scenarios.js) : la suite se joue sur la nouvelle version, dont entiteDe rend le nom d'une
 *   entité. Un seul scénario par appel, puisque l'application change en route.
 * @returns {Promise<{ ok: boolean, total: number, reussis: number, resultats: object[], historiqueNonRejoue: number, courrielsNonRejoues: number }>}
 */
export async function jouerScenarios({ modele, essai, transport, scenarios = essai.scenarios, historique = true, courriels = true, apres = null, ressources = null, detail = false, mettreAJour = null }) {
  let historiqueNonRejoue = 0;
  let courrielsNonRejoues = 0;
  let fuseau = modele.app.locale?.timezone ?? 'UTC';
  let personaDe = personasDe(essai);
  // Le journal des appels n'est lu que pour un modèle qui déclare des services : une cible sans appels
  // sortants n'a pas à servir /api/essai/appels.
  let avecAppels = Object.keys(modele.services ?? {}).length > 0;

  // Le journal des courriels n'est lu que pour un scénario qui en constate : les autres jouent contre toute cible.
  const constateDesCourriels = (scenario) => courriels && scenario.steps.some((e) => e.expect?.emailed !== undefined);

  async function jouer(scenario) {
    const noms = new Map();
    const reperes = { evenements: 0, notifications: 0, echecs: 0, ...(avecAppels ? { appels: 0 } : {}), ...(constateDesCourriels(scenario) ? { courriels: 0 } : {}) };
    const etapes = [];

    const appel = (methode, chemin, options) => transport(methode, chemin, options);
    const exiger = async (methode, chemin, options, quoi) => {
      const r = await appel(methode, chemin, options);
      if (r.status >= 400) throw new Error(`${quoi} : ${decrireRefus(r.corps)}`);
      return r.corps;
    };
    /** Éléments apparus dans un journal du mode essai depuis le dernier relevé. */
    const nouveaux = async (journal) => {
      const lu = await exiger('GET', `/api/essai/${journal}`, { requete: { depuis: reperes[journal] } }, `lecture du journal ${journal}`);
      reperes[journal] = lu.total;
      return lu.items;
    };

    /** Instance désignée par un nom du scénario, ou par une entité et une clé métier. */
    const cible = async (designation) => {
      if (typeof designation === 'string') {
        if (!noms.has(designation)) throw new Error(`« ${designation} » ne désigne aucune instance du scénario`);
        return noms.get(designation);
      }
      const r = await exiger('POST', '/api/essai/resoudre', { corps: designation }, `« ${designation.key} » (${designation.entity})`);
      return { entity: designation.entity, id: r.id };
    };
    const lien = async (ref, valeur) => {
      if (valeur === null) return null;
      if (estRef(valeur)) return (await cible(valeur.ref)).id;
      return (await cible({ entity: ref, key: valeur })).id;
    };
    /** Valeurs d'un scénario (relations par clé métier ou { ref }) → valeurs de l'API (identifiants). */
    const valeursPour = async (ref, valeurs = {}) => {
      const e = modele.entities[ref];
      const sortie = {};
      for (const [nom, v] of Object.entries(valeurs)) {
        const m = e?.members[nom];
        if (!m) throw new Error(`« ${nom} » n'est pas un attribut de ${ref}`);
        if (m.kind !== 'relation') sortie[nom] = v;
        else if (m.composition) sortie[nom] = await Promise.all((v ?? []).map((ligne) => valeursPour(m.target, Object.fromEntries(Object.entries(ligne).filter(([k]) => k !== '_ref')))));
        else if (Array.isArray(v)) sortie[nom] = await Promise.all(v.map((x) => lien(m.target, x)));
        else sortie[nom] = await lien(m.target, v);
      }
      return sortie;
    };

    /** La valeur observée est-elle celle qu'on attend ? Une relation se compare par sa clé métier ou { ref }. */
    const conforme = (attendu, observe) => {
      if (estRef(attendu)) return estObjet(observe) && observe.id === noms.get(attendu.ref)?.id;
      if (estObjet(observe) && Object.hasOwn(observe, 'key') && Object.hasOwn(observe, 'id')) {
        // Clé métier comparée sous sa forme écrite (5 et « 5 » désignent la même ligne d'une clé entière)
        return attendu !== null && attendu !== undefined && !estObjet(attendu) && String(observe.key ?? observe.id) === String(attendu);
      }
      if (Array.isArray(attendu)) return Array.isArray(observe) && attendu.length === observe.length && attendu.every((a, i) => conforme(a, observe[i]));
      if (typeof attendu === 'string' && typeof observe === 'string' && attendu !== observe) {
        const instants = [lireInstant(attendu, fuseau), lireInstant(observe, fuseau)];
        if (instants[0] !== null) return instants[0] === instants[1];
        const heures = [lireHeure(attendu), lireHeure(observe)];
        return heures[0] !== null && heures[0] === heures[1];
      }
      return (attendu ?? null) === (observe ?? null);
    };

    /**
     * Constat history (docs/scenarios.md, « Historique ») : entrées attendues dans l'ordre, en même nombre
     * (liste) ou en suffixe ({ last: [...] }) ; chaque entrée ne compare que les champs qu'elle cite. by s'écrit
     * { persona } ou { system: true } ; une valeur qui désigne un enregistrement lié, par sa clé métier ou { ref }.
     */
    const comparerHistorique = (attendu, journal) => {
      if (!Array.isArray(journal)) return ["history : l'application ne sert pas l'historique de l'instance"];
      const suffixe = !Array.isArray(attendu);
      const attendues = suffixe ? attendu.last : attendu;
      const resume = (e) => [e.kind, e.transition ?? e.step ?? e.stepLabel ?? e.circuit, e.outcome].filter(Boolean).join(' ');
      const lister = (l) => l.map(resume).join(', ') || 'aucune';
      if (suffixe ? journal.length < attendues.length : journal.length !== attendues.length) {
        return [`history : ${attendues.length} entrée(s) attendue(s)${suffixe ? ' en dernier' : ''}, ${journal.length} observée(s) : ${lister(journal)}`];
      }
      const observees = journal.slice(journal.length - attendues.length);
      const erreursHistorique = [];
      attendues.forEach((a, i) => {
        const o = observees[i];
        const rang = journal.length - attendues.length + i + 1;
        for (const [champ, v] of Object.entries(a)) {
          let egal;
          let montre = o[champ];
          if (champ === 'by') {
            const persona = o.by?.login === null || o.by?.login === undefined ? null : personaDe.get(o.by.login) ?? o.by.login;
            egal = v.system === true ? o.by?.login === null : persona === v.persona;
            montre = persona === null ? { system: true } : { persona };
          } else if (champ === 'onBehalfOf') {
            const persona = o.onBehalfOf ? personaDe.get(o.onBehalfOf.login) ?? o.onBehalfOf.login : null;
            egal = persona === (v?.persona ?? null);
            montre = persona === null ? null : { persona };
          } else if (champ === 'roles') {
            montre = (o.roles ?? []).map((r) => r.name);
            egal = ecrire([...v].sort()) === ecrire([...montre].sort());
          } else if (champ === 'values') {
            egal = estObjet(o.values) && Object.entries(v).every(([nom, x]) => Object.hasOwn(o.values, nom) && conforme(x, o.values[nom]));
          } else egal = conforme(v, o[champ]);
          if (!egal) erreursHistorique.push(`history, entrée ${rang} (${resume(o)}) : ${champ} attendu ${ecrire(v)}, obtenu ${ecrire(montre ?? null)}`);
        }
      });
      return erreursHistorique;
    };

    /**
     * Constat changes (docs/scenarios.md, « Journal des modifications ») : entrées de l'enregistrement et de ceux qu'il
     * contient, comme history. values : { attribut: { before, after } | { concealed: true } }, les seuls attributs cités.
     */
    const comparerModifications = (attendu, journal, refObservee) => {
      if (!Array.isArray(journal)) return ["changes : l'application ne sert pas le journal des modifications de l'instance"];
      const suffixe = !Array.isArray(attendu);
      const attendues = suffixe ? attendu.last : attendu;
      const resume = (e) => [e.kind, e.entity !== refObservee && e.entity, e.transition].filter(Boolean).join(' ');
      if (suffixe ? journal.length < attendues.length : journal.length !== attendues.length) {
        return [`changes : ${attendues.length} entrée(s) attendue(s)${suffixe ? ' en dernier' : ''}, ${journal.length} observée(s) : ${journal.map(resume).join(', ') || 'aucune'}`];
      }
      const ecarts = [];
      const valeur = (v, o) => (estObjet(o) && Object.hasOwn(o, 'sha256') ? v === o.name : conforme(v, o));
      attendues.forEach((a, i) => {
        const o = journal[journal.length - attendues.length + i];
        const noter = (champ, v, montre) => ecarts.push(`changes, entrée ${journal.length - attendues.length + i + 1} (${resume(o)}) : ${champ} attendu ${ecrire(v)}, obtenu ${ecrire(montre ?? null)}`);
        for (const [champ, v] of Object.entries(a)) {
          if (champ === 'by' || champ === 'onBehalfOf') {
            const login = o[champ]?.login ?? null;
            const montre = login === null ? (champ === 'by' ? { system: true } : null) : { persona: personaDe.get(login) ?? login };
            if (ecrire(v) !== ecrire(montre)) noter(champ, v, montre);
          } else if (champ === 'roles') {
            const montre = (o.roles ?? []).map((r) => r.name);
            if (ecrire([...v].sort()) !== ecrire([...montre].sort())) noter(champ, v, montre);
          } else if (champ === 'entity') {
            const ref = v.includes(':') ? v : `${refObservee.split(':')[0]}:${v}`;
            if (ref !== o.entity) noter(champ, v, o.entity);
          } else if (champ === 'key') {
            if (String(v) !== String(o.record?.key)) noter(champ, v, o.record?.key);
          } else if (champ === 'values') {
            for (const [nom, x] of Object.entries(v)) {
              const c = o.values?.find((y) => y.name === nom);
              if (!c) { noter(nom, x, null); continue; }
              const egal = x.concealed ? c.concealed === true : !c.concealed && ['before', 'after'].every((k) => !Object.hasOwn(x, k) || valeur(x[k], c[k]));
              if (!egal) noter(nom, x, c.concealed ? { concealed: true } : { before: c.before, after: c.after });
            }
          } else if (!conforme(v, o[champ])) noter(champ, v, o[champ]);
        }
      });
      return ecarts;
    };

    /**
     * Constat document (docs/scenarios.md, « Documents ») : valeurs canoniques du document observé, figé (produced) ou
     * à la demande. Seuls les champs cités sont comparés, plus definitive (déduit de produced). Un champ montré en by
     * s'écrit { persona } (traduit en son nom par GET /api/meta/session) ; une signature { image, by } compare by au
     * login du persona ; { resolves: true } vérifie que le code se résout vers ce document.
     */
    const comparerDocument = async (attendu, valeurs, persona) => {
      const nom = attendu.name;
      if (!estObjet(valeurs)) return [`document « ${nom} » : ${attendu.produced ? 'aucun document produit' : 'aucune valeur observée'}`];
      const erreursDocument = [];
      const definitif = attendu.produced === true;
      if (valeurs.definitive !== definitif) erreursDocument.push(`document « ${nom} » : definitive attendu ${definitif}, obtenu ${ecrire(valeurs.definitive)}`);
      const loginDe = (id) => essai.personas?.[id]?.login ?? id;
      const nomDuPersona = async (id) => (await exiger('GET', '/api/meta/session', { persona: id }, `session de ${id}`)).label;
      for (const [champ, v] of Object.entries(attendu.fields ?? {})) {
        if (!Object.hasOwn(valeurs.fields ?? {}, champ)) { erreursDocument.push(`document « ${nom} », ${champ} : champ absent des valeurs`); continue; }
        const o = valeurs.fields[champ];
        let egal;
        if (estObjet(v) && v.resolves === true) {
          if (typeof o !== 'string') egal = false;
          else {
            const r = await appel('GET', `/api/documents/verification/${encodeURIComponent(o)}`, { persona: persona ?? Object.keys(essai.personas ?? {})[0] });
            egal = r.status === 200 && r.corps?.document === valeurs.document;
          }
        } else if (estObjet(v) && typeof v.persona === 'string' && Object.keys(v).length === 1) {
          egal = estObjet(o) ? o.by === loginDe(v.persona) : o === await nomDuPersona(v.persona);
        } else if (estObjet(v) && estObjet(o) && typeof v.by === 'object' && v.by !== null) {
          // signature écrite { image, by: { persona } }
          egal = o.by === loginDe(v.by.persona) && (!Object.hasOwn(v, 'image') || ecrire(v.image) === ecrire(o.image));
        } else egal = ecrireTrie(v) === ecrireTrie(o);
        if (!egal) erreursDocument.push(`document « ${nom} », ${champ} : attendu ${ecrire(v)}, obtenu ${ecrire(o)}`);
      }
      return erreursDocument;
    };

    /**
     * Rangées attendues d'un agrégat : même nombre, dans l'ordre ; chaque rangée attendue ne compare que
     * les colonnes qu'elle cite ; une relation s'écrit par la clé métier de la cible ou { ref }.
     */
    const comparerRangees = async (attendues, agregat) => {
      const erreurs = [];
      const montrer = (v) => (estObjet(v) && v._display !== undefined ? v._display : ecrire(v));
      const resume = () => agregat.rows.map((r) => Object.values(r).map(montrer).join(' | ')).join(' ; ') || 'aucune';
      if (attendues.length !== agregat.rows.length) {
        erreurs.push(`nombre de rangées : attendu ${attendues.length}, obtenu ${agregat.rows.length} (${resume()})`);
        return erreurs;
      }
      const colonnes = new Map((agregat.columns ?? []).map((c) => [c.key, c]));
      for (const [i, attendue] of attendues.entries()) {
        for (const [cle, valeur] of Object.entries(attendue)) {
          const observe = Object.hasOwn(agregat.rows[i], cle) ? agregat.rows[i][cle] : undefined;
          let egal;
          if (observe === undefined) egal = false;
          else if (estObjet(observe) && typeof observe.id === 'string') {
            if (valeur === null) egal = false;
            else if (estRef(valeur)) egal = observe.id === noms.get(valeur.ref)?.id;
            else {
              const cibleRef = colonnes.get(cle)?.target;
              egal = cibleRef ? observe.id === (await cible({ entity: cibleRef, key: valeur })).id : false;
            }
          } else egal = (valeur ?? null) === (observe ?? null);
          if (!egal) erreurs.push(`rangée ${i + 1}, ${cle} : attendu ${ecrire(valeur)}, obtenu ${observe === undefined ? 'aucune colonne' : montrer(observe)}`);
        }
      }
      return erreurs;
    };

    /** Membre au bout d'un chemin (à travers des relations vers un enregistrement), ou null. */
    const membreAuBout = (ref, chemin) => {
      let e = modele.entities[ref];
      let m = null;
      for (const segment of String(chemin).split('.')) {
        m = e?.members[segment] ?? null;
        if (!m) return null;
        e = m.kind === 'relation' ? modele.entities[m.target] : null;
      }
      return m;
    };

    /**
     * Lignes d'un planning (docs/metamodele.md, « Calendrier ») : les valeurs de lane présentes dans les
     * éléments chargés, dans l'ordre des groupes d'un agrégat, « Non renseigné » (null) en dernier. Chacune
     * s'écrit par la clé métier (ou { ref }) d'une relation, le code d'une énumération, la valeur, ou null.
     */
    const comparerLignes = async (attendues, { ref, corps }, items) => {
      if (typeof corps.lane !== 'string') return ['lanes : le calendrier n\'a pas de lignes (lane)'];
      const m = membreAuBout(ref, corps.lane);
      const membre = m ? { kind: m.kind, type: m.type, enum: m.enum ? (modele.enums[m.enum]?.values ?? []).map((x) => x.code) : undefined } : null;
      const lignes = ordonnerLignes(membre, items.map((item) => valeurDuChemin(item, corps.lane)));
      const montrer = (v) => (estObjet(v) ? v._display ?? v.id : ecrire(v));
      const resume = lignes.map(montrer).join(', ') || 'aucune';
      if (lignes.length !== attendues.length) return [`lignes : attendu ${attendues.length}, obtenu ${lignes.length} (${resume})`];
      const erreursLignes = [];
      for (const [i, attendue] of attendues.entries()) {
        const observee = lignes[i];
        let egal;
        if (attendue === null || observee === null) egal = attendue === observee;
        else if (estObjet(observee)) {
          egal = estRef(attendue) ? observee.id === noms.get(attendue.ref)?.id : observee.id === (await cible({ entity: m.target, key: attendue })).id;
        } else egal = attendue === observee;
        if (!egal) erreursLignes.push(`ligne ${i + 1} : attendu ${ecrire(attendue)}, obtenu ${montrer(observee)} (${resume})`);
      }
      return erreursLignes;
    };

    /**
     * Erreurs d'une validation d'étape : ensemble exact. Chaque erreur attendue ne compare que ce qu'elle
     * cite (path, code, rule avec ou sans module, step).
     */
    const comparerErreurs = (attendues, obtenues) => {
      const reste = [...obtenues];
      const manquantes = [];
      const convient = (a, o) => (a.path === undefined || a.path === o.path)
        && (a.code === undefined || a.code === o.code)
        && (a.rule === undefined || (typeof o.rule === 'string' && (o.rule === a.rule || o.rule.split(':').pop() === a.rule)))
        && (a.step === undefined || a.step === (o.step ?? null));
      for (const a of attendues) {
        const i = reste.findIndex((o) => convient(a, o));
        if (i < 0) manquantes.push(a);
        else reste.splice(i, 1);
      }
      const decrire = (l) => l.map((o) => (o.rule ? `${o.rule}` : `${o.path}:${o.code}`) + (o.step !== undefined ? ` (étape ${o.step})` : '')).join(', ') || 'aucune';
      if (!manquantes.length && !reste.length) return [];
      return [`erreurs attendues : ${decrire(attendues)} ; obtenues : ${decrire(obtenues)}`];
    };

    /**
     * Constat import (docs/scenarios.md, « Reprise de données ») : les comptes cités (created, updated, unchanged,
     * rejected, warnings), puis, s'ils sont cités, la liste entière des erreurs (errors) et celle des avertissements
     * (lineWarnings), dans l'ordre des lignes : line, code, et column s'il est donné. Les messages et les empreintes ne sont jamais comparés.
     */
    const comparerLot = async (attendu, lot, persona) => {
      const sortie = [];
      for (const cle of ['created', 'updated', 'unchanged', 'rejected', 'warnings']) {
        if (attendu[cle] !== undefined && lot.corps.counts?.[cle] !== attendu[cle]) sortie.push(`import, ${cle} : attendu ${attendu[cle]}, obtenu ${lot.corps.counts?.[cle] ?? 'rien'}`);
      }
      if (attendu.errors === undefined && attendu.lineWarnings === undefined) return sortie;
      const lignes = [];
      for (let page = 1; ; page += 1) {
        const r = await exiger('GET', lot.chemin, { persona, requete: { outcome: 'all', size: 1000, page } }, 'lecture du lot de reprise');
        lignes.push(...(r.items ?? []));
        if (lignes.length >= (r.total ?? 0) || !(r.items ?? []).length) break;
      }
      lignes.sort((a, b) => a.line - b.line);
      for (const [cle, nature] of [['errors', 'errors'], ['lineWarnings', 'warnings']]) {
        if (attendu[cle] === undefined) continue;
        const obtenues = lignes.flatMap((l) => (l[nature] ?? []).map((x) => ({ line: l.line, code: x.code, column: x.column ?? null })));
        const conviennent = obtenues.length === attendu[cle].length
          && attendu[cle].every((a, i) => a.line === obtenues[i].line && a.code === obtenues[i].code && (a.column === undefined || a.column === obtenues[i].column));
        if (!conviennent) {
          const decrire = (l) => l.map((x) => `ligne ${x.line} ${x.code}${x.column ? ` (${x.column})` : ''}`).join(', ') || 'aucune';
          sortie.push(`import, ${nature === 'errors' ? 'erreurs' : 'avertissements'} attendus : ${decrire(attendu[cle])} ; obtenus : ${decrire(obtenues)}`);
        }
      }
      return sortie;
    };

    /** Constat d'un export (docs/scenarios.md, « Export d'un tableau ») : nombre de lignes, titres des colonnes, lignes contenues. */
    const comparerExport = (attendu, tableau) => {
      if (!Array.isArray(tableau?.rows)) return ['count, columns, lines : la réponse n\'est pas un tableau exporté'];
      const sortie = [];
      const titres = tableau.columns.map((c) => c.label);
      if (attendu.count !== undefined && tableau.rows.length !== attendu.count) sortie.push(`nombre de lignes exportées : attendu ${attendu.count}, obtenu ${tableau.rows.length}`);
      if (attendu.columns && ecrire(attendu.columns) !== ecrire(titres)) sortie.push(`colonnes exportées : attendu ${attendu.columns.join(', ')} ; obtenu ${titres.join(', ')}`);
      for (const ligne of attendu.lines ?? []) {
        const inconnus = Object.keys(ligne).filter((t) => !titres.includes(t));
        if (inconnus.length) sortie.push(`le fichier n'a pas de colonne « ${inconnus.join(' », « ')} »`);
        else if (!tableau.rows.some((r) => Object.entries(ligne).every(([t, v]) => titres.some((x, i) => x === t && ecrire(r[i]) === ecrire(v))))) sortie.push(`le fichier devrait contenir la ligne ${ecrire(ligne)}`);
      }
      return sortie;
    };

    // ---- Compte rendu détaillé (option detail) : des lectures de plus, jamais un second jugement.

    /** Valeur observée, écrite comme dans un scénario : relation par sa clé métier, ou par le nom donné à l'enregistrement. */
    const valeurConstatee = (v) => {
      if (Array.isArray(v)) return v.map(valeurConstatee);
      if (!estObjet(v) || typeof v.id !== 'string') return v ?? null;
      if (v.key !== null && v.key !== undefined) return v.key;
      const nom = [...noms].find(([, c]) => c.id === v.id)?.[0];
      return nom ? { ref: nom } : v._display ?? null;
    };
    /** Membres dont on constate la valeur : ni lignes de composition, ni fichiers, ni valeurs réservées au rendu. */
    const membresConstates = (ref) => Object.values(modele.entities[ref]?.members ?? {})
      .filter((m) => !m.composition && !['file', 'image'].includes(m.type) && !m.renderOnly).map((m) => m.name);
    const lireLesMembres = async ({ entity, id }) => {
      const etat = await exiger('POST', '/api/essai/observer', { corps: { entity, id, paths: membresConstates(entity) } }, 'observation');
      return etat.exists ? etat : null;
    };
    /** Valeurs de l'enregistrement visé, avant l'action ; null s'il n'existe pas encore ou n'est pas désigné. */
    async function etatAvant(etape) {
      const visee = etape.update ?? etape.transition ?? etape.wait ?? etape.emit ? etape.update ?? etape.on : undefined;
      if (visee === undefined || etape.create) return null;
      try {
        return (await lireLesMembres(await cible(visee)))?.values ?? null;
      } catch {
        return null; // l'action elle-même dira que l'enregistrement est introuvable
      }
    }
    const refusStructure = (p) => ({ code: p?.code ?? 'internal', message: p?.detail ?? '', motifs: motifs(p), erreurs: (p?.errors ?? []).map((e) => ({ code: e.code ?? null, membre: e.path ?? null, regle: e.rule ?? null, message: e.message ?? '' })) });
    /** Attentes que l'étape porte et que l'arrêt au premier refus n'a pas laissé vérifier. */
    const nonVerifiees = (x, jugees) => Object.keys(x).filter((cle) => cle !== 'refused' && !jugees.some((a) => a.cle === cle || (a.cle === 'export' && ['count', 'columns', 'lines'].includes(cle))))
      .map((cle) => ({ cle, attendu: x[cle], ok: null }));
    /** Ce que l'étape a changé, qui doit décider, qui a reçu un avis, ce qui est permis, combien d'éléments. */
    async function constater({ etape, avant, observee, vu, notifies, emis }) {
      const c = { notified: notifies, emitted: emis };
      const etat = observee && !etape.delete ? await lireLesMembres(observee) : null;
      if (etat) {
        c.entite = observee.entity;
        c.values = Object.fromEntries(Object.entries(etat.values).filter(([nom, v]) => ecrire(v ?? null) !== ecrire(avant ? avant[nom] ?? null : null)).map(([nom, v]) => [nom, valeurConstatee(v), v])
          // Un enregistrement lié sans clé métier ni nom dans le scénario ne peut pas s'écrire comme une attente.
          .filter(([, ecrite, v]) => conforme(ecrite, v)).map(([nom, ecrite]) => [nom, ecrite]));
        // Une lecture ne change rien : ce qu'elle montre n'est pas un effet.
        if (etape.read !== undefined || etape.validate) delete c.values;
        c.awaiting = etat.awaiting.map((login) => personaDe.get(login) ?? login);
      }
      if (estObjet(vu?._allowed)) {
        const transitions = (modele.entities[observee?.entity]?.workflows ?? []).flatMap((id) => modele.workflows.find((w) => w.id === id)?.transitions ?? []).map((t) => t.id);
        const permises = new Set([...['update', 'delete'].filter((q) => vu._allowed[q] === true), ...(vu._allowed.transitions ?? [])]);
        const connues = ['update', 'delete', ...new Set(transitions)];
        c.can = connues.filter((q) => permises.has(q));
        c.cannot = connues.filter((q) => !permises.has(q));
      }
      if (etape.list && Array.isArray(vu?.items)) {
        const cle = modele.entities[etape.list]?.key;
        c.count = vu.total;
        c.elements = vu.items.slice(0, 20).map((i) => ({
          cible: [...noms].find(([, n]) => n.id === i.id)?.[0] ?? (cle && i[cle] !== undefined && !estObjet(i[cle]) ? { entity: etape.list, key: i[cle] } : null),
          label: i._display ?? null,
        }));
      }
      return c;
    }

    async function jouerEtape(etape) {
      const erreurs = [];
      const x = etape.expect ?? {};
      const persona = etape.as ?? null;
      let reponse;
      let observee = null; // instance sur laquelle portent values et awaiting
      let action;
      let calendrier = null; // calendrier lu : { ref, corps } (lignes du planning)
      let lot = null; // lot de reprise contrôlé ou appliqué : { chemin, corps }

      // Un seul juge : les messages d'une attente font le verdict de l'étape et, avec detail, celui de l'attente.
      const attentes = [];
      const juger = (attente, messages) => {
        erreurs.push(...messages);
        if (detail) attentes.push({ ...attente, ok: messages.length === 0, ...(messages.length ? { ecarts: messages } : {}) });
      };
      const avant = detail ? await etatAvant(etape) : null;

      if (etape.update === true) {
        action = 'mise à jour';
        const { instant } = await exiger('GET', '/api/essai/horloge', {}, 'lecture de l\'horloge');
        const suite = await mettreAJour(instant);
        ({ modele, essai, transport } = suite);
        fuseau = modele.app.locale?.timezone ?? 'UTC';
        avecAppels = Object.keys(modele.services ?? {}).length > 0;
        personaDe = personasDe(essai);
        for (const [nom, c] of noms) noms.set(nom, { ...c, entity: suite.entiteDe(c.entity) });
        // Les journaux de l'essai repartent avec la nouvelle version : rien de son démarrage n'est imputé à l'étape suivante.
        delete reperes.appels;
        if (avecAppels) reperes.appels = 0;
        for (const journal of Object.keys(reperes)) {
          reperes[journal] = 0;
          await nouveaux(journal);
        }
        return { action, erreurs };
      } else if (etape.create) {
        action = `create ${etape.create}${etape.transition ? ` puis ${etape.transition}` : ''}`;
        reponse = await appel('POST', cheminDe(etape.create), { persona, corps: await valeursPour(etape.create, etape.with), requete: etape.transition ? { transition: etape.transition } : {} });
        if (reponse.status < 300) {
          observee = { entity: etape.create, id: reponse.corps.id };
          if (etape.name) noms.set(etape.name, observee);
        }
      } else if (etape.update !== undefined) {
        observee = await cible(etape.update);
        action = `update ${observee.entity}`;
        reponse = await appel('PATCH', `${cheminDe(observee.entity)}/${observee.id}`, { persona, corps: await valeursPour(observee.entity, etape.with) });
      } else if (etape.delete !== undefined) {
        observee = await cible(etape.delete);
        action = `delete ${observee.entity}`;
        reponse = await appel('DELETE', `${cheminDe(observee.entity)}/${observee.id}`, { persona });
      } else if (etape.transition) {
        observee = await cible(etape.on);
        action = `transition ${etape.transition}`;
        reponse = await appel('POST', `${cheminDe(observee.entity)}/${observee.id}/transitions/${etape.transition}`, { persona, corps: { values: await valeursPour(observee.entity, etape.with) } });
      } else if (etape.read !== undefined) {
        observee = await cible(etape.read);
        action = `read ${observee.entity}`;
        reponse = await appel('GET', `${cheminDe(observee.entity)}/${observee.id}`, { persona });
      } else if (etape.list) {
        action = `list ${etape.list}`;
        const vue = etape.view ? vueDeLEcran(modele.screens[etape.screen]?.content, etape.view) : null;
        if (etape.view && !vue) throw new Error(`« ${etape.view} » n'est pas une vue de l'écran ${etape.screen}`);
        const regles = [vue?.filter, etape.filter].filter(Boolean).map((rule) => ({ rule }));
        const requete = { size: 200, screen: etape.screen, q: etape.search, sort: vue?.sort?.join(','), filter: regles.length ? ecrire(regles.length > 1 ? { and: regles } : regles[0]) : undefined };
        reponse = await appel('GET', cheminDe(etape.list), { persona, requete });
      } else if (etape.aggregate) {
        const a = etape.aggregate;
        action = `aggregate ${a.screen ? `${a.screen} › ${a.component}` : a.entity}`;
        let def = a;
        if (a.screen) {
          // Forme écran : le composant tel que /api/meta/app le sert au persona (absent : refus forbidden).
          def = null;
          const meta = await appel('GET', '/api/meta/app', { persona });
          if (meta.status >= 400) reponse = meta;
          else {
            const ecran = meta.corps?.screens?.[a.screen];
            const trouve = ecran ? composantParId(ecran.content, a.component) : null;
            if (!trouve || trouve.corps.measure === undefined) {
              reponse = { status: 403, corps: { code: 'forbidden', detail: `le composant « ${a.component} » de l'écran « ${a.screen} » n'est pas servi à ${persona}`, errors: [] } };
            } else {
              const c = trouve.corps;
              def = { source: c.source, entity: c.entity ?? ecran.entity, group: c.group, measure: c.measure, filter: c.filter, sort: c.sort, limit: c.limit };
            }
          }
        }
        if (def) {
          const joindre = (v) => (v === undefined || v === null ? undefined : [].concat(v).join(','));
          reponse = await appel('GET', `${cheminDe(def.entity)}/aggregate`, {
            persona,
            requete: { source: def.source, group: joindre(def.group), measure: joindre(def.measure), sort: joindre(def.sort), limit: def.limit, filter: def.filter ? ecrire({ rule: def.filter }) : undefined },
          });
        }
      } else if (etape.calendar) {
        const c = etape.calendar;
        action = `calendar ${c.screen} › ${c.component} (${c.period})`;
        const refEcran = c.screen.includes(':') ? c.screen : `${scenario.module}:${c.screen}`;
        const meta = await appel('GET', '/api/meta/app', { persona });
        calendrier = null;
        if (meta.status >= 400) reponse = meta;
        else {
          // Forme écran : le calendrier tel que /api/meta/app le sert au persona (absent : refus forbidden).
          const ecran = meta.corps?.screens?.[refEcran];
          const trouve = ecran ? composantParId(ecran.content, c.component) : null;
          const periode = lirePeriode(c.period);
          if (!periode) throw new Error(`période illisible : ${c.period}`);
          if (!trouve || trouve.corps.from === undefined) {
            reponse = { status: 403, corps: { code: 'forbidden', detail: `le calendrier « ${c.component} » de l'écran « ${c.screen} » n'est pas servi à ${persona}`, errors: [] } };
          } else {
            const corps = trouve.corps;
            const ref = corps.entity ?? ecran.entity;
            const membres = modele.entities[ref]?.members ?? {};
            const r = requeteCalendrier(corps, membres, periode);
            reponse = await appel('GET', cheminDe(ref), { persona, requete: { size: r.size, sort: r.sort, fields: r.fields.join(','), filter: ecrire(r.filter) } });
            calendrier = { ref, corps };
          }
        }
      } else if (etape.export) {
        // Export d'un tableau (docs/scenarios.md, « Export d'un tableau ») : ses valeurs canoniques.
        const { screen, table, filter, search } = etape.export;
        const refEcran = screen.includes(':') ? screen : `${scenario.module}:${screen}`;
        action = `export ${screen}${table ? ` › ${table}` : ''}`;
        reponse = await appel('GET', `/api/screens/${refEcran.replace(':', '/')}/export`, {
          persona, requete: { format: 'values', table, q: search, filter: filter ? ecrire({ rule: filter }) : undefined },
        });
      } else if (etape.validate) {
        const v = etape.validate;
        action = `validate ${v.screen} › étape ${v.step}`;
        const refEcran = v.screen.includes(':') ? v.screen : `${scenario.module}:${v.screen}`;
        const ref = modele.screens[refEcran]?.entity;
        if (!ref) throw new Error(`« ${v.screen} » n'est pas un écran du module ${scenario.module}`);
        const corps = await valeursPour(ref, etape.with);
        if (etape.on !== undefined) {
          observee = await cible(etape.on);
          corps.id = observee.id;
        }
        reponse = await appel('POST', `/api/screens/${refEcran.replace(':', '/')}/validate`, { persona, corps, requete: { step: v.step } });
      } else if (etape.setting) {
        // Paramètre applicatif : PUT par l'API, avec la _version lue juste avant (ou celle de l'étape, pour un conflit).
        const ref = etape.setting.includes(':') ? etape.setting : `${scenario.module}:${etape.setting}`;
        action = `setting ${ref}`;
        let version = etape.version;
        if (version === undefined) {
          const liste = await appel('GET', '/api/settings', { persona });
          version = liste.status < 300 ? liste.corps.items?.find((p) => p.id === ref)?._version : undefined;
        }
        reponse = await appel('PUT', `/api/settings/${ref.replace(':', '/')}`, { persona, corps: { value: etape.value, ...(version === undefined ? {} : { _version: version }) } });
      } else if (etape.import) {
        // Reprise de données (docs/scenarios.md, « Reprise de données ») : contrôle à blanc du fichier d'import d'essai,
        // puis, avec apply, application du lot sur le plan qu'il a rendu. Les octets viennent des ressources de l'essai.
        const ref = etape.import;
        action = `import ${ref}${etape.apply ? ' (contrôle puis application)' : ' (contrôle)'}`;
        const fichier = etape.file ?? {};
        const r = ressources?.get(fichier.resource);
        if (!r) throw new Error(`le fichier d'import d'essai « ${fichier.name ?? '?'} » n'est pas fourni à l'exécuteur de scénarios`);
        const depot = { name: fichier.name, contentType: fichier.mediaType, content: Buffer.from(r.octets).toString('base64') };
        const chemin = `/api/imports/${ref.replace(':', '/')}`;
        reponse = await appel('POST', `${chemin}/check`, { persona, corps: depot, multipart: true });
        if (etape.apply && reponse.status < 300) {
          reponse = await appel('POST', `${chemin}/runs/${reponse.corps.id}/apply`, { persona, corps: { ...depot, plan: reponse.corps.plan?.sha256 }, multipart: true });
        }
        if (reponse.status < 300) lot = { chemin: `${chemin}/runs/${reponse.corps.id}`, corps: reponse.corps };
      } else if (etape.replace) {
        // Remplacement d'un approbateur absent (docs/scenarios.md, « Remplacement ») : déclaré ou arrêté par l'API.
        const r = etape.replace;
        const loginDuPersona = (id) => essai.personas?.[id]?.login ?? id;
        const [absent, remplacant] = [loginDuPersona(r.for ?? persona), loginDuPersona(r.by)];
        action = `replace ${r.for ? `${r.for} ` : ''}par ${r.by}${r.stop ? ' (arrêt)' : ''}`;
        if (r.stop) {
          const trouver = async (requete) => {
            for (let page = 1; ; page++) {
              const lus = await exiger('GET', '/api/replacements', { persona, requete: { size: 200, page, ...requete } }, 'lecture des remplacements');
              const x = lus.items.find((y) => y.absent.login === absent && y.replacement.login === remplacant && ['active', 'upcoming'].includes(y.status));
              if (x || page * lus.size >= lus.total) return x;
            }
          };
          const x = await trouver({}) ?? (r.for && r.for !== persona ? await trouver({ scope: 'managed' }) : undefined);
          if (!x) throw new Error(`${persona} ne voit aucun remplacement en cours ou à venir de ${r.for ?? persona} par ${r.by}`);
          reponse = await appel('POST', `/api/replacements/${x.id}/stop`, { persona });
        } else {
          reponse = await appel('POST', '/api/replacements', { persona, corps: { ...(r.for ? { absent } : {}), replacement: remplacant, from: r.from, to: r.to, ...(r.modules ? { modules: r.modules } : {}) } });
        }
      } else if (etape.wait) {
        action = `wait ${etape.wait}`;
        reponse = await appel('POST', '/api/essai/horloge', { corps: { avancer: etape.wait } });
      } else {
        action = `emit ${etape.emit}`;
        const sur = etape.on === undefined ? null : await cible(etape.on);
        reponse = await appel('POST', '/api/essai/evenement', { corps: { event: etape.emit, payload: etape.with ?? {}, record: sur?.id ?? null } });
      }

      const refuse = reponse.status >= 400;
      const refusAttendu = x.refused !== undefined && x.refused !== false;
      const dansLePlus = (reste = {}) => (detail ? { attentes: [...attentes, ...nonVerifiees(x, attentes)], ...(refuse ? { refus: refusStructure(reponse.corps) } : {}), ...reste } : {});
      const surLeRefus = [];
      if (reponse.status >= 500) {
        surLeRefus.push(`erreur de l'application : ${decrireRefus(reponse.corps)}`);
      } else if (refusAttendu && !refuse) {
        surLeRefus.push(`l'action devait être refusée${typeof x.refused === 'string' ? ` (${x.refused})` : ''}, elle a réussi`);
      } else if (refusAttendu && typeof x.refused === 'string' && !motifs(reponse.corps).includes(x.refused)) {
        surLeRefus.push(`refus attendu : ${x.refused} ; refus obtenu : ${decrireRefus(reponse.corps)}`);
      } else if (!refusAttendu && refuse) {
        surLeRefus.push(`l'action a été refusée : ${decrireRefus(reponse.corps)}`);
      }
      juger({ cle: 'refused', attendu: refusAttendu ? x.refused : false, obtenu: refuse ? reponse.corps?.code ?? 'internal' : false }, surLeRefus);

      // Ce que l'action a produit : événements, notifications, réactions en échec.
      let emis = (await nouveaux('evenements')).map((ev) => ev.event);
      if (etape.emit && !refuse) emis = emis.slice(1); // l'événement simulé lui-même n'est pas « émis par l'action »
      const notifies = (await nouveaux('notifications')).map((n) => ({ to: personaDe.get(n.to) ?? n.to, template: n.template }));
      const parCourriel = reperes.courriels === undefined ? [] : (await nouveaux('courriels')).filter((c) => c.status === 'composed')
        .map((c) => ({ to: personaDe.get(c.to) ?? c.to, template: c.template }));
      for (const echec of await nouveaux('echecs')) {
        if (echec.timer) erreurs.push(`le minuteur « ${echec.timer} » a échoué : ${echec.message}`);
        else if (echec.subscription) erreurs.push(`la réaction « ${echec.subscription} » à l'événement ${echec.event} a échoué : ${echec.message}`);
        else erreurs.push(`l'événement ${echec.event} n'a pas été livré : ${echec.message}`);
      }
      // Tentatives d'appel faites pendant l'étape : une tentative failed fait échouer l'étape, sauf si
      // l'étape porte called (qui doit alors la citer, l'ensemble étant exact).
      const tentatives = avecAppels ? await nouveaux('appels') : [];
      if (x.called === undefined) {
        for (const t of tentatives.filter((y) => y.outcome === 'failed')) erreurs.push(`l'appel ${t.service} ${t.operation} a échoué définitivement (tentative ${t.attempt}, ${t.timeout ? 'délai dépassé' : `réponse ${t.status}`})`);
      }

      if (erreurs.length) return { action, erreurs, ...dansLePlus() };

      const vu = refuse ? null : reponse.corps; // ce que voit le persona
      if (x.values) {
        if (!observee) juger({ cle: 'values' }, ['values : aucune instance à observer']);
        else {
          const etat = await exiger('POST', '/api/essai/observer', { corps: { ...observee, paths: Object.keys(x.values) } }, 'observation');
          if (!etat.exists) juger({ cle: 'values' }, ["values : l'instance n'existe plus"]);
          else {
            for (const [chemin, attendu] of Object.entries(x.values)) {
              const observe = etat.values[chemin];
              juger({ cle: 'values', membre: chemin, attendu, obtenu: valeurConstatee(observe) },
                conforme(attendu, observe) ? [] : [`${chemin} : attendu ${ecrire(attendu)}, obtenu ${ecrire(estObjet(observe) && Object.hasOwn(observe, 'key') ? observe.key ?? observe.id : observe)}`]);
            }
          }
        }
      }
      if (x.awaiting) {
        if (!observee) juger({ cle: 'awaiting', attendu: x.awaiting }, ['awaiting : aucune instance à observer']);
        else {
          const etat = await exiger('POST', '/api/essai/observer', { corps: { ...observee, paths: [] } }, 'observation');
          const attendent = etat.awaiting.map((login) => personaDe.get(login) ?? login);
          juger({ cle: 'awaiting', attendu: x.awaiting, obtenu: attendent }, memesElements(x.awaiting, attendent) ? [] : [`décision attendue de : ${x.awaiting.join(', ') || 'personne'} ; en réalité : ${attendent.join(', ') || 'personne'}`]);
        }
      }
      if (x.history !== undefined && !historique) historiqueNonRejoue += 1;
      else if (x.history !== undefined) {
        if (!observee) juger({ cle: 'history' }, ['history : aucune instance à observer']);
        else {
          const etat = await exiger('POST', '/api/essai/observer', { corps: { ...observee, paths: [], history: true } }, 'observation');
          juger({ cle: 'history' }, comparerHistorique(x.history, etat.history));
        }
      }
      if (x.changes !== undefined) {
        if (!observee) juger({ cle: 'changes' }, ['changes : aucune instance à observer']);
        else {
          const etat = await exiger('POST', '/api/essai/observer', { corps: { ...observee, paths: [], changes: true } }, 'observation');
          juger({ cle: 'changes' }, comparerModifications(x.changes, etat.changes, observee.entity));
        }
      }
      if (x.document) {
        if (!observee) juger({ cle: 'document' }, ['document : aucune instance à observer']);
        else {
          const demande = { name: x.document.name, produced: x.document.produced === true };
          const etat = await exiger('POST', '/api/essai/observer', { corps: { ...observee, paths: [], document: demande } }, 'observation');
          juger({ cle: 'document' }, await comparerDocument(x.document, etat.document, persona));
        }
      }
      if (x.can || x.cannot || x.hidden) {
        if (!estObjet(vu) || !estObjet(vu._allowed)) juger({ cle: ['can', 'cannot', 'hidden'].find((c) => x[c]) }, ['can, cannot, hidden : le persona ne voit pas l\'instance']);
        else {
          const peut = (quoi) => (quoi === 'update' || quoi === 'delete' ? vu._allowed[quoi] === true : (vu._allowed.transitions ?? []).includes(quoi));
          for (const quoi of x.can ?? []) juger({ cle: 'can', attendu: quoi }, peut(quoi) ? [] : [`${persona} devrait pouvoir : ${quoi}`]);
          for (const quoi of x.cannot ?? []) juger({ cle: 'cannot', attendu: quoi }, peut(quoi) ? [`${persona} ne devrait pas pouvoir : ${quoi}`] : []);
          for (const nom of x.hidden ?? []) juger({ cle: 'hidden', attendu: nom }, Object.hasOwn(vu, nom) ? [`${persona} ne devrait pas voir : ${nom}`] : []);
        }
      }
      if (etape.export && (x.count !== undefined || x.columns || x.lines)) {
        juger({ cle: 'export' }, comparerExport(x, vu));
      } else if (x.columns || x.lines) {
        juger({ cle: 'export' }, ['columns, lines : la réponse n\'est pas un export']);
      } else if (x.count !== undefined || x.contains || x.excludes) {
        if (!Array.isArray(vu?.items)) juger({ cle: ['count', 'contains', 'excludes'].find((c) => x[c] !== undefined) }, ['count, contains, excludes : la réponse n\'est pas une liste']);
        else {
          if (x.count !== undefined) juger({ cle: 'count', attendu: x.count, obtenu: vu.total }, vu.total === x.count ? [] : [`nombre d'instances : attendu ${x.count}, obtenu ${vu.total}`]);
          const ids = new Set(vu.items.map((i) => i.id));
          for (const d of x.contains ?? []) juger({ cle: 'contains', attendu: d }, ids.has((await cible(d)).id) ? [] : [`la liste devrait contenir ${ecrire(d)}`]);
          for (const d of x.excludes ?? []) juger({ cle: 'excludes', attendu: d }, ids.has((await cible(d)).id) ? [`la liste ne devrait pas contenir ${ecrire(d)}`] : []);
        }
      }
      if (x.rows || x.total !== undefined || x.truncated !== undefined) {
        if (!Array.isArray(vu?.rows)) juger({ cle: 'rows' }, ['rows, total, truncated : la réponse n\'est pas un agrégat']);
        else {
          if (x.total !== undefined) juger({ cle: 'total', attendu: x.total, obtenu: vu.total }, vu.total === x.total ? [] : [`nombre de groupes : attendu ${x.total}, obtenu ${vu.total}`]);
          if (x.truncated !== undefined) juger({ cle: 'truncated', attendu: x.truncated, obtenu: vu.truncated }, vu.truncated === x.truncated ? [] : [`truncated : attendu ${x.truncated}, obtenu ${vu.truncated}`]);
          if (x.rows) juger({ cle: 'rows' }, await comparerRangees(x.rows, vu));
        }
      }
      if (x.lanes) {
        if (!calendrier || !Array.isArray(vu?.items)) juger({ cle: 'lanes' }, ['lanes : la réponse n\'est pas un calendrier']);
        else juger({ cle: 'lanes' }, await comparerLignes(x.lanes, calendrier, vu.items));
      }
      if (x.errors) {
        if (!Array.isArray(vu?.errors)) juger({ cle: 'errors' }, ['errors : la réponse n\'est pas une validation']);
        else juger({ cle: 'errors' }, comparerErreurs(x.errors, vu.errors));
      }
      if (x.import) {
        if (!lot) juger({ cle: 'import' }, ['import : la réponse n\'est pas un lot de reprise']);
        else juger({ cle: 'import' }, await comparerLot(x.import, lot, persona));
      }
      const lister = (l, aucun) => l.map((n) => `${n.template} → ${n.to}`).join(', ') || aucun;
      if (x.notified) juger({ cle: 'notified', attendu: x.notified, obtenu: notifies }, memesElements(x.notified, notifies) ? [] : [`notifications attendues : ${lister(x.notified, 'aucune')} ; produites : ${lister(notifies, 'aucune')}`]);
      if (x.emailed && !courriels) courrielsNonRejoues += 1;
      else if (x.emailed) {
        juger({ cle: 'emailed', attendu: x.emailed, obtenu: parCourriel }, memesElements(x.emailed, parCourriel) ? [] : [`courriels attendus : ${lister(x.emailed, 'aucun')} ; composés : ${lister(parCourriel, 'aucun')}`]);
      }
      if (x.emitted) juger({ cle: 'emitted', attendu: x.emitted, obtenu: emis }, memesElements(x.emitted, emis) ? [] : [`événements attendus : ${x.emitted.join(', ') || 'aucun'} ; émis : ${emis.join(', ') || 'aucun'}`]);
      if (x.called) {
        juger({ cle: 'called' }, couplage(x.called, tentatives) ? [] : [`tentatives d'appel attendues : ${x.called.map(decrireTentative).join(', ') || 'aucune'} ; faites : ${tentatives.map(decrireTentative).join(', ') || 'aucune'}`]);
      }
      return { action, erreurs, ...dansLePlus(detail && !refuse ? { constats: await constater({ etape, avant, observee, vu, notifies, emis }) } : {}) };
    }

    try {
      const corps = { clock: scenario.at ?? essai.clock ?? undefined, given: scenario.given ?? [] };
      if (scenario.services) corps.services = scenario.services;
      if (scenario.settings) corps.settings = scenario.settings;
      if (scenario.importClosed) corps.importClosed = true;
      const depart = await exiger('POST', '/api/essai/reinitialiser', { corps }, 'mise en place du jeu d\'essai');
      for (const [nom, c] of Object.entries(depart.refs ?? {})) noms.set(nom, c);
      for (const journal of Object.keys(reperes)) await nouveaux(journal);
    } catch (e) {
      return { ...entete(scenario), ok: false, erreur: e.message, etapes };
    }
    for (const [index, etape] of scenario.steps.entries()) {
      let resultat;
      try {
        resultat = await jouerEtape(etape);
      } catch (e) {
        resultat = { action: Object.keys(etape).find((k) => ['create', 'update', 'delete', 'transition', 'read', 'list', 'aggregate', 'calendar', 'export', 'validate', 'setting', 'import', 'replace', 'wait', 'emit'].includes(k)), erreurs: [e.message] };
      }
      etapes.push({ index: index + 1, label: etape.label ?? null, as: etape.as ?? null, action: resultat.action, ok: resultat.erreurs.length === 0, erreurs: resultat.erreurs,
        ...(detail ? { attentes: resultat.attentes ?? [], ...(resultat.refus ? { refus: resultat.refus } : {}), ...(resultat.constats ? { constats: resultat.constats } : {}) } : {}) });
      // Une étape en échec fausse les suivantes : le scénario s'arrête là.
      if (resultat.erreurs.length) break;
    }
    const ok = etapes.length === scenario.steps.length && etapes.every((e) => e.ok);
    if (ok && apres) {
      try {
        return { ...entete(scenario), ok, etapes, apres: await apres(scenario, { noms, appel }) };
      } catch (e) {
        return { ...entete(scenario), ok: false, erreur: e.message, etapes };
      }
    }
    return { ...entete(scenario), ok, etapes };
  }

  const resultats = [];
  for (const scenario of scenarios) resultats.push(await jouer(scenario));
  const reussis = resultats.filter((r) => r.ok).length;
  return { ok: reussis === resultats.length, total: resultats.length, reussis, resultats, historiqueNonRejoue, courrielsNonRejoues };
}

const entete = (s) => ({ id: s.id, label: s.label, feature: s.feature, holdout: Boolean(s.holdout), covers: s.covers ?? [], steps: s.steps.length });

/** Compte rendu lisible d'une exécution. */
export function rapportTexte(bilan, { details = true } = {}) {
  const lignes = [];
  for (const r of bilan.resultats) {
    lignes.push(`${r.ok ? '✔' : '✘'} ${r.id} — ${r.label}${r.holdout ? ' [tenu à l\'écart]' : ''}`);
    if (r.ok || !details) continue;
    if (r.erreur) lignes.push(`    ${r.erreur}`);
    for (const e of r.etapes.filter((x) => !x.ok)) {
      lignes.push(`    étape ${e.index}${e.label ? ` (${e.label})` : ''} — ${e.action}${e.as ? `, ${e.as}` : ''}`);
      for (const erreur of e.erreurs) lignes.push(`      ${erreur}`);
    }
  }
  lignes.push('');
  lignes.push(`${bilan.total} scénario(s) : ${bilan.reussis} réussi(s), ${bilan.total - bilan.reussis} en échec`);
  if (bilan.historiqueNonRejoue) lignes.push(`${bilan.historiqueNonRejoue} constat(s) history non rejoué(s) : l'application ne sert pas l'historique des actes du cycle de vie.`);
  if (bilan.courrielsNonRejoues) lignes.push(`${bilan.courrielsNonRejoues} constat(s) emailed non rejoué(s) : l'application n'envoie pas de courriel.`);
  return lignes.join('\n');
}
