#!/usr/bin/env node
// Comparaison différentielle d'un socle (spring-react, dotnet-react…) avec le moteur de référence : les mêmes
// requêtes sont envoyées aux deux serveurs, en mode essai, et leurs réponses comparées (statut, corps), aux
// identifiants près (enregistrements créés, et données d'essai appariées par `_ref` et clé métier). Les deux
// serveurs tournent déjà sur le même projet (outils/comparer-avec-reference.sh de chaque cible les lance).
//
//   node outils/comparer-reference.mjs [--reference http://127.0.0.1:18209] [--socle http://127.0.0.1:18201]
//                                      [--messages-libres] [--sans-processus] [--details]
//
// --messages-libres : un écart qui ne porte que sur le texte d'un message (`detail`, `errors[].message`), à
//   statut, `code`, chemins et codes d'erreur égaux, est compté à part (les messages par défaut ne sont pas
//   garantis mot pour mot : docs/contrat-api.md, « Erreurs »).
// --sans-processus : pour un socle qui n'a pas encore de moteur de processus (dotnet-react avant son étape 3) :
//   la partie « processus » n'est pas jouée, et ce qui en dépend dans les autres réponses est compté à part
//   (`_allowed.transitions` et `.unavailable`, `_approval`, enregistrements que la référence montre à un approbateur
//   attendu, parties à implémenter d'usage approver, reaction ou api).
//
// Les requêtes viennent du modèle (servi par /api/meta/app et /api/essai/personas) : pour chaque
// persona, lectures, listes (tri, filtre, recherche, pagination, fields, screen), valeurs par défaut,
// créations et modifications invalides membre par membre, suppressions ; puis, quand les entités de
// l'exemple gestion-salles sont là, des écritures valides et le processus : création suivie d'une transition,
// transitions (permises et refusées), circuits d'approbation, tâches, notifications, échéances, événements et réactions.
// Code de sortie : 0 sans écart non expliqué, 1 sinon.
import { parseArgs } from 'node:util';

const { values: options } = parseArgs({
  options: {
    reference: { type: 'string', default: 'http://127.0.0.1:18209' },
    socle: { type: 'string', default: 'http://127.0.0.1:18201' },
    'messages-libres': { type: 'boolean', default: false },
    'sans-processus': { type: 'boolean', default: false },
    details: { type: 'boolean', default: false },
  },
});

// Écarts expliqués : ils tiennent à un choix du socle signalé dans son AVANCEMENT.md, ou à ce que la
// spécification ne garantit pas. Ils sont comptés à part, jamais tus.
const RAISONS = {
  calcule: 'attribut calculé dans un filtre ou un tri : refusé par le socle (aucune colonne), évalué en mémoire par la référence',
  message: 'texte d\'un message par défaut (detail, errors[].message), à statut, code, chemins et codes égaux : non garanti mot pour mot (--messages-libres)',
  triIdentifiant: 'tri sur un identifiant : seul le caractère opaque des identifiants est garanti, les mêmes enregistrements viennent dans un autre ordre',
  permissions: 'processus absent (--sans-processus) : _allowed.transitions, _allowed.unavailable et _approval',
  approbateur: 'processus absent (--sans-processus) : enregistrement que la référence montre à son approbateur attendu',
  ilotsProcessus: 'processus absent (--sans-processus) : parties à implémenter d\'usage approver, reaction ou api',
};

/** Ce que sait la comparaison pour expliquer un écart : approbateurs attendus (référence), par persona et entité. */
const connu = { attentes: new Map() };

const copie = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const egales = (a, b) => differences(a, b).length === 0;

/** Retire `_allowed.transitions`, `_allowed.unavailable` et `_approval` d'un enregistrement ou d'une page. */
function sansPermissionsDeProcessus(corps) {
  const retirer = (enr) => {
    if (estObjet(enr?._allowed)) {
      delete enr._allowed.transitions;
      delete enr._allowed.unavailable;
    }
    if (estObjet(enr)) delete enr._approval;
  };
  const c = copie(corps);
  if (estObjet(c)) {
    retirer(c);
    if (Array.isArray(c.items)) c.items.forEach(retirer);
  }
  return c;
}

/** Retire les textes des messages, si les deux réponses ont le même statut, le même code et les mêmes erreurs. */
function sansMessages(reference, socle) {
  const a = reference.corps;
  const b = socle.corps;
  if (!estObjet(a) || !estObjet(b) || reference.status !== socle.status || a.code !== b.code) return null;
  const ea = a.errors ?? [];
  const eb = b.errors ?? [];
  if (!Array.isArray(ea) || !Array.isArray(eb) || ea.length !== eb.length) return null;
  if (ea.some((e, i) => e?.path !== eb[i]?.path || e?.code !== eb[i]?.code || e?.rule !== eb[i]?.rule)) return null;
  const nettoyer = (c) => {
    const r = copie(c);
    if (reference.status >= 400) delete r.detail;
    if (Array.isArray(r.errors)) r.errors = r.errors.map(({ message, ...reste }) => reste);
    return r;
  };
  return { reference: { ...reference, corps: nettoyer(a) }, socle: { ...socle, corps: nettoyer(b) } };
}

/** Entité visée par un chemin de données (`/api/data/m/E…` → `m:E`), et l'identifiant qui suit éventuellement. */
function cibleDuChemin(chemin) {
  const m = /^\/api\/data\/([^/]+)\/([^/?]+)(?:\/([^/?]+))?(?:\/([^/?]+))?/.exec(chemin);
  return m ? { entite: `${m[1]}:${m[2]}`, id: m[3], suite: m[4] } : null;
}

/**
 * Retire d'une paire de réponses ce qu'expliquent des différences connues ; rend les réponses à comparer
 * et les raisons retenues (sans réponses : l'écart entier est expliqué).
 */
function expliquer(reference, socle, { methode, chemin, requete = {}, persona = null } = {}) {
  if (reference.status === 200 && socle.status === 400 && /attribut calculé/.test(socle.corps?.detail ?? '')) return { raisons: [RAISONS.calcule] };
  if (egales(reference, socle)) return { reference, socle, raisons: [] };
  const raisons = [];
  let [a, b] = [reference, socle];

  if (options['sans-processus']) {
    if (chemin === '/api/essai/non-implementes' && Array.isArray(b.corps?.items)) {
      const items = b.corps.items.filter((x) => !['approver', 'reaction', 'api'].includes(x.usage));
      if (items.length !== b.corps.items.length) {
        b = { ...b, corps: { ...b.corps, items } };
        raisons.push(RAISONS.ilotsProcessus);
      }
    }
    const [pa, pb] = [{ ...a, corps: sansPermissionsDeProcessus(a.corps) }, { ...b, corps: sansPermissionsDeProcessus(b.corps) }];
    if (differences(pa, pb).length < differences(a, b).length) {
      [a, b] = [pa, pb];
      raisons.push(RAISONS.permissions);
    }
    // Ce que la référence montre à un approbateur attendu : sans processus, le socle ne le montre pas.
    const cible = ['GET', 'PATCH', 'DELETE'].includes(methode) ? cibleDuChemin(chemin) : null;
    const parEntite = persona && cible ? connu.attentes.get(persona) : null;
    // Une liste liée (…/{id}/{relation}) montre une autre entité : toutes les attentes de la persona comptent.
    const attendus = !parEntite ? null : cible.suite ? new Set([...parEntite.values()].flatMap((x) => [...x])) : parEntite.get(cible.entite);
    if (attendus?.size && !egales(a, b)) {
      const montre = (c) => (Array.isArray(c?.items) ? c.items.some((x) => attendus.has(x?.id)) : attendus.has(c?.id));
      const lecture = cible.id && !cible.suite && cible.id !== 'aggregate' && cible.id !== 'defaults';
      if ((lecture && attendus.has(cible.id)) || cible.id === 'aggregate' || montre(a.corps) || a.corps?.total !== b.corps?.total) {
        return { raisons: [...raisons, RAISONS.approbateur] };
      }
    }
  }

  // Tri sur un identifiant : mêmes enregistrements, ordre propre à chaque serveur.
  const tri = String(requete.sort ?? '').split(',').map((x) => x.replace(/^-/, '').trim());
  if (tri.some((t) => t === 'id' || t.endsWith('.id')) && Array.isArray(a.corps?.items) && Array.isArray(b.corps?.items) && a.status === b.status) {
    const range = (c) => ({ ...c, items: [...c.items].sort((x, y) => String(x?.id).localeCompare(String(y?.id))) });
    const [ta, tb] = [{ ...a, corps: range(a.corps) }, { ...b, corps: range(b.corps) }];
    if (egales(ta, tb)) return { raisons: [...raisons, RAISONS.triIdentifiant] };
  }

  if (options['messages-libres'] && !egales(a, b)) {
    const nettoyees = sansMessages(a, b);
    if (nettoyees && differences(nettoyees.reference, nettoyees.socle).length < differences(a, b).length) {
      [a, b] = [nettoyees.reference, nettoyees.socle];
      raisons.push(RAISONS.message);
    }
  }
  return egales(a, b) ? { raisons } : { reference: a, socle: b, raisons };
}

/**
 * Réponses dont les éléments portent des identifiants propres à chaque serveur (circuits, notifications,
 * événements, échecs) : ils sont appariés par position, comme ceux des enregistrements créés.
 */
const IDENTIFIANTS_PROPRES = /^\/api\/(tasks|notifications|essai\/(evenements|notifications|echecs|evenement))(\/|$|\?)/;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// ---------------------------------------------------------------- appels

async function appel(base, methode, chemin, { requete = {}, corps, persona = null, type: typeEnvoye = 'application/json' } = {}) {
  const url = new URL(chemin, base);
  for (const [nom, valeur] of Object.entries(requete)) if (valeur !== undefined && valeur !== null) url.searchParams.set(nom, String(valeur));
  const entetes = { accept: 'application/json' };
  if (persona) entetes.authorization = `Basic ${Buffer.from(`${persona}:x`).toString('base64')}`;
  let body;
  if (corps !== undefined) {
    entetes['content-type'] = typeEnvoye;
    body = typeof corps === 'string' ? corps : JSON.stringify(corps);
  }
  const reponse = await fetch(url, { method: methode, headers: entetes, body });
  const type = (reponse.headers.get('content-type') ?? '').split(';')[0];
  const texte = Buffer.from(await reponse.arrayBuffer());
  let lu = null;
  if (type.endsWith('json')) lu = texte.length ? JSON.parse(texte.toString('utf8')) : null;
  else if (texte.length) lu = { contenu: texte.toString('base64'), type };
  return { status: reponse.status, corps: lu };
}

/**
 * Les deux serveurs, et la correspondance entre les identifiants qu'ils donnent aux enregistrements
 * créés pendant la comparaison (ceux des données d'essai sont les mêmes de part et d'autre).
 */
class Paire {
  constructor() {
    this.versSocle = new Map();
    this.versReference = new Map();
    // Identifiants des données d'essai : seul leur caractère opaque est garanti (docs/execution.md, « Données »),
    // une cible peut donc les dériver autrement que la référence. Ils sont appariés une fois (par `_ref` et par
    // clé métier) et gardés d'une réinitialisation à l'autre, puisque chaque serveur les redonne à l'identique.
    this.fixes = { versSocle: new Map(), versReference: new Map() };
    this.apparies = new Set(); // identifiants (côté référence) des données d'essai appariés, mêmes identifiants compris
    this.comparaisons = 0;
    this.ecarts = [];
    this.expliques = new Map();
  }

  oublier() {
    this.versSocle = new Map(this.fixes.versSocle);
    this.versReference = new Map(this.fixes.versReference);
  }

  associer(idReference, idSocle, { fixe = false } = {}) {
    if (typeof idReference !== 'string' || typeof idSocle !== 'string') return;
    if (fixe) this.apparies.add(idReference);
    if (idReference === idSocle) return;
    this.versSocle.set(idReference, idSocle);
    this.versReference.set(idSocle, idReference);
    if (fixe) {
      this.fixes.versSocle.set(idReference, idSocle);
      this.fixes.versReference.set(idSocle, idReference);
    }
  }

  /** Apparie les enregistrements nommés (`_ref`) que rendent les deux réinitialisations. */
  associerLesRefs(reference, socle) {
    for (const [nom, r] of Object.entries(reference?.refs ?? {})) this.associer(r?.id, socle?.refs?.[nom]?.id, { fixe: true });
  }

  /** Remplace, dans une valeur, des identifiants selon une table (identifiant entier, ou ses six derniers caractères en fin de texte). */
  static traduire(v, table) {
    if (Array.isArray(v)) return v.map((x) => Paire.traduire(x, table));
    if (estObjet(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Paire.traduire(x, table)]));
    if (typeof v !== 'string') return v;
    if (table.has(v)) return table.get(v);
    let texte = v;
    for (const [de, vers] of table) {
      if (texte.includes(de)) texte = texte.split(de).join(vers);
      else if (texte.endsWith(` ${de.slice(-6)}`)) texte = `${texte.slice(0, -6)}${vers.slice(-6)}`;
    }
    return texte;
  }

  /** Envoie la même requête aux deux serveurs et compare les réponses. */
  async comparer(libelle, methode, chemin, appelOptions = {}) {
    const versSocle = (v) => Paire.traduire(v, this.versSocle);
    const reference = await appel(options.reference, methode, chemin, appelOptions);
    const socle = await appel(options.socle, methode, versSocle(chemin), {
      ...appelOptions,
      requete: versSocle(appelOptions.requete ?? {}),
      corps: appelOptions.corps === undefined ? undefined : versSocle(appelOptions.corps),
    });
    if (reference.status === 201 && socle.status === 201) this.associer(reference.corps?.id, socle.corps?.id);
    // Lignes de composition créées avec l'enregistrement (ou par une modification) : appariées par rang.
    if ((reference.status === 201 && socle.status === 201) || (methode === 'PATCH' && reference.status === 200 && socle.status === 200)) this.apparierLesLignes(reference.corps, socle.corps);
    if (chemin === '/api/essai/reinitialiser' && reference.status === 200 && socle.status === 200) this.associerLesRefs(reference.corps, socle.corps);
    if (IDENTIFIANTS_PROPRES.test(chemin)) this.apparier(reference.corps, socle.corps);
    const vu = { status: socle.status, corps: Paire.traduire(socle.corps, this.versReference) };
    this.comparaisons += 1;
    const explication = expliquer({ status: reference.status, corps: reference.corps }, vu, { methode, chemin, requete: appelOptions.requete, persona: appelOptions.persona });
    for (const raison of explication.raisons) this.expliques.set(raison, (this.expliques.get(raison) ?? 0) + 1);
    if (!explication.reference) return { reference, socle: vu };
    for (const ecart of differences(explication.reference, explication.socle)) {
      this.ecarts.push({ libelle, requete: `${methode} ${chemin}${appelOptions.requete ? ` ${JSON.stringify(appelOptions.requete)}` : ''}${appelOptions.persona ? ` (${appelOptions.persona})` : ''}`, ...ecart });
    }
    return { reference, socle: vu };
  }

  /** Apparie par position les identifiants propres des éléments (id, eventId ; « circuit.étape » pour une tâche). */
  apparier(reference, socle) {
    const elements = (corps) => (Array.isArray(corps?.items) ? corps.items : estObjet(corps) ? [corps] : []);
    const [a, b] = [elements(reference), elements(socle)];
    a.slice(0, b.length).forEach((x, i) => {
      for (const champ of ['id', 'eventId']) {
        const [de, vers] = [String(x?.[champ] ?? ''), String(b[i]?.[champ] ?? '')];
        const [racineDe, racineVers] = [de.split('.')[0], vers.split('.')[0]];
        if (UUID.test(racineDe) && UUID.test(racineVers) && !this.versSocle.has(racineDe) && !this.versReference.has(racineVers)) this.associer(racineDe, racineVers);
      }
    });
  }

  /** Apparie par rang les identifiants encore inconnus des lignes (tableaux d'objets à id) d'un enregistrement écrit. */
  apparierLesLignes(reference, socle) {
    if (!estObjet(reference) || !estObjet(socle)) return;
    for (const [cle, lignes] of Object.entries(reference)) {
      if (!Array.isArray(lignes) || !Array.isArray(socle[cle]) || lignes.length !== socle[cle].length) continue;
      lignes.forEach((x, i) => {
        const [de, vers] = [String(x?.id ?? ''), String(socle[cle][i]?.id ?? '')];
        if (UUID.test(de) && UUID.test(vers) && !this.versSocle.has(de) && !this.versReference.has(vers)) this.associer(de, vers);
      });
    }
  }

  async reinitialiser(corps = {}) {
    this.oublier();
    await this.comparer('réinitialisation', 'POST', '/api/essai/reinitialiser', { corps });
  }
}

/** Différences entre deux valeurs JSON (l'ordre des clés d'un objet ne compte pas). */
function differences(a, b, chemin = '') {
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return [{ chemin: chemin || '(racine)', reference: `${a.length} élément(s)`, socle: `${b.length} élément(s)`, detail: { reference: a, socle: b } }];
    return a.flatMap((x, i) => differences(x, b[i], chemin ? `${chemin}.${i}` : String(i)));
  }
  if (estObjet(a) && estObjet(b)) {
    const cles = [...new Set([...Object.keys(a), ...Object.keys(b)])];
    return cles.flatMap((k) => {
      const sous = chemin ? `${chemin}.${k}` : k;
      if (!(k in a)) return [{ chemin: sous, reference: '(absent)', socle: b[k] }];
      if (!(k in b)) return [{ chemin: sous, reference: a[k], socle: '(absent)' }];
      return differences(a[k], b[k], sous);
    });
  }
  return JSON.stringify(a) === JSON.stringify(b) ? [] : [{ chemin: chemin || '(racine)', reference: a, socle: b }];
}

// ---------------------------------------------------------------- valeurs d'essai

/** Valeur d'un autre type que celui d'un membre : la conversion doit la refuser. */
function valeurMalFormee(m) {
  if (m.kind === 'relation') return m.relation === 'manyToOne' || m.relation === 'oneToOne' ? 12 : 'pas-une-liste';
  return { text: 12, email: 12, phone: 12, url: 12, enum: 12, integer: 1.5, decimal: 'douze', amount: 'douze', boolean: 'oui', date: '2027-13-45', datetime: 'demain', time: '25:99', file: 'inconnu', image: 'inconnu' }[m.type] ?? null;
}

/**
 * Valeur bien formée suivie d'une fin de ligne (sans fin de ligne d'abord, pour témoin) : la référence ancre les formats
 * sur la fin réelle du texte, le $ de Java (sans MULTILINE) correspondait aussi juste avant un saut de ligne final.
 */
function valeursAvecFinDeLigne(m) {
  const base = m.kind === 'attribute' && !m.computed ? { email: 'a@b.cd', phone: '+221 77 000', url: 'https://x.org' }[m.type] : undefined;
  return base === undefined ? [] : ['', '\n', '\r\n', '\r', '\u2028'].map((fin) => base + fin);
}

/** Valeur bien formée mais hors des règles du membre (forme, bornes, énumération), ou undefined. */
function valeurHorsRegles(m) {
  if (m.kind !== 'attribute' || m.computed) return undefined;
  if (m.type === 'email') return 'pas une adresse';
  if (m.type === 'enum') return 'INCONNU';
  if (m.type === 'integer' || m.type === 'decimal' || m.type === 'amount') return m.min !== undefined ? -1000000 : 10 ** 12;
  if (m.type === 'text') return 'x'.repeat((m.maxLength ?? 0) + 1) || '';
  return undefined;
}

// ---------------------------------------------------------------- comparaisons

async function comparerLeGeneral(paire) {
  await paire.comparer('méta publique', 'GET', '/api/meta/public');
  await paire.comparer('document OpenAPI sans authentification', 'GET', '/api/openapi.json');
  await paire.comparer('personas', 'GET', '/api/essai/personas');
  await paire.comparer('sans authentification', 'GET', '/api/meta/session');
  await paire.comparer('persona inconnu', 'GET', '/api/meta/session', { persona: 'inconnu' });
  await paire.comparer('chemin inconnu', 'GET', '/api/inconnu', { persona: 'awa' });
  await paire.comparer('méthode non admise', 'DELETE', '/api/meta/public');
  await paire.comparer('méthode non admise (données)', 'PUT', '/api/data/reservations/Salle', { persona: 'awa', corps: {} });
  await paire.comparer('entité inconnue', 'GET', '/api/data/reservations/Inconnue', { persona: 'awa' });
  await paire.comparer('corps illisible', 'POST', '/api/data/reservations/Salle', { persona: 'fatou', corps: '{ pas du json' });
  await paire.comparer('corps qui n\'est pas un objet', 'POST', '/api/data/reservations/Salle', { persona: 'fatou', corps: [1, 2] });
  // Le corps se lit avant toute résolution (docs/contrat-api.md, « Authentification », écart 42 de dotnet-react) :
  // illisible ou fait de blancs, il vaut 400 même sur un chemin inconnu, une méthode non admise ou sans authentification.
  await paire.comparer('corps fait de blancs', 'POST', '/api/data/reservations/Salle', { persona: 'fatou', corps: ' \n\t ' });
  await paire.comparer('corps illisible sur un chemin inconnu', 'POST', '/api/inconnu', { persona: 'awa', corps: '{ pas du json' });
  await paire.comparer('corps fait de blancs sur un chemin inconnu', 'POST', '/api/inconnu', { persona: 'awa', corps: '  ' });
  await paire.comparer('corps illisible, méthode non admise', 'PUT', '/api/data/reservations/Salle', { persona: 'awa', corps: '{' });
  await paire.comparer('corps illisible sans authentification', 'POST', '/api/data/reservations/Salle', { corps: '{ pas du json' });
  await paire.comparer('corps vide sur un chemin inconnu', 'POST', '/api/inconnu', { persona: 'awa', corps: '' });
  // Quel que soit le type déclaré : un corps « formulaire » se lit aussi comme du JSON, en PUT et PATCH comme en POST
  // (le FormContentFilter de Spring Boot le consommait avant le contrôleur).
  const formulaire = 'application/x-www-form-urlencoded';
  for (const methode of ['POST', 'PATCH', 'PUT']) {
    await paire.comparer(`corps illisible déclaré formulaire (${methode})`, methode, '/api/data/reservations/Salle', { persona: 'fatou', corps: '{ pas du json', type: formulaire });
    await paire.comparer(`corps formulaire sur un chemin inconnu (${methode})`, methode, '/api/inconnu', { persona: 'awa', corps: 'a=b', type: formulaire });
  }
  await paire.comparer('écran inconnu', 'POST', '/api/screens/reservations/inconnu/conditions', { persona: 'awa', corps: {} });
  await paire.comparer('résoudre une clé inconnue', 'POST', '/api/essai/resoudre', { corps: { entity: 'reservations:Salle', key: 'Inconnue' } });
  await paire.comparer('observer un enregistrement absent', 'POST', '/api/essai/observer', { corps: { entity: 'reservations:Salle', id: '00000000-0000-4000-8000-00000000ffff', paths: ['nom'] } });
  await paire.comparer('non implémentés', 'GET', '/api/essai/non-implementes');
  // Pagination : seule l'écriture décimale ASCII est lue (Number() de la référence) ; « ١٢ » ou « ５ » sont illisibles.
  await paire.comparer('pagination en chiffres arabes-indiens', 'GET', '/api/notifications', { persona: 'awa', requete: { page: '١٢', size: '١' } });
  await paire.comparer('pagination en chiffres pleine chasse', 'GET', '/api/notifications', { persona: 'awa', requete: { page: '２', size: '1' } });
}

/** Identifiants de tous les enregistrements, vus par le système (observer, résoudre ne suffisent pas : on liste en gestionnaire de tout). */
async function enregistrementsDe(paire, entites, personas) {
  const ids = new Map();
  for (const ref of Object.keys(entites)) {
    const vus = new Set();
    for (const persona of personas) {
      const r = await appel(options.reference, 'GET', `/api/data/${ref.replace(':', '/')}`, { persona, requete: { size: 200 } });
      for (const item of r.corps?.items ?? []) vus.add(item.id);
    }
    ids.set(ref, [...vus]);
  }
  return ids;
}

/**
 * Apparie les identifiants des données d'essai des deux serveurs par leur clé métier : la clé est lue sur la
 * référence (`/api/essai/observer`), puis résolue sur le socle (`/api/essai/resoudre`). Rend le nombre
 * d'enregistrements qui n'ont pu être appariés (sans clé ni `_ref`, ou clé inconnue du socle) : leurs écarts
 * d'identifiant restent visibles.
 */
async function apparierLesDonnees(paire, meta, tous) {
  let orphelins = 0;
  for (const [ref, ids] of tous) {
    const cle = meta.toutes[ref]?.key;
    for (const id of ids) {
      if (paire.apparies.has(id)) continue;
      if (typeof cle !== 'string') { orphelins += 1; continue; }
      const vu = await appel(options.reference, 'POST', '/api/essai/observer', { corps: { entity: ref, id, paths: [cle] } });
      let valeur = vu.corps?.values?.[cle];
      if (estObjet(valeur)) valeur = valeur.key ?? null;
      const r = valeur === null || valeur === undefined ? null : await appel(options.socle, 'POST', '/api/essai/resoudre', { corps: { entity: ref, key: valeur } });
      if (r?.status === 200 && typeof r.corps?.id === 'string') paire.associer(id, r.corps.id, { fixe: true });
      else orphelins += 1;
    }
  }
  // Lignes des compositions (sans clé ni `_ref`) : appariées par leur rang sous un parent apparié, lues sans
  // contrôle de droits des deux côtés (`/api/essai/observer`, enregistrements liés dans l'ordre de création), y
  // compris sous un parent qui a le même identifiant des deux côtés. L'appariement est gardé d'une réinitialisation
  // à l'autre : il suppose que chaque serveur redonne les mêmes identifiants aux lignes (le socle Java les tirait au
  // hasard à chaque réinitialisation, d'où l'ancien écart `lignes.N.id` de suivi-achats).
  for (const [ref, ids] of tous) {
    const compositions = Object.entries(meta.toutes[ref]?.members ?? {})
      .filter(([, m]) => m.kind === 'relation' && m.composition).map(([nom]) => nom);
    if (!compositions.length) continue;
    for (const id of ids) {
      const idSocle = paire.fixes.versSocle.get(id) ?? id;
      const lire = (base, ident) => appel(base, 'POST', '/api/essai/observer', { corps: { entity: ref, id: ident, paths: compositions } });
      const [a, b] = [await lire(options.reference, id), await lire(options.socle, idSocle)];
      for (const nom of compositions) {
        const lignes = (r) => [r.corps?.values?.[nom]].flat().filter((x) => estObjet(x));
        const [la, lb] = [lignes(a), lignes(b)];
        la.forEach((ligne, rang) => {
          if (lb[rang] && !paire.apparies.has(ligne.id)) paire.associer(ligne.id, lb[rang].id, { fixe: true });
        });
      }
    }
  }
  paire.oublier();
  orphelins = [...tous.values()].flat().filter((id) => !paire.apparies.has(id)).length;
  return orphelins;
}

async function comparerLesLectures(paire, persona, meta, tous) {
  const chemin = (ref) => `/api/data/${ref.replace(':', '/')}`;
  await paire.comparer('session', 'GET', '/api/meta/session', { persona });
  await paire.comparer('métadonnées', 'GET', '/api/meta/app', { persona });
  await paire.comparer('document OpenAPI', 'GET', '/api/openapi.json', { persona });
  for (const [ref, ids] of tous) {
    const e = meta.toutes[ref];
    const lister = (libelle, requete) => paire.comparer(`${ref} : ${libelle}`, 'GET', chemin(ref), { persona, requete });
    await lister('liste', {});
    for (const requete of [{ size: 2, page: 2 }, { size: 0 }, { size: 500 }, { page: -1 }, { page: 'x', size: 'y' }, { size: 1, page: 99 }]) await lister('pagination', requete);
    const membres = Object.entries(e.members).filter(([, m]) => !m.hidden);
    for (const [nom, m] of membres) {
      if (m.kind === 'relation' && m.relation !== 'manyToOne') continue;
      await lister('tri', { sort: nom });
      await lister('tri', { sort: `-${nom}` });
      if (m.kind === 'relation') await lister('tri à travers une relation', { sort: `${nom}.id,-${nom}` });
    }
    await lister('tri', { sort: 'inconnu' });
    await lister('tri sur plusieurs clés', { sort: membres.filter(([, m]) => m.kind === 'attribute').map(([n]) => n).slice(0, 3).reverse().join(',') });
    for (const q of ['a', 'É', 'ba', 'zzz', '%', '_', ' ']) await lister('recherche', { q });
    // Recherche sur des morceaux du texte d'affichage (enregistré ou calculé) des premiers enregistrements que voit
    // la persona, tels quels et en capitales, sans écran puis avec chaque écran de l'entité (chemins `search`).
    const vus = (await appel(options.reference, 'GET', chemin(ref), { persona, requete: { size: 3 } })).corps?.items ?? [];
    const morceaux = new Set();
    for (const d of vus.map((x) => x?._display).filter((d) => typeof d === 'string' && d.length > 3)) {
      for (const q of [d, d.toUpperCase(), d.slice(2, -1), d.slice(Math.floor(d.length / 2)).toUpperCase()]) morceaux.add(q);
    }
    for (const q of morceaux) await lister('recherche sur le texte d\'affichage', { q });
    // Caractère NUL (U+0000), que PostgreSQL refuse dans un texte : la recherche ne trouve rien, sans 500. Un
    // filtre qui en contient est refusé par une cible (400, docs/contrat-api.md) et servi par la référence, qui ne
    // le contrôle pas : il est éprouvé par les tests du socle (CaractereNulTest), pas ici.
    for (const q of ['\u0000', `${[...morceaux][0] ?? 'a'}\u0000`]) await lister('recherche avec un caractère NUL', { q });
    for (const [ecran, decrit] of Object.entries(meta.ecrans)) {
      if (decrit?.entity !== ref) continue;
      for (const q of ['a', ...[...morceaux].slice(0, 2)]) await lister('screen et recherche', { screen: ecran, q });
    }
    const premier = (await appel(options.reference, 'GET', chemin(ref), { persona: 'fatou', requete: { size: 1 } })).corps?.items?.[0] ?? {};
    for (const [nom, m] of membres) {
      if (m.kind === 'relation' && m.relation !== 'manyToOne') continue;
      const valeur = estObjet(premier[nom]) ? premier[nom].id : premier[nom] ?? null;
      await lister('filtre ==', { filter: JSON.stringify({ '==': [{ var: nom }, valeur] }) });
      await lister('filtre !', { filter: JSON.stringify({ '!': { var: nom } }) });
      if (m.type === 'integer' || m.type === 'datetime' || m.type === 'text') await lister('filtre <', { filter: JSON.stringify({ '<': [{ var: nom }, valeur] }) });
      if (m.kind === 'relation') await lister('filtre à travers une relation', { filter: JSON.stringify({ '!=': [{ var: `${nom}.id` }, null] }) });
    }
    for (const filtre of ['{ illisible', JSON.stringify({ var: 'inconnu' }), JSON.stringify({ map: [[1], { var: '' }] }), JSON.stringify({ '==': [{ var: 'id' }, ids[0] ?? null] }), JSON.stringify({ in: [{ var: 'id' }, ids.slice(0, 2)] }), JSON.stringify({ '+': [1] })]) {
      await lister('filtre', { filter: filtre });
    }
    await lister('fields', { fields: membres.slice(0, 2).map(([n]) => n).join(',') });
    await lister('fields à travers une relation', { fields: membres.filter(([, m]) => m.kind === 'relation' && m.relation === 'manyToOne').map(([n]) => `${n},${n}._display,${n}.id`).join(',') || 'id' });
    for (const ecran of Object.keys(meta.ecrans)) await lister('screen', { screen: ecran });
    for (const id of ids) {
      await paire.comparer(`${ref} : lecture`, 'GET', `${chemin(ref)}/${id}`, { persona });
      for (const [nom, m] of membres) {
        if (m.kind === 'relation' && m.relation === 'oneToMany') await paire.comparer(`${ref} : liste liée`, 'GET', `${chemin(ref)}/${id}/${nom}`, { persona, requete: { sort: '-debut' } });
      }
    }
    // Agrégats : chaque membre regroupable, chaque mesure admise, tri, limite, filtre, et les refus.
    const agreger = (libelle, requete) => paire.comparer(`${ref} : agrégat ${libelle}`, 'GET', `${chemin(ref)}/aggregate`, { persona, requete });
    await agreger('sans regroupement', { measure: 'count' });
    for (const [nom, m] of membres) {
      if (m.kind === 'relation') {
        if (m.relation === 'manyToOne' || m.relation === 'oneToOne') {
          await agreger('par relation', { group: nom, measure: 'count', sort: '-count' });
          await agreger('valeurs distinctes', { measure: `countDistinct:${nom}` });
        }
        continue;
      }
      if (m.type === 'date' || m.type === 'datetime') {
        for (const g of ['day', 'month', 'year']) await agreger('par période', { group: `${g}:${nom}`, measure: 'count', sort: `-${g}:${nom}` });
      } else if (['enum', 'boolean', 'integer', 'email'].includes(m.type) || (m.type === 'text' && !m.multiline)) {
        await agreger('par valeur', { group: nom, measure: 'count', limit: 3 });
      } else {
        await agreger('regroupement refusé', { group: nom, measure: 'count' });
      }
      if (['integer', 'decimal', 'amount'].includes(m.type)) await agreger('mesures', { measure: `sum:${nom},avg:${nom},min:${nom},max:${nom}` });
      if (['date', 'datetime', 'time'].includes(m.type)) await agreger('bornes', { measure: `min:${nom},max:${nom}` });
    }
    const relations = membres.filter(([, m]) => m.kind === 'relation' && m.relation === 'manyToOne').map(([n]) => n);
    if (relations.length) await agreger('deux regroupements', { group: relations.slice(0, 2).join(','), measure: 'count', filter: JSON.stringify({ '!=': [{ var: relations[0] }, null] }) });
    // Chemins au-delà d'une relation : affichage de la cible, autre attribut, membre inconnu (agrégats et listes).
    for (const nom of relations) {
      const cible = meta.toutes[e.members[nom].target];
      if (!cible) continue;
      const attributs = Object.entries(cible.members).filter(([, m]) => !m.hidden && m.kind === 'attribute').map(([n]) => n);
      for (const a of [...new Set([cible.display, attributs.find((n) => n !== cible.display)].filter(Boolean))]) {
        const c = `${nom}.${a}`;
        await agreger('à travers une relation', { group: c, measure: 'count' });
        await agreger('filtre à travers une relation', { measure: 'count', filter: JSON.stringify({ '!=': [{ var: c }, null] }) });
        await lister('tri à travers une relation', { sort: c });
        await lister('filtre à travers une relation', { filter: JSON.stringify({ '!=': [{ var: c }, null] }) });
        await lister('fields à travers une relation', { fields: `${nom},${c}` });
      }
      await agreger('membre inconnu à travers une relation', { measure: 'count', filter: JSON.stringify({ '==': [{ var: `${nom}.inconnu` }, 1] }) });
      await lister('membre inconnu à travers une relation', { filter: JSON.stringify({ '==': [{ var: `${nom}.inconnu` }, 1] }) });
    }
    for (const requete of [{}, { measure: 'total' }, { measure: 'count', limit: '0' }, { measure: 'count', group: 'inconnu' }, { measure: 'count', sort: 'inconnu' }, { measure: 'count', filter: '{ illisible' }]) {
      await agreger('refusé', requete);
    }
    await paire.comparer(`${ref} : lecture inconnue`, 'GET', `${chemin(ref)}/00000000-0000-4000-8000-00000000ffff`, { persona });
    await paire.comparer(`${ref} : lecture d'un identifiant mal formé`, 'GET', `${chemin(ref)}/pas-un-uuid`, { persona });
    await paire.comparer(`${ref} : relation inconnue`, 'GET', `${chemin(ref)}/${ids[0] ?? 'x'}/inconnue`, { persona });
    await paire.comparer(`${ref} : valeurs par défaut`, 'GET', `${chemin(ref)}/defaults`, { persona });
  }
}

async function comparerLesEcrituresRefusees(paire, persona, meta, tous) {
  const chemin = (ref) => `/api/data/${ref.replace(':', '/')}`;
  for (const [ref, ids] of tous) {
    const e = meta.toutes[ref];
    const membres = Object.entries(e.members).filter(([, m]) => !m.hidden);
    await paire.comparer(`${ref} : création vide`, 'POST', chemin(ref), { persona, corps: {} });
    await paire.comparer(`${ref} : validation à blanc`, 'POST', `${chemin(ref)}/validate`, { persona, corps: {} });
    await paire.comparer(`${ref} : membre inconnu`, 'POST', chemin(ref), { persona, corps: { inconnu: 1 } });
    for (const [nom, m] of membres) {
      await paire.comparer(`${ref} : création mal formée (${nom})`, 'POST', chemin(ref), { persona, corps: { [nom]: valeurMalFormee(m) } });
      const hors = valeurHorsRegles(m);
      if (hors !== undefined) await paire.comparer(`${ref} : validation hors règles (${nom})`, 'POST', `${chemin(ref)}/validate`, { persona, corps: { [nom]: hors } });
      for (const v of valeursAvecFinDeLigne(m)) {
        await paire.comparer(`${ref} : validation, fin de ligne finale (${nom}, ${JSON.stringify(v)})`, 'POST', `${chemin(ref)}/validate`, { persona, corps: { [nom]: v } });
      }
    }
    for (const id of ids) {
      await paire.comparer(`${ref} : modification vide`, 'PATCH', `${chemin(ref)}/${id}`, { persona, corps: {} });
      await paire.comparer(`${ref} : modification vide déclarée formulaire`, 'PATCH', `${chemin(ref)}/${id}`, { persona, corps: {}, type: 'application/x-www-form-urlencoded' });
      await paire.comparer(`${ref} : version périmée`, 'PATCH', `${chemin(ref)}/${id}`, { persona, corps: { _version: 999 } });
      for (const [nom, m] of membres) {
        await paire.comparer(`${ref} : modification mal formée (${nom})`, 'PATCH', `${chemin(ref)}/${id}`, { persona, corps: { [nom]: valeurMalFormee(m) } });
        await paire.comparer(`${ref} : modification à vide (${nom})`, 'PATCH', `${chemin(ref)}/${id}`, { persona, corps: { [nom]: null } });
        const hors = valeurHorsRegles(m);
        if (hors !== undefined) await paire.comparer(`${ref} : modification hors règles (${nom})`, 'PATCH', `${chemin(ref)}/${id}`, { persona, corps: { [nom]: hors } });
        if (m.kind === 'relation' && m.relation === 'manyToOne') {
          await paire.comparer(`${ref} : relation vers un enregistrement absent (${nom})`, 'PATCH', `${chemin(ref)}/${id}`, { persona, corps: { [nom]: '00000000-0000-4000-8000-00000000ffff' } });
        }
      }
      // Une écriture qui réussit d'un côté a pu changer l'état : on repart des données d'essai.
      await paire.reinitialiser();
      const { reference } = await paire.comparer(`${ref} : suppression`, 'DELETE', `${chemin(ref)}/${id}`, { persona });
      if (reference.status < 300) {
        await paire.comparer(`${ref} : lecture après suppression`, 'GET', `${chemin(ref)}/${id}`, { persona });
        await paire.comparer(`${ref} : liste après suppression`, 'GET', chemin(ref), { persona });
      }
      await paire.reinitialiser();
    }
  }
}

/** Écritures valides propres à l'exemple gestion-salles : création, lecture, modification, conflits, suppression. */
async function comparerGestionSalles(paire, meta, personas) {
  if (!meta.toutes['reservations:Reservation'] || !meta.toutes['reservations:Salle']) return;
  const resoudre = async (entity, key) => (await appel(options.reference, 'POST', '/api/essai/resoudre', { corps: { entity, key } })).corps.id;
  await paire.reinitialiser();
  const baobab = await resoudre('reservations:Salle', 'Baobab');
  const teranga = await resoudre('reservations:Salle', 'Teranga');
  const reunion = await resoudre('reservations:TypeSalle', 'REUNION');
  const R = '/api/data/reservations/Reservation';
  const S = '/api/data/reservations/Salle';
  const T = '/api/data/reservations/TypeSalle';

  // Règles appelées par le filtre d'une liste ou d'un agrégat (c'est ainsi que le calendrier appelle la sienne,
  // docs/expressions.md) : inconnue, à implémenter sans être un filtre (directe ou par un appel), currentUser sans
  // attribut → 400 ; filtre, condition, currentUser avec field → admis. Relecture adverse de décembre 2026.
  for (const regle of ['reservations:inconnue', 'aTraiter', 'reservations:pasDeChevauchement', 'reservations:chefDuDemandeur', 'rh-socle:managerOf', 'currentUser', ['currentUser', { field: 'demandeur' }], 'reservations:capaciteMax', 'reservations:reservationsPlanifiees']) {
    const filtre = JSON.stringify({ and: [{ '==': [1, 1] }, { rule: regle }] });
    await paire.comparer(`règle ${JSON.stringify(regle)} dans le filtre d'une liste`, 'GET', R, { persona: 'fatou', requete: { size: 200, filter: filtre } });
    await paire.comparer(`règle ${JSON.stringify(regle)} dans le filtre d'un agrégat`, 'GET', `${R}/aggregate`, { persona: 'fatou', requete: { measure: 'count', filter: filtre } });
  }

  const creee = await paire.comparer('réservation valide', 'POST', R, { persona: 'awa', corps: { objet: 'Point d\'équipe', debut: '2027-01-11T09:00', fin: '2027-01-11T10:00', participants: 6, salle: baobab } });
  const id = creee.reference.corps?.id;
  await paire.comparer('réservation lue', 'GET', `${R}/${id}`, { persona: 'awa' });
  await paire.comparer('réservation invisible d\'un autre agent', 'GET', `${R}/${id}`, { persona: 'mariama' });
  await paire.comparer('réservation lue par le gestionnaire', 'GET', `${R}/${id}`, { persona: 'fatou' });
  await paire.comparer('liste avec la nouvelle réservation', 'GET', R, { persona: 'awa', requete: { sort: '-debut', fields: 'objet,salle.nom,duree' } });
  await paire.comparer('réservation en conflit', 'POST', R, { persona: 'mariama', corps: { objet: 'Conflit', debut: '2027-01-11T09:30', fin: '2027-01-11T11:00', salle: baobab } });
  await paire.comparer('réservation à la suite', 'POST', R, { persona: 'mariama', corps: { objet: 'À la suite', debut: '2027-01-11T10:00', fin: '2027-01-11T11:00', salle: baobab } });
  await paire.comparer('fin avant le début', 'POST', R, { persona: 'awa', corps: { objet: 'À l\'envers', debut: '2027-01-12T10:00', fin: '2027-01-12T09:00', salle: teranga } });
  await paire.comparer('date dans le passé', 'POST', R, { persona: 'awa', corps: { objet: 'Hier', debut: '2026-01-12T10:00', fin: '2026-01-12T11:00', salle: teranga } });
  await paire.comparer('statut imposé', 'POST', R, { persona: 'awa', corps: { objet: 'Statut', debut: '2027-01-13T10:00', fin: '2027-01-13T11:00', salle: teranga, statut: 'VALIDEE' } });
  await paire.comparer('durée calculée imposée', 'POST', R, { persona: 'awa', corps: { objet: 'Durée', debut: '2027-01-13T10:00', fin: '2027-01-13T11:00', salle: teranga, duree: 3 } });
  await paire.comparer('validation à blanc valide', 'POST', `${R}/validate`, { persona: 'awa', corps: { objet: 'Essai', debut: '2027-01-14T10:00', fin: '2027-01-14T11:00', salle: teranga } });
  await paire.comparer('validation à blanc d\'une modification', 'POST', `${R}/validate`, { persona: 'awa', corps: { id, fin: '2027-01-11T08:00' } });
  const lue = await appel(options.reference, 'GET', `${R}/${id}`, { persona: 'awa' });
  await paire.comparer('modification', 'PATCH', `${R}/${id}`, { persona: 'awa', corps: { objet: 'Point d\'équipe (déplacé)', debut: '2027-01-11T14:00', fin: '2027-01-11T15:30', _version: lue.corps._version } });
  await paire.comparer('modification avec une version périmée', 'PATCH', `${R}/${id}`, { persona: 'awa', corps: { objet: 'Encore', _version: lue.corps._version } });
  await paire.comparer('modification du demandeur', 'PATCH', `${R}/${id}`, { persona: 'awa', corps: { demandeur: await resoudre('rh-socle:Agent', 'A005') } });
  await paire.comparer('durée renvoyée telle quelle', 'PATCH', `${R}/${id}`, { persona: 'awa', corps: { duree: 1.5 } });
  await paire.comparer('réservation après modifications', 'GET', `${R}/${id}`, { persona: 'awa' });
  await paire.comparer('suppression par un autre agent', 'DELETE', `${R}/${id}`, { persona: 'mariama' });
  await paire.comparer('suppression par le demandeur', 'DELETE', `${R}/${id}`, { persona: 'awa' });
  await paire.comparer('lecture après suppression', 'GET', `${R}/${id}`, { persona: 'awa' });

  await paire.comparer('type de salle', 'POST', T, { persona: 'fatou', corps: { code: 'AMPHI', libelle: 'Amphithéâtre' } });
  await paire.comparer('type de salle en double', 'POST', T, { persona: 'fatou', corps: { code: 'AMPHI', libelle: 'Autre' } });
  await paire.comparer('type de salle par un agent', 'POST', T, { persona: 'awa', corps: { code: 'X', libelle: 'X' } });
  const depot = await paire.comparer('dépôt de photo', 'POST', '/api/files', { persona: 'fatou', corps: { name: 'plan.png', contentType: 'image/png', content: Buffer.from('image').toString('base64'), entity: 'reservations:Salle', attribute: 'photo' } });
  await paire.comparer('dépôt d\'un type refusé', 'POST', '/api/files', { persona: 'fatou', corps: { name: 'plan.txt', contentType: 'text/plain', content: 'eA==', entity: 'reservations:Salle', attribute: 'photo' } });
  await paire.comparer('dépôt incomplet', 'POST', '/api/files', { persona: 'fatou', corps: { name: 'plan.png' } });
  const salle = await paire.comparer('salle avec photo', 'POST', S, { persona: 'fatou', corps: { nom: 'Kapok', type: reunion, capacite: 30, photo: depot.reference.corps?.id, active: true } });
  await paire.comparer('photo lue par un agent', 'GET', `/api/files/${depot.reference.corps?.id}`, { persona: 'awa' });
  await paire.comparer('fichier inconnu', 'GET', '/api/files/00000000-0000-4000-8000-00000000ffff', { persona: 'awa' });
  await paire.comparer('salle en double', 'POST', S, { persona: 'fatou', corps: { nom: 'Kapok', type: reunion, capacite: 10 } });
  await paire.comparer('capacité nulle', 'PATCH', `${S}/${salle.reference.corps?.id}`, { persona: 'fatou', corps: { capacite: 0 } });
  await paire.comparer('type utilisé par des salles', 'DELETE', `${T}/${reunion}`, { persona: 'fatou' });
  await paire.comparer('salle utilisée par des réservations', 'DELETE', `${S}/${teranga}`, { persona: 'fatou' });
  await paire.comparer('salle sans réservation', 'DELETE', `${S}/${salle.reference.corps?.id}`, { persona: 'fatou' });
  await paire.comparer('salles après suppression', 'GET', S, { persona: 'awa', requete: { sort: 'nom' } });
  // Paramètres de pagination tronqués ou non finis ; chemin vers plusieurs enregistrements omis de fields.
  for (const valeur of ['0.5', '3.9', '1e400', '-0']) {
    await paire.comparer(`taille de page ${valeur}`, 'GET', S, { persona: 'awa', requete: { sort: 'nom', size: valeur } });
    await paire.comparer(`numéro de page ${valeur}`, 'GET', S, { persona: 'awa', requete: { sort: 'nom', size: '2', page: valeur } });
  }
  await paire.comparer('fields vers plusieurs enregistrements', 'GET', R, { persona: 'fatou', requete: { sort: 'debut', fields: 'objet,salle.reservations,salle.nom' } });
  if (options['sans-processus']) console.log('Processus non comparé (--sans-processus) : transitions (création suivie d\'une transition comprise), circuits, tâches, notifications, échéances, événements.');
  else {
    await comparerLaCreationSuivieDUneTransition(paire, { teranga });
    await comparerLeProcessus(paire, personas, { resoudre, baobab, teranga });
  }
}

/**
 * Création suivie d'une transition (POST …?transition=t, …/validate?transition=t), _allowed des valeurs par
 * défaut et validation d'une étape sur un écran qui n'est pas un assistant (docs/contrat-api.md), sur
 * gestion-salles : ordre des refus, atomicité, réponse.
 */
async function comparerLaCreationSuivieDUneTransition(paire, { teranga }) {
  const R = '/api/data/reservations/Reservation';
  const resa = (objet, jour, plus = {}) => ({ objet, debut: `2027-01-${jour}T09:00`, fin: `2027-01-${jour}T10:00`, participants: 4, salle: teranga, ...plus });
  for (const persona of ['awa', 'fatou', 'ibrahima', 'moussa']) {
    await paire.comparer(`valeurs par défaut et _allowed (${persona})`, 'GET', `${R}/defaults`, { persona });
  }
  await paire.comparer('création et soumission', 'POST', R, { persona: 'awa', corps: resa('Soumise d\'emblée', 18), requete: { transition: 'soumettre' } });
  await paire.comparer('création, transition vide', 'POST', R, { persona: 'awa', corps: resa('Transition vide', 19), requete: { transition: '' } });
  await paire.comparer('création, transition inconnue', 'POST', R, { persona: 'awa', corps: resa('Inconnue', 20), requete: { transition: 'decoller' } });
  await paire.comparer('création, transition inconnue sans droit de créer', 'POST', '/api/data/reservations/TypeSalle', { persona: 'awa', corps: {}, requete: { transition: 'decoller' } });
  await paire.comparer('création, transition hors de l\'état initial', 'POST', R, { persona: 'awa', corps: resa('Hors état', 20), requete: { transition: 'rejeter' } });
  await paire.comparer('création, transition à approbation', 'POST', R, { persona: 'awa', corps: resa('Approbation', 20), requete: { transition: 'valider' } });
  await paire.comparer('création, garde refusée', 'POST', R, { persona: 'awa', corps: resa('Trop de monde', 20, { participants: 500 }), requete: { transition: 'soumettre' } });
  await paire.comparer('création invalide puis transition', 'POST', R, { persona: 'awa', corps: resa('', 20), requete: { transition: 'soumettre' } });
  await paire.comparer('création, transition non permise', 'POST', R, { persona: 'fatou', corps: resa('Gestionnaire', 21), requete: { transition: 'soumettre' } });
  await paire.comparer('réservations après les refus', 'GET', R, { persona: 'awa', requete: { sort: 'debut' } });
  await paire.comparer('validation à blanc avec transition', 'POST', `${R}/validate`, { persona: 'awa', corps: resa('À blanc', 22), requete: { transition: 'soumettre' } });
  await paire.comparer('validation à blanc avec transition, invalide', 'POST', `${R}/validate`, { persona: 'awa', corps: resa('', 22, { fin: '2027-01-22T08:00' }), requete: { transition: 'soumettre' } });
  await paire.comparer('validation à blanc avec transition, garde', 'POST', `${R}/validate`, { persona: 'awa', corps: resa('Garde', 22, { participants: 500 }), requete: { transition: 'soumettre' } });
  await paire.comparer('validation à blanc avec transition inconnue', 'POST', `${R}/validate`, { persona: 'awa', corps: resa('Inconnue', 22), requete: { transition: 'x' } });
  const existante = (await appel(options.reference, 'GET', R, { persona: 'awa', requete: { sort: 'debut', size: 1 } })).corps.items?.[0]?.id;
  if (existante) await paire.comparer('validation à blanc avec transition d\'un existant', 'POST', `${R}/validate`, { persona: 'awa', corps: { id: existante, objet: 'x' }, requete: { transition: 'soumettre' } });
  await paire.comparer('étape d\'un écran qui n\'est pas un assistant', 'POST', '/api/screens/reservations/reservation-detail/validate', { persona: 'awa', corps: {}, requete: { step: '1' } });
  await paire.comparer('étape d\'un écran inconnu', 'POST', '/api/screens/reservations/inconnu/validate', { persona: 'awa', corps: {}, requete: { step: '1' } });
  await paire.comparer('étape d\'un écran fermé', 'POST', '/api/screens/reservations/planning-salles/validate', { persona: 'awa', corps: {}, requete: { step: '1' } });
}

/**
 * Assistant de suivi-achats (docs/contrat-api.md, « Validation d'une étape », « Conditions d'affichage ») : étape de
 * chaque erreur (membres cités, calculés, règle à implémenter), contrôles de step, modification, conditions avec les
 * lignes en cours de saisie ; création suivie de « soumettre » si le processus est comparé.
 */
async function comparerLAssistantDesAchats(paire, meta, personas) {
  if (!meta.toutes['achats:DemandeAchat']) return;
  const resoudre = async (entity, key) => (await appel(options.reference, 'POST', '/api/essai/resoudre', { corps: { entity, key } })).corps.id;
  await paire.reinitialiser();
  const D = '/api/data/achats/DemandeAchat';
  const ETAPE = '/api/screens/achats/demande-assistant/validate';
  const CONDITIONS = '/api/screens/achats/demande-assistant/conditions';
  const unite = await resoudre('achats:UniteMesure', 'U');
  const demande = (categorie, lignes, plus = {}) => ({ objet: 'Équipement', categorie, dateBesoin: '2027-02-01', lignes, ...plus });
  const four = await resoudre('achats:CategorieAchat', 'FOUR');
  const mob = await resoudre('achats:CategorieAchat', 'MOB');
  const serveurs = demande(four, [{ designation: 'Serveur', quantite: 4, prixUnitaire: 1000000 }, { designation: 'serveur', quantite: 0, prixUnitaire: 1 }]);
  const chaises = demande(mob, [{ designation: 'Chaise', quantite: 12, unite, prixUnitaire: 25000 }]);
  const corps = { 'demande valide': chaises, 'serveurs': serveurs, 'vide': {}, 'objet manquant': { ...chaises, objet: '' }, 'ligne mal formée': demande(mob, [{ designation: 'x', quantite: 'beaucoup' }]), 'lignes pas une liste': demande(mob, 'x') };
  for (const persona of personas) {
    for (const [nom, c] of Object.entries(corps)) {
      for (const step of ['1', '2', '3', '4']) await paire.comparer(`étape ${step}, ${nom} (${persona})`, 'POST', ETAPE, { persona, corps: c, requete: { step } });
    }
    await paire.comparer(`conditions, ${persona}`, 'POST', CONDITIONS, { persona, corps: serveurs });
  }
  for (const step of [undefined, '', '0', '5', 'deux', '1.5', '-1', '+1', ' 1']) await paire.comparer(`étape ${JSON.stringify(step)}`, 'POST', ETAPE, { persona: 'awa', corps: {}, requete: step === undefined ? {} : { step } });
  await paire.comparer('étape, corps liste', 'POST', ETAPE, { persona: 'awa', corps: [], requete: { step: '1' } });
  for (const lignes of [[], [{ designation: 'Serveur', quantite: 1, prixUnitaire: 1000000 }], [{ designation: 'Serveur', quantite: 1, prixUnitaire: 999999 }]]) {
    await paire.comparer(`conditions, ${lignes.length} ligne(s)`, 'POST', CONDITIONS, { persona: 'awa', corps: demande(mob, lignes) });
  }
  const creee = await paire.comparer('demande créée', 'POST', D, { persona: 'awa', corps: chaises });
  const id = creee.reference.corps?.id;
  await paire.comparer('étape en modification', 'POST', ETAPE, { persona: 'awa', corps: { id, objet: '' }, requete: { step: '1' } });
  await paire.comparer('étape en modification, lignes remplacées', 'POST', ETAPE, { persona: 'awa', corps: { id, lignes: serveurs.lignes }, requete: { step: '4' } });
  await paire.comparer('conditions en modification', 'POST', CONDITIONS, { persona: 'awa', corps: { id, lignes: [{ designation: 'Serveur', quantite: 2, prixUnitaire: 600000 }] } });
  await paire.comparer('modification, lignes pas une liste', 'PATCH', `${D}/${id}`, { persona: 'awa', corps: { lignes: 'x' } });
  await paire.comparer('demande après les essais', 'GET', `${D}/${id}`, { persona: 'awa' });
  if (options['sans-processus']) return;
  await paire.comparer('création et soumission', 'POST', D, { persona: 'awa', corps: chaises, requete: { transition: 'soumettre' } });
  await paire.comparer('création et soumission refusée par la garde', 'POST', D, { persona: 'awa', corps: demande(mob, []), requete: { transition: 'soumettre' } });
  await paire.comparer('création et transition hors de l\'état initial', 'POST', D, { persona: 'awa', corps: chaises, requete: { transition: 'commander' } });
  await paire.comparer('validation à blanc et soumission', 'POST', `${D}/validate`, { persona: 'awa', corps: { ...chaises, urgence: 'URGENTE' }, requete: { transition: 'soumettre' } });
  await paire.comparer('demandes après les créations', 'GET', D, { persona: 'awa', requete: { sort: 'objet' } });
}

/**
 * Processus de l'exemple gestion-salles : transitions permises et refusées, circuits d'approbation
 * (séquence, étape conditionnelle, approbateur par règle à implémenter, auto-approbation interdite),
 * tâches, notifications, échéances, événements, réactions à implémenter et échecs.
 */
async function comparerLeProcessus(paire, personas, { resoudre, baobab, teranga }) {
  const R = '/api/data/reservations/Reservation';
  const transition = (libelle, persona, id, nom, corps = {}) => paire.comparer(libelle, 'POST', `${R}/${id}/transitions/${nom}`, { persona, corps });
  // Ce que chacun voit de l'enregistrement, de ses tâches et de ses notifications.
  const etat = async (libelle, id) => {
    for (const persona of personas) {
      await paire.comparer(`${libelle} : lecture`, 'GET', `${R}/${id}`, { persona });
      await paire.comparer(`${libelle} : tâches`, 'GET', '/api/tasks', { persona });
      await paire.comparer(`${libelle} : nombre de tâches`, 'GET', '/api/tasks/count', { persona });
      await paire.comparer(`${libelle} : notifications`, 'GET', '/api/notifications', { persona });
      await paire.comparer(`${libelle} : notifications non lues`, 'GET', '/api/notifications/count', { persona });
      await paire.comparer(`${libelle} : à valider`, 'GET', R, { persona, requete: { screen: 'reservations:reservation-validation' } });
    }
    await paire.comparer(`${libelle} : observation`, 'POST', '/api/essai/observer', { corps: { entity: 'reservations:Reservation', id, paths: ['statut', 'demandeur', 'salle.nom'] } });
  };

  await paire.reinitialiser();
  for (const persona of personas) await paire.comparer('tâches des données d\'essai', 'GET', '/api/tasks', { persona, requete: { size: 1, page: 1 } });
  const creee = await paire.comparer('réservation à soumettre', 'POST', R, { persona: 'awa', corps: { objet: 'Revue de projet', debut: '2027-01-11T09:00', fin: '2027-01-11T10:30', participants: 8, salle: baobab } });
  const id = creee.reference.corps?.id;
  await etat('brouillon', id);
  await transition('transition inconnue', 'awa', id, 'inconnue');
  await transition('transition hors de son état', 'awa', id, 'valider');
  await transition('transition d\'un autre', 'mariama', id, 'soumettre');
  await transition('valeur non attendue', 'awa', id, 'soumettre', { values: { commentaire: 'non' } });
  await transition('valeur mal formée', 'awa', id, 'soumettre', { values: { participants: 'beaucoup' } });
  await transition('version périmée', 'awa', id, 'soumettre', { _version: 99 });
  await transition('corps qui n\'est pas un objet', 'awa', id, 'soumettre', [1]);
  await transition('soumission', 'awa', id, 'soumettre');
  await etat('soumise', id);
  await paire.comparer('modification d\'une réservation soumise', 'PATCH', `${R}/${id}`, { persona: 'awa', corps: { objet: 'Autre' } });
  await paire.comparer('suppression d\'une réservation soumise', 'DELETE', `${R}/${id}`, { persona: 'awa' });
  await transition('accord d\'un autre que l\'approbateur', 'fatou', id, 'valider');
  await transition('accord du chef de service', 'moussa', id, 'valider');
  await etat('après le chef de service', id);
  await transition('rejet sans motif', 'fatou', id, 'rejeter');
  await transition('accord du gestionnaire', 'fatou', id, 'valider');
  await etat('validée', id);
  await paire.comparer('événements émis', 'GET', '/api/essai/evenements', { requete: { depuis: 0 } });
  await paire.comparer('notifications émises', 'GET', '/api/essai/notifications', { requete: { depuis: 0 } });
  const lues = (await appel(options.reference, 'GET', '/api/notifications', { persona: 'awa' })).corps?.items ?? [];
  if (lues[0]) await paire.comparer('notification lue', 'POST', `/api/notifications/${lues[0].id}/read`, { persona: 'awa' });
  if (lues[0]) await paire.comparer('notification d\'un autre', 'POST', `/api/notifications/${lues[0].id}/read`, { persona: 'moussa' });
  await paire.comparer('notification inconnue', 'POST', '/api/notifications/00000000-0000-4000-8000-00000000ffff/read', { persona: 'awa' });
  await paire.comparer('notifications non lues après lecture', 'GET', '/api/notifications', { persona: 'awa', requete: { unread: 'true' } });
  await transition('annulation par le demandeur', 'awa', id, 'annuler');
  await etat('annulée', id);

  // Grande réunion du chef de service : le directeur est son chef, puis approuve encore à la dernière étape.
  const grande = (await paire.comparer('grande réunion', 'POST', R, { persona: 'moussa', corps: { objet: 'Assemblée', debut: '2027-01-12T09:00', fin: '2027-01-12T17:00', participants: 60, salle: teranga } })).reference.corps?.id;
  await transition('capacité dépassée', 'moussa', grande, 'soumettre');
  await paire.comparer('participants ramenés', 'PATCH', `${R}/${grande}`, { persona: 'moussa', corps: { participants: 55 } });
  await transition('soumission de la grande réunion', 'moussa', grande, 'soumettre');
  await etat('grande réunion soumise', grande);
  await paire.comparer('deux jours sans décision', 'POST', '/api/essai/horloge', { corps: { avancer: 'P2DT1H' } });
  await etat('après la relance', grande);
  await paire.comparer('encore deux jours', 'POST', '/api/essai/horloge', { corps: { avancer: 'P2D' } });
  await transition('accord du directeur comme chef', 'ibrahima', grande, 'valider');
  await transition('accord du gestionnaire', 'fatou', grande, 'valider');
  await etat('étape du directeur', grande);
  await transition('refus du directeur avec motif', 'ibrahima', grande, 'rejeter', { values: { commentaire: 'Trop de monde' } });
  await etat('grande réunion rejetée', grande);

  // Demande du directeur : pas de chef, et il ne se valide pas lui-même.
  const directeur = (await paire.comparer('demande du directeur', 'POST', R, { persona: 'ibrahima', corps: { objet: 'Séminaire', debut: '2027-01-13T09:00', fin: '2027-01-13T10:00', participants: 4, salle: baobab } })).reference.corps?.id;
  await transition('soumission du directeur', 'ibrahima', directeur, 'soumettre');
  await etat('demande du directeur soumise', directeur);
  await transition('rejet par le gestionnaire', 'fatou', directeur, 'rejeter', { values: { commentaire: 'Salle en travaux' } });
  await etat('demande du directeur rejetée', directeur);

  // Événements : un départ annoncé par un tiers, puis le départ d'un agent supprimé (cycle de vie).
  await paire.comparer('événement inconnu', 'POST', '/api/essai/evenement', { corps: { event: 'inconnu:Evenement' } });
  await paire.comparer('champ inconnu', 'POST', '/api/essai/evenement', { corps: { event: 'rh-socle:AgentParti', payload: { inconnu: 1 } } });
  await paire.comparer('départ annoncé', 'POST', '/api/essai/evenement', { corps: { event: 'rh-socle:AgentParti', payload: { matricule: 'A001', structure: 'ETU' } } });
  await paire.comparer('réservations après le départ', 'GET', R, { persona: 'fatou', requete: { sort: 'debut' } });
  const mariama = await resoudre('rh-socle:Agent', 'A005');
  await paire.comparer('départ d\'un agent', 'DELETE', `/api/data/rh-socle/Agent/${mariama}`, { persona: 'ibrahima' });
  await paire.comparer('journal des événements', 'GET', '/api/essai/evenements', { requete: { depuis: 0 } });
  await paire.comparer('journal des notifications', 'GET', '/api/essai/notifications', { requete: { depuis: 1 } });
  await paire.comparer('journal des échecs', 'GET', '/api/essai/echecs', { requete: { depuis: 0 } });
  await paire.comparer('parties non implémentées', 'GET', '/api/essai/non-implementes');
}

// ---------------------------------------------------------------- programme

const paire = new Paire();
await paire.reinitialiser();
await comparerLeGeneral(paire);
const annuaire = (await appel(options.reference, 'GET', '/api/essai/personas')).corps.personas;
const personas = Object.keys(annuaire);
const meta = { toutes: {}, ecrans: {} };
for (const persona of personas) {
  const app = (await appel(options.reference, 'GET', '/api/meta/app', { persona })).corps;
  Object.assign(meta.toutes, app.entities);
  Object.assign(meta.ecrans, app.screens);
}
const tous = await enregistrementsDe(paire, meta.toutes, personas);
const orphelins = await apparierLesDonnees(paire, meta, tous);
if (options['sans-processus']) {
  // Approbateurs attendus sur les données d'essai, vus par la référence : persona → entité → identifiants.
  const parLogin = new Map(Object.entries(annuaire).map(([id, p]) => [p.login, id]));
  for (const [ref, ids] of tous) {
    for (const id of ids) {
      const vu = await appel(options.reference, 'POST', '/api/essai/observer', { corps: { entity: ref, id, paths: [] } });
      for (const login of vu.corps?.awaiting ?? []) {
        const persona = parLogin.get(login) ?? login;
        if (!connu.attentes.has(persona)) connu.attentes.set(persona, new Map());
        const parEntite = connu.attentes.get(persona);
        if (!parEntite.has(ref)) parEntite.set(ref, new Set());
        parEntite.get(ref).add(id);
      }
    }
  }
}
for (const persona of personas) {
  await paire.reinitialiser();
  await comparerLesLectures(paire, persona, meta, tous);
  await comparerLesEcrituresRefusees(paire, persona, meta, tous);
}
await comparerGestionSalles(paire, meta, personas);
await comparerLAssistantDesAchats(paire, meta, personas);

console.log(`${paire.comparaisons} requêtes comparées, ${personas.length} personas, ${Object.keys(meta.toutes).length} entités.`);
const traduits = paire.fixes.versSocle.size;
if (traduits || orphelins) console.log(`  identifiants des données d'essai : ${traduits} apparié(s) par _ref ou clé métier${orphelins ? `, ${orphelins} non apparié(s)` : ''}`);
for (const [raison, nombre] of paire.expliques) console.log(`  écart expliqué ${nombre} fois — ${raison}`);
if (paire.ecarts.length) {
  // Un écart par requête, avec ses premières différences.
  const parRequete = new Map();
  for (const e of paire.ecarts) {
    const cle = `${e.libelle} — ${e.requete}`;
    if (!parRequete.has(cle)) parRequete.set(cle, []);
    parRequete.get(cle).push(e);
  }
  console.log(`${parRequete.size} requête(s) en écart (${paire.ecarts.length} différence(s)) :`);
  const montrer = (v) => JSON.stringify(v)?.slice(0, options.details ? 2000 : 240);
  for (const [cle, liste] of [...parRequete].slice(0, options.details ? Infinity : 60)) {
    console.log(`- ${cle}`);
    for (const e of liste.slice(0, 3)) console.log(`    ${e.chemin} : référence ${montrer(e.reference)} ; socle ${montrer(e.socle)}`);
    if (liste.length > 3) console.log(`    … et ${liste.length - 3} autre(s) différence(s)`);
  }
  process.exitCode = 1;
} else {
  console.log('Aucun écart non expliqué.');
}
