// Aides de la page « Besoin » (docs/studio.md, « Besoin, de la phrase à la preuve ») : ce qu'une exigence pourrait citer,
// et ce que le modèle contient sans qu'aucune exigence en parle. Calcul pur, sans l'assistant : des mots rapprochés et
// les éléments que les scénarios disent couvrir. Chaque suggestion dit sa raison, et rien n'est relié tout seul.
import { libelleElement } from './besoin.js';
import { candidats, elementsDuModele, normaliser } from './index-modele.js';

export const CATEGORIES = { entite: 'entities', enumeration: 'enums', regle: 'rules', role: 'roles', ecran: 'screens', fonctionnalite: 'features', parametre: 'settings', document: 'documents', reaction: 'subscriptions', evenement: 'events' };
const VUES_AU_PLUS = 5;
/** À raisons égales, ce qui parle le plus à l'analyste d'abord. */
const POIDS = { entite: 5, ecran: 4, fonctionnalite: 4, document: 4, enumeration: 3, regle: 3, parametre: 3, role: 2, membre: 2, reaction: 1, evenement: 1 };

const VIDES = new Set('un une des les la le aux par pour sur dans avec sans que qui dont est sont etre peut peuvent doit doivent son ses leur leurs cette ces tout tous toute toutes plus moins puis ensuite chaque entre meme ainsi donc mais non pas ont ete vers chez lui elle ils elles nous vous application'.split(' '));
/** Mots qui comptent, sans accents ni pluriel. */
export const motsDe = (t) => [...new Set(normaliser(t).split(/[^a-z0-9]+/).map((m) => (m.length > 3 ? m.replace(/[sx]$/, '') : m)).filter((m) => m.length > 2 && !VIDES.has(m)))];
/** « demande » et « demandeur », « saisit » et « saisir » : même début, même longueur à trois lettres près. */
export function memeMot(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 3) return false;
  let n = 0;
  while (n < a.length && a[n] === b[n]) n += 1;
  return n >= 5 && n >= Math.min(a.length, b.length) - 2;
}
const communs = (mots, dans) => mots.filter((m) => dans.some((x) => memeMot(m, x)));

/** Référence d'un élément dans le besoin (« module:entities.Nom »), ou null s'il ne s'y cite pas. */
export function referenceDe(e) {
  if (!e.module || !e.nom) return null;
  if (e.sorte === 'membre') return `${e.module}:entities.${e.entite}.${e.relation ? 'relations' : 'attributes'}.${e.nom}`;
  return CATEGORIES[e.sorte] ? `${e.module}:${CATEGORIES[e.sorte]}.${e.nom}` : null;
}

/** Les scénarios de l'espace, avec ce qu'ils disent couvrir en références qualifiées. */
function scenariosEtCouverture(espace) {
  const l = [];
  for (const [f, doc] of espace.fichiers) {
    const m = /^modules\/([^/]+)\/features\/([^/]+)\/scenarios\.json$/.exec(f);
    for (const s of (m && doc?.scenarios) || []) {
      if (typeof s?.id !== 'string') continue;
      l.push({ id: `${m[1]}:${s.id}`, module: m[1], fonctionnalite: m[2], nom: s.id, label: s.label ?? s.id, holdout: Boolean(s.holdout), covers: (s.covers ?? []).map((c) => `${m[1]}:${c}`) });
    }
  }
  return l;
}

/**
 * Ce que l'exigence `id` pourrait citer : { elements: [{ reference, libelle, lieu?, raison }], scenarios: [{ id, label, holdout,
 * raison }] }, cinq de chaque au plus, ou null si elle n'existe pas. Un élément est proposé parce qu'un scénario déjà relié
 * le couvre, ou parce que tous les mots de son nom sont dans la phrase ; un attribut, seulement si son objet l'est aussi.
 */
export function suggestionsPour(espace, id) {
  const doc = espace.fichiers.get('requirements.json');
  const e = [...(doc?.requirements ?? []), ...(doc?.assumptions ?? [])].find((x) => x?.id === id);
  if (!e) return null;
  const cites = new Set(e.realizedBy ?? []);
  const lies = new Set(e.verifiedBy ?? []);
  const phrase = motsDe(e.text);
  const scenarios = scenariosEtCouverture(espace);

  const trouves = new Map(); // référence → { note, raison }
  const noter = (reference, note, raison) => {
    if (!reference || cites.has(reference)) return;
    const x = trouves.get(reference);
    if (x) x.note += note; else trouves.set(reference, { note, raison });
  };
  const sortes = new Map();
  const lieux = new Map(); // deux écrans portent souvent le même titre : leur fonctionnalité les départage
  const tous = candidats(espace, elementsDuModele(espace)).filter((c) => !c.catalogue)
    .map((c) => ({ ...c, reference: referenceDe(c), mots: motsDe(typeof c.label === 'string' ? c.label : c.nom) })).filter((c) => c.reference);
  const fonctionnalites = new Map(tous.filter((c) => c.sorte === 'fonctionnalite').map((c) => [`${c.module}|${c.nom}`, c.label]));
  for (const c of tous) {
    sortes.set(c.reference, c.sorte);
    if (c.fonctionnalite) lieux.set(c.reference, fonctionnalites.get(`${c.module}|${c.fonctionnalite}`));
  }
  const nommes = (c) => c.mots.length > 0 && communs(c.mots, phrase).length === c.mots.length;
  const objets = new Set([...tous.filter((c) => c.sorte === 'entite' && nommes(c)).map((c) => c.reference), ...[...cites].map((r) => r.split('.').slice(0, 2).join('.'))]);
  for (const c of tous) {
    if (!nommes(c) || (c.sorte === 'membre' && !objets.has(`${c.module}:entities.${c.entite}`))) continue;
    noter(c.reference, c.mots.length * 4 + (POIDS[c.sorte] ?? 0), 'son nom est dans la phrase');
  }
  for (const s of scenarios) {
    if (!lies.has(s.id)) continue;
    for (const r of new Set(s.covers)) if (sortes.has(r)) noter(r, 6 + (POIDS[sortes.get(r)] ?? 0), `« ${s.label} » s'en sert`);
  }

  // Un scénario qui couvre ce que l'exigence cite : plus l'élément est propre à peu de scénarios, plus le lien est sûr.
  const nombre = new Map();
  for (const s of scenarios) for (const r of new Set(s.covers)) nombre.set(r, (nombre.get(r) ?? 0) + 1);
  const verifient = scenarios.filter((s) => !lies.has(s.id)).map((s) => {
    const partages = [...new Set(s.covers)].filter((r) => cites.has(r));
    const mots = motsDe(s.label);
    const dits = communs(phrase, mots);
    const parLesMots = phrase.length > 1 && dits.length >= 2 && dits.length >= phrase.length / 2;
    const note = partages.reduce((n, r) => n + 1 / nombre.get(r), 0) + (parLesMots ? dits.length / phrase.length : 0);
    const plusRare = partages.sort((a, b) => nombre.get(a) - nombre.get(b))[0];
    return { s, note, raison: plusRare ? `il éprouve ${libelleElement(espace, plusRare)}` : 'il parle de la même chose' };
  }).filter((x) => x.note >= 0.2);

  const meilleurs = (l) => l.sort((a, b) => b.note - a.note).slice(0, VUES_AU_PLUS);
  return {
    elements: meilleurs([...trouves].map(([reference, x]) => ({ reference, ...x }))).map(({ reference, raison }) => ({ reference, libelle: libelleElement(espace, reference), ...(lieux.get(reference) ? { lieu: lieux.get(reference) } : {}), raison })),
    scenarios: meilleurs(verifient).map(({ s, raison }) => ({ id: s.id, label: s.label, holdout: s.holdout, raison })),
  };
}

/**
 * Ce que le modèle contient sans qu'aucune exigence en parle : fonctionnalités dont rien n'est cité (ni écran, ni règle, ni
 * réaction), objets dont rien n'est cité, scénarios qui ne vérifient aucune exigence. Une liste de référence n'est pas un
 * objet à demander. Sans exigence, il n'y a rien à comparer.
 */
export function ecartsDuBesoin(espace) {
  const doc = espace.fichiers.get('requirements.json');
  const vide = { fonctionnalites: [], objets: [], scenarios: [] };
  if (!doc?.requirements?.length) return vide;
  const toutes = [...doc.requirements, ...(doc.assumptions ?? []).filter((h) => h?.status !== 'rejected')];
  const cites = new Set(toutes.flatMap((x) => x?.realizedBy ?? []));
  const objetsCites = new Set([...cites].filter((r) => /:entities\./.test(r)).map((r) => r.split('.').slice(0, 2).join('.')));
  const verifies = new Set(toutes.flatMap((x) => x?.verifiedBy ?? []));
  const tous = candidats(espace, elementsDuModele(espace)).filter((c) => !c.catalogue);
  const dites = new Set(tous.filter((c) => c.fonctionnalite && cites.has(referenceDe(c))).map((c) => `${c.module}|${c.fonctionnalite}`));
  const court = ({ sorte, module, nom, label }) => ({ sorte, module, nom, label });
  return {
    fonctionnalites: tous.filter((c) => c.sorte === 'fonctionnalite' && !cites.has(referenceDe(c)) && !dites.has(`${c.module}|${c.nom}`)).map(court),
    objets: tous.filter((c) => c.sorte === 'entite' && !objetsCites.has(referenceDe(c)) && !espace.fichiers.get(`modules/${c.module}/domain.json`)?.entities?.[c.nom]?.referenceList).map(court),
    scenarios: scenariosEtCouverture(espace).filter((s) => !verifies.has(s.id)).map(({ id, module, fonctionnalite, nom, label, holdout }) => ({ id, sorte: 'scenario', module, fonctionnalite, nom, label, ...(holdout ? { holdout } : {}) })),
  };
}
