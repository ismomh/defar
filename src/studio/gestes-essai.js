// « En faire un scénario » (docs/refonte-studio-defar.md, section 6.2) : les gestes faits dans l'application à l'essai,
// notés au passage, deviennent les étapes d'un scénario. Rien d'autre n'est noté : ni ce qui est lu, ni les fichiers.
// Un geste se garde par ce qui le désigne encore dans un autre essai : l'enregistrement créé plus tôt, celui que le jeu
// d'essai nomme, ou sa clé métier ; jamais par un identifiant technique.
import { lireInstant } from '../operateurs.js';
import { nomTechnique } from './etape-scenario.js';

/** Au-delà, les gestes suivants ne sont plus notés : un scénario montre un cas, pas une journée. */
export const GESTES_MAX = 60;

const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const vide = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
const egal = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** Désignation d'un enregistrement dans un geste : { cree: rang du geste } | { ref: nom } | { entity, key }. */
const DESIGNE = Symbol('enregistrement');

/** Instant écrit par le navigateur (« …Z ») → heure du fuseau de l'application, comme on l'écrit dans un scénario. */
function heureLocale(v, fuseau) {
  if (typeof v !== 'string' || !/(Z|[+-]\d\d:?\d\d)$/.test(v)) return v;
  const ms = lireInstant(v, fuseau);
  if (ms === null) return v;
  return new Intl.DateTimeFormat('sv-SE', { timeZone: fuseau, dateStyle: 'short', timeStyle: 'medium' }).format(ms).replace(' ', 'T').replace(/:00$/, '');
}

/**
 * Enveloppe l'API d'un essai : { api, gestes() }. `api` se sert comme l'autre ; `gestes()` rend { gestes, ignores, trop }
 * depuis le début de l'essai, ou depuis qu'il a été remis à zéro. `avant` : notes d'un essai que celui-ci continue sur un
 * modèle plus récent (essai-suivi.js).
 */
export function noterLesGestes(api, avant = null) {
  const { moteur } = api;
  const { modele } = moteur;
  let gestes;
  let ignores; // ce qui a été fait et qu'aucune étape ne sait refaire, en phrases
  let trop;
  let connus; // identifiant → désignation
  const repartir = (refs) => {
    gestes = []; ignores = new Set(); trop = false;
    connus = new Map(Object.entries(refs ?? {}).map(([ref, { entity, id }]) => [`${entity}/${id}`, { ref }]));
  };
  repartir(api.traiter({ methode: 'POST', chemin: '/api/essai/reinitialiser', corps: {} }).corps.refs);
  if (avant) {
    const n = avant.notes();
    gestes = [...n.gestes]; ignores = new Set(n.ignores); trop = n.trop;
    for (const [cle, d] of n.connus) if (d.cree !== undefined) connus.set(cle, d);
  }

  const lireBrut = (entity, id) => { const enr = moteur.magasin.lire(entity, id); return enr && !enr._deleted ? enr : null; };
  /** Désignation d'un enregistrement ; null si rien ne le désigne dans un autre essai. */
  function designer(entity, id) {
    const connu = connus.get(`${entity}/${id}`);
    if (connu) return connu;
    const cle = modele.entities[entity]?.key;
    const valeur = cle ? lireBrut(entity, id)?.[cle] : undefined;
    return valeur === undefined || valeur === null || estObjet(valeur) ? null : { entity, key: valeur };
  }
  const fuseau = modele.app.locale?.timezone ?? 'UTC';
  /** Valeur telle que le moteur la garde, pour la comparer ; illisible, elle reste ce qu'elle est. */
  const norme = (entity, nom, v) => { try { return moteur.normaliser(entity, { [nom]: v })[nom]; } catch { return v; } };
  const objet = (entity) => { const l = modele.entities[entity]?.label; return l?.singular ?? l ?? entity; };

  /** Valeurs reçues → valeurs d'étape : les identifiants deviennent des désignations, ce qui n'a pas changé est tu. */
  function valeurs(entity, recues, avant = null) {
    const r = {};
    for (const [nom, v] of Object.entries(estObjet(recues) ? recues : {})) {
      const m = modele.entities[entity].members[nom];
      if (!m) continue;
      if (vide(v) && (avant ? vide(avant[nom]) : m.default === undefined)) continue;
      if (m.kind !== 'relation') {
        if (m.type === 'file' || m.type === 'image') { if (!egal(v?.id ?? v, avant?.[nom]?.id ?? avant?.[nom])) ignores.add(`Le fichier joint à « ${m.label ?? nom} » : ajoutez-le vous-même au scénario.`); continue; }
        if (!avant || !egal(norme(entity, nom, v), avant[nom])) r[nom] = m.type === 'datetime' ? heureLocale(v, fuseau) : v;
        continue;
      }
      if (m.composition) {
        const lignes = [v].flat().filter(estObjet);
        const dAvant = avant ? moteur.lies(entity, avant, nom, m) : null;
        if (!dAvant || dAvant.length !== lignes.length || !lignes.every((l, i) => Object.entries(l).every(([k, x]) => !modele.entities[m.target].members[k] || egal(vide(x) ? null : x?.id ?? x, vide(dAvant[i][k]) ? null : dAvant[i][k])))) r[nom] = lignes.map((l) => valeurs(m.target, l));
        continue;
      }
      const lien = (x) => {
        if (vide(x)) return null;
        const id = estObjet(x) ? x.id : x;
        if (!lireBrut(m.target, id)) return x; // déjà une clé, ou une valeur que l'application a refusée
        const d = designer(m.target, id);
        if (!d) ignores.add(`« ${m.label ?? nom} » : rien ne désigne ${objet(m.target)} choisi (ni clé, ni nom dans le jeu d'essai).`);
        return d && { [DESIGNE]: d };
      };
      const ids = (x) => [x].flat().filter((y) => !vide(y)).map((y) => (estObjet(y) ? y.id : y));
      if (avant && egal(ids(v), ids(avant[nom]))) continue;
      const lu = Array.isArray(v) ? v.map(lien) : lien(v);
      if (lu !== null || vide(v)) r[nom] = lu;
    }
    return r;
  }

  /** Geste d'une requête : { …geste } à compléter par la réponse, { ignore } en phrase, ou null (rien à noter). */
  function geste(methode, s, requete, corps) {
    const [quoi, a, b, id, verbe, transition, ...reste] = s;
    if (quoi === 'data' && b && !reste.length) {
      const entity = `${a}:${b}`;
      if (!modele.entities[entity]) return null;
      if (methode === 'POST' && !id) return { geste: 'create', entity, ...(requete.transition ? { transition: requete.transition } : {}), with: valeurs(entity, corps) };
      const avant = id ? lireBrut(entity, id) : null;
      const sur = (g) => {
        if (!avant) return null;
        const cible = designer(entity, id);
        return cible ? { ...g, entity, cible } : { ignore: `Un geste sur ${objet(entity)} que rien ne désigne (ni clé, ni nom dans le jeu d'essai).` };
      };
      if (methode === 'PATCH' && !verbe) return sur({ geste: 'update', with: valeurs(entity, corps, avant) });
      if (methode === 'DELETE' && !verbe) return sur({ geste: 'delete' });
      if (methode === 'POST' && verbe === 'transitions' && transition) return sur({ geste: 'transition', transition, with: valeurs(entity, corps?.values, avant) });
      return null;
    }
    if (quoi === 'settings' && b && !id) return methode === 'PUT' ? { geste: 'setting', setting: `${a}:${b}`, value: corps?.value } : methode === 'DELETE' ? { ignore: 'Le retour d\'un paramètre à sa valeur par défaut.' } : null;
    if (quoi === 'essai' && a === 'horloge' && methode === 'POST') return corps?.avancer ? { geste: 'wait', wait: corps.avancer } : { ignore: 'Un changement de date de l\'essai.' };
    if (quoi === 'essai' && a === 'evenement' && methode === 'POST') return { ignore: 'Un événement envoyé à la main.' };
    if (quoi === 'imports' && methode === 'POST') return { ignore: 'Une reprise de données.' };
    if (quoi === 'replacements' && methode === 'POST') return { ignore: 'Un remplacement déclaré ou arrêté.' };
    if ((quoi === 'services' || quoi === 'external') && methode !== 'GET') return { ignore: 'L\'appel d\'une API de l\'application.' };
    return null;
  }

  /** Raison d'un refus telle qu'une étape l'attend : la règle nommée, sinon le premier code. */
  const raison = (p) => { const e = p?.errors?.[0]; return e?.rule ?? e?.code ?? p?.code ?? true; };

  function traiter(demande) {
    const segments = String(demande.chemin).replace(/^\/+|\/+$/g, '').split('/').slice(1).map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
    const methode = demande.methode.toUpperCase();
    if (segments[0] === 'essai' && segments[1] === 'reinitialiser' && methode === 'POST') {
      const r = api.traiter(demande);
      if (r.status < 300) repartir(r.corps.refs);
      return r;
    }
    if (methode === 'GET') return api.traiter(demande);
    // Noter ne doit jamais gêner l'essai : un geste qu'on ne sait pas lire se dit, et l'application répond.
    let g;
    try { g = geste(methode, segments, demande.requete ?? {}, demande.corps); } catch { g = { ignore: 'Un geste que le studio n\'a pas su relire.' }; }
    const r = api.traiter(demande);
    if (!g || r.status === 401 || r.status >= 500) return r;
    if (g.ignore) { if (r.status < 300) ignores.add(g.ignore); return r; }
    if (gestes.length >= GESTES_MAX) { trop = true; return r; }
    if (g.geste !== 'wait') {
      const qui = [...moteur.annuaire.values()].find((u) => u.id === demande.identifiant || u.login === demande.identifiant);
      if (!qui) return r;
      g.as = qui.id;
    }
    if (r.status >= 300) g.refus = raison(r.corps);
    else if (g.geste === 'create' && r.corps?.id) connus.set(`${g.entity}/${r.corps.id}`, { cree: gestes.length });
    gestes.push(g);
    return r;
  }

  return { api: { ...api, traiter }, gestes: () => ({ gestes: [...gestes], ignores: [...ignores], trop }), notes: () => ({ gestes, ignores, trop, connus }) };
}

/** Gestes dont un geste a besoin : ceux qui créent les enregistrements qu'il cite. */
function besoins(g) {
  const r = new Set();
  const lire = (v) => { if (Array.isArray(v)) v.forEach(lire); else if (estObjet(v)) { if (v[DESIGNE]) { if (v[DESIGNE].cree !== undefined) r.add(v[DESIGNE].cree); } else Object.values(v).forEach(lire); } };
  lire(g.with);
  if (g.cible?.cree !== undefined) r.add(g.cible.cree);
  return r;
}

/**
 * Étapes d'un scénario du module : [{ etape, garde, manque? }], une par geste. `sans` : gestes écartés ; un geste qui
 * cite un enregistrement dont la création est écartée l'est aussi, et `manque` dit lequel. `noms` : noms déjà pris.
 */
export function etapesDesGestes(gestes, { module, sans = new Set(), noms = [], libelle = (e) => e }) {
  const local = (ref) => (ref.startsWith(`${module}:`) ? ref.slice(module.length + 1) : ref);
  const pris = new Set(noms);
  const crees = new Map();
  const cites = new Set(gestes.flatMap((g) => [...besoins(g)]));
  gestes.forEach((g, i) => {
    if (g.geste !== 'create' || (g.refus !== undefined && !cites.has(i))) return;
    const base = nomTechnique(libelle(g.entity)) ?? 'enregistrement';
    let nom = base;
    for (let n = 2; pris.has(nom); n += 1) nom = `${base}-${n}`;
    pris.add(nom);
    crees.set(i, nom);
  });
  const nomDe = (d) => (d.cree !== undefined ? crees.get(d.cree) : d.ref);
  const cible = (d) => nomDe(d) ?? { entity: local(d.entity), key: d.key };
  const ecrire = (v) => {
    if (Array.isArray(v)) return v.map(ecrire);
    if (!estObjet(v)) return v;
    if (v[DESIGNE]) { const nom = nomDe(v[DESIGNE]); return nom ? { ref: nom } : v[DESIGNE].key; }
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ecrire(x)]));
  };
  const ecartes = new Set(sans);
  return gestes.map((g, i) => {
    const manque = [...besoins(g)].find((n) => ecartes.has(n));
    if (manque !== undefined) ecartes.add(i);
    const valeurs = g.with && Object.keys(g.with).length ? { with: ecrire(g.with) } : {};
    const etape = {
      ...(g.as ? { as: g.as } : {}),
      ...(g.geste === 'create' ? { create: local(g.entity), ...(crees.has(i) ? { name: crees.get(i) } : {}), ...(g.transition ? { transition: g.transition } : {}), with: {} } : {}),
      ...(g.geste === 'transition' ? { transition: g.transition, on: cible(g.cible) } : {}),
      ...(g.geste === 'update' ? { update: cible(g.cible), with: {} } : {}),
      ...(g.geste === 'delete' ? { delete: cible(g.cible) } : {}),
      ...(g.geste === 'wait' ? { wait: g.wait } : {}),
      ...(g.geste === 'setting' ? { setting: local(g.setting), value: g.value } : {}),
      ...valeurs,
      ...(g.refus !== undefined ? { expect: { refused: typeof g.refus === 'string' ? local(g.refus) : g.refus } } : {}),
    };
    return { etape, garde: !ecartes.has(i), ...(manque !== undefined ? { manque } : {}) };
  });
}

/**
 * Fonctionnalité que montrent les gestes : celle du cycle de vie de l'objet le plus manipulé, sinon celle d'un de ses
 * écrans. { module, fonctionnalite }, ou null.
 */
export function fonctionnaliteDesGestes(gestes, modele) {
  const compte = new Map();
  for (const g of gestes) if (g.entity) compte.set(g.entity, (compte.get(g.entity) ?? 0) + 1);
  for (const [entity] of [...compte].sort((a, b) => b[1] - a[1])) {
    const f = modele.workflows.find((w) => w.entity === entity)?.feature ?? Object.values(modele.screens ?? {}).find((s) => s.entity === entity)?.feature;
    if (f) { const [module, fonctionnalite] = f.split(':'); return { module, fonctionnalite }; }
  }
  return null;
}
