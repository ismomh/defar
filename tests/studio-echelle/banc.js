// Banc du studio à l'échelle (chantier 14, docs/conception-studio-echelle.md, décision 1 et section 4) :
// mesures rejouables sur une copie temporaire d'un projet, sans rien changer au studio. Le studio est lancé
// par demarrerStudio (moteur simulé), la page est ouverte dans Chromium (Playwright) en 1360 × 900.
// Servi à tests/studio-echelle.test.js (CI, job « Studio dans un navigateur ») et à scripts/mesurer-studio.mjs
// (mesure à la main, sur n'importe quel projet). Les tailles sont en octets ; « Ko » vaut 1 000 octets, comme dans la conception.
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boiteAOutils } from '../../src/assistant/moteurs/en-processus.js';
import { consigneSysteme, messageAnalyste } from '../../src/assistant/moteurs/consigne.js';
import { elementsDeLIndex, elementsDuModele } from '../../src/studio/index-modele.js';
import { ouvrirEspace } from '../../src/espace.js';

export const RACINE = fileURLToPath(new URL('../..', import.meta.url));
export const CATALOGUE = join(RACINE, 'examples/catalogue');
/** Projets de non-régression (section « Projets » de la conception) : les cinq exemples autres que le projet d'épreuve. */
export const NON_REGRESSION = ['gestion-salles', 'suivi-achats', 'conges', 'epreuve-primitives', 'epreuve-cloisonnement'];
export const EPREUVE = 'guichet-epreuve';
export const FENETRE = { width: 1360, height: 900 };
export const TELEPHONE = { width: 390, height: 844 };

/** Vues du studio, par leur adresse. Le groupe « Modèle » est celui que vise la cible des nœuds. */
export const VUES = [
  { cle: 'accueil', adresse: '#/' },
  { cle: 'besoin', adresse: '#/besoin' },
  { cle: 'anomalies', adresse: '#/anomalies' },
  { cle: 'objets', adresse: '#/modele/objets', modele: true },
  { cle: 'cycles', adresse: '#/modele/cycles', modele: true },
  { cle: 'ecrans', adresse: '#/modele/ecrans', modele: true },
  { cle: 'droits', adresse: '#/modele/droits', modele: true },
  { cle: 'automatismes', adresse: '#/modele/automatismes', modele: true },
  // Relecture de l'étape 5 : les vues « Paramètres » et « Structures » entrent au banc (hauteur, débordements,
  // signatures) ; elles ne sont pas dans la cible des nœuds du groupe « Modèle » de la section 4.
  { cle: 'parametres', adresse: '#/modele/parametres', modele: true },
  { cle: 'structures', adresse: '#/modele/structures', modele: true },
  { cle: 'assistant', adresse: '#/assistant' },
  { cle: 'propositions', adresse: '#/propositions' },
  { cle: 'brouillon', adresse: '#/brouillon' },
  { cle: 'nouvelle', adresse: '#/nouvelle' },
];

/** Copie un exemple (ou un dossier) dans `dossier`, sans son .defar : le studio écrit sous <projet>/.defar. */
export function copierProjet(source, dossier) {
  const depuis = /[\\/]/.test(source) ? source : join(RACINE, 'examples', source);
  cpSync(depuis, dossier, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return dossier;
}

const octets = (texte) => Buffer.byteLength(texte);
const mediane = (xs) => { const t = [...xs].sort((a, b) => a - b); return t.length ? t[Math.floor((t.length - 1) / 2)] : null; };
const arrondi = (x) => Math.round(x * 10) / 10;

/** Appel à l'API du studio : { status, octets, ms, corps }. */
export async function appeler(studio, methode, chemin, corps) {
  const t0 = performance.now();
  const r = await fetch(studio.base + chemin, {
    method: methode,
    headers: { 'x-defar-jeton': studio.jeton, ...(corps ? { 'content-type': 'application/json' } : {}) },
    ...(corps ? { body: JSON.stringify(corps) } : {}),
  });
  const texte = await r.text();
  const ms = performance.now() - t0;
  let json = null;
  try { json = JSON.parse(texte); } catch { /* pas du JSON */ }
  return { status: r.status, octets: octets(texte), ms: Math.round(ms), corps: json };
}

// ---- Mesures sans navigateur ------------------------------------------------------------------------

/**
 * Routes du studio : GET /api/projet (premier appel, puis médiane des appels suivants), l'index, les fiches et les
 * droits d'un module (étape 2) ; GET /api/modele, qui rendait le modèle entier, est retiré à l'étape 4 : seul son
 * statut est relevé (404 attendu).
 */
export async function mesurerApi(studio, { repetitions = 5 } = {}) {
  const premier = await appeler(studio, 'GET', '/api/projet');
  const suivants = [];
  for (let i = 0; i < repetitions; i += 1) suivants.push(await appeler(studio, 'GET', '/api/projet'));
  const modele = await appeler(studio, 'GET', '/api/modele');
  const index = await appeler(studio, 'GET', '/api/modele/index');
  const fiches = index.status === 200 ? await mesurerFiches(studio, index.corps) : { plusLourde: null, droits: null };
  return {
    projet: { octets: suivants.at(-1).octets, premierMs: premier.ms, ms: mediane(suivants.map((x) => x.ms)), mesures: suivants.map((x) => x.ms) },
    modele: { status: modele.status, octets: modele.status === 200 ? modele.octets : null },
    index: { octets: index.status === 200 ? index.octets : null },
    fiche: fiches.plusLourde,
    droitsModule: fiches.droits,
    corps: { projet: premier.corps, index: index.corps },
  };
}

/**
 * Fiches servies (GET /api/modele/element) : celle de chaque élément de l'index, plus celles des entités du
 * catalogue que visent les relations des entités du projet (rh-socle:Agent) ; droits de chaque module à part.
 * Rend la plus lourde de chaque groupe : { plusLourde: { octets, element }, droits: { octets, module } }.
 */
export async function mesurerFiches(studio, index) {
  const parametres = (e) => new URLSearchParams(Object.entries(e).filter(([k, v]) => ['sorte', 'module', 'nom', 'fonctionnalite', 'cycle'].includes(k) && typeof v === 'string')).toString();
  const locaux = new Set((index.modules ?? []).map((m) => m.nom));
  const catalogue = new Map();
  let plusLourde = { octets: 0, element: null };
  const mesurer = async (e) => {
    const r = await appeler(studio, 'GET', `/api/modele/element?${parametres(e)}`);
    if (r.status !== 200) throw new Error(`fiche ${JSON.stringify(e)} : ${r.status}`);
    if (r.octets > plusLourde.octets) plusLourde = { octets: r.octets, element: `${e.sorte} ${e.module ? `${e.module}:` : ''}${e.nom}` };
    return r.corps;
  };
  for (const e of elementsDeLIndex(index)) {
    const f = await mesurer(e);
    for (const r of f.relations ?? []) if (r.cible && !locaux.has(r.cible.module)) catalogue.set(`${r.cible.module}:${r.cible.entite}`, r.cible);
  }
  for (const c of catalogue.values()) await mesurer({ sorte: 'entite', module: c.module, nom: c.entite });
  let droits = { octets: 0, module: null };
  for (const m of locaux) {
    const r = await appeler(studio, 'GET', `/api/modele/element?sorte=droits&module=${encodeURIComponent(m)}`);
    if (r.status === 200 && r.octets > droits.octets) droits = { octets: r.octets, module: m };
  }
  return { plusLourde, droits };
}

/**
 * Aperçu d'écrans du modèle hors cache (GET /api/modele/apercu) : `nombre` écrans pris dans l'ordre de la vue
 * « Écrans », chacun demandé une fois (le cache du serveur est par écran et par persona), sur un même état du
 * modèle : le premier construit le contexte partagé (`premier`), la médiane (`ms`) mesure l'aperçu sur un état
 * déjà chargé.
 */
export async function mesurerApercus(studio, ecrans, { nombre = 4 } = {}) {
  const ms = [];
  for (const e of ecrans.slice(0, nombre)) {
    const r = await appeler(studio, 'GET', adresseApercu(e));
    if (r.status === 200) ms.push(r.ms);
  }
  return { ms: mediane(ms), max: ms.length ? Math.max(...ms) : null, premier: ms[0] ?? null, mesures: ms };
}

const adresseApercu = (e) => `/api/modele/apercu?module=${encodeURIComponent(e.module)}&fonctionnalite=${encodeURIComponent(e.fonctionnalite)}&ecran=${encodeURIComponent(e.ecran)}`;

/** Écrans du modèle, dans l'ordre de la vue « Écrans », tirés de l'index : [{ module, fonctionnalite, ecran }]. */
export const ecransDeLIndex = (index) => elementsDeLIndex(index).filter((e) => e.sorte === 'ecran').map((e) => ({ module: e.module, fonctionnalite: e.fonctionnalite, ecran: e.nom }));

/**
 * Le cas que paie l'analyste après chaque changement du modèle : on écrit `app.json` (un libellé), la page relit
 * GET /api/projet comme elle le fait sur l'événement du flux (analyse refaite), puis demande l'aperçu d'un écran
 * jamais montré. `tours` écritures ; rend les médianes et les maximums de ces premiers appels, et l'aperçu demandé
 * sans relire /api/projet avant (consigné). Le fichier est remis dans son état d'origine à la fin.
 */
export async function mesurerApresEcriture(studio, dossier, ecrans, { tours = 3 } = {}) {
  const fichier = join(dossier, 'app.json');
  const origine = readFileSync(fichier, 'utf8');
  const projet = [];
  const apercu = [];
  const seul = [];
  try {
    for (let i = 0; i < tours; i += 1) {
      const app = JSON.parse(origine);
      app.label = `${app.label ?? app.name ?? 'Application'} (banc ${i})`;
      writeFileSync(fichier, `${JSON.stringify(app, null, 2)}\n`);
      projet.push((await appeler(studio, 'GET', '/api/projet')).ms);
      const r = await appeler(studio, 'GET', adresseApercu(ecrans[(4 + 2 * i) % ecrans.length]));
      if (r.status === 200) apercu.push(r.ms);
      // Même écriture, aperçu demandé sans relire /api/projet avant (la vérification n'est pas encore partagée).
      app.label = `${app.label} bis`;
      writeFileSync(fichier, `${JSON.stringify(app, null, 2)}\n`);
      const s = await appeler(studio, 'GET', adresseApercu(ecrans[(5 + 2 * i) % ecrans.length]));
      if (s.status === 200) seul.push(s.ms);
    }
  } finally { writeFileSync(fichier, origine); }
  const max = (xs) => (xs.length ? Math.max(...xs) : null);
  return { projet: { ms: mediane(projet), max: max(projet), mesures: projet }, apercu: { ms: mediane(apercu), max: max(apercu), mesures: apercu }, seul: { ms: mediane(seul), max: max(seul), mesures: seul } };
}

/** Scénarios joués depuis le studio (POST /api/scenarios/jouer, tous) : durée et nombre de résultats. */
export async function mesurerScenarios(studio) {
  const r = await appeler(studio, 'POST', '/api/scenarios/jouer', {});
  if (r.status !== 200) throw new Error(`scénarios : ${r.status} ${JSON.stringify(r.corps).slice(0, 200)}`);
  return { ms: r.ms };
}

/**
 * Écrans et scénarios sans l'assistant (docs/conception-ecrans-scenarios.md, section 11) : un scénario joué seul avec
 * son compte rendu détaillé, et l'écran préparé après un choix de « Créer un écran » (médianes de 3).
 */
export async function mesurerSansAssistant(studio) {
  const { module, fonctionnalite, id } = (await appeler(studio, 'GET', '/api/scenarios')).corps.scenarios.find((s) => !s.holdout);
  const attendre = async (nom, methode, chemin, corps) => {
    const ms = [];
    for (let i = 0; i < 3; i += 1) {
      const r = await appeler(studio, methode, chemin, typeof corps === 'function' ? corps(i) : corps);
      if (r.status !== 200) throw new Error(`${nom} : ${r.status} ${JSON.stringify(r.corps).slice(0, 200)}`);
      ms.push(r.ms);
    }
    return mediane(ms);
  };
  return {
    scenario: await attendre('scénario', 'POST', '/api/scenarios/jouer', { scenario: `${module}:${id}` }),
    preparer: await attendre('préparer', 'POST', '/api/ecrans/preparer', (i) => ({ module, fonctionnalite, forme: ['list', 'form', 'dashboard'][i] })),
  };
}

/** Propositions du banc, par projet : le renommage d'une entité très citée, et deux lignes sur un formulaire. */
export const PROPOSITIONS = {
  'guichet-epreuve': {
    renommage: { demande: 'Renommer la fiche d\'un agent', perimetre: [{ module: 'guichet', entite: 'FicheAgent' }], operations: [{ op: 'renommer', genre: 'entite', module: 'guichet', ancien: 'FicheAgent', nouveau: 'DossierAgent', pourquoi: 'demande de l\'analyste' }] },
    deuxLignes: {
      demande: 'Ajouter un motif libre à la demande de niveau d\'accès et le placer sur sa fiche',
      perimetre: [{ module: 'acces', entite: 'NiveauAcces' }, { module: 'acces', fonctionnalite: 'niveau-acces' }],
      operations: [
        { op: 'ajouterAttribut', module: 'acces', entite: 'NiveauAcces', attribut: 'motifLibre', definition: { type: 'text', label: 'Motif libre' }, pourquoi: 'la demande nomme ce motif' },
        { op: 'ajouterComposant', module: 'acces', ecran: 'niveau-acces-detail', parent: '/content/3/tabs/content/0', composant: { field: { bind: 'motifLibre' } }, pourquoi: 'le placer sur la fiche' },
      ],
    },
  },
  'gestion-salles': {
    renommage: { demande: 'Renommer la salle', perimetre: [{ module: 'reservations', entite: 'Salle' }], operations: [{ op: 'renommer', genre: 'entite', module: 'reservations', ancien: 'Salle', nouveau: 'Local', pourquoi: 'demande de l\'analyste' }] },
  },
};

/** Revue exportée d'une proposition (POST /api/propositions/<id>/revue) : durée et taille de la page. */
export async function mesurerRevueExportee(studio, proposition) {
  const p = await appeler(studio, 'POST', '/api/propositions', proposition);
  if (p.status !== 201) throw new Error(`proposition refusée (${p.status}) : ${p.corps?.erreur ?? ''}`);
  const r = await appeler(studio, 'POST', `/api/propositions/${p.corps.id}/revue`, {});
  if (r.status !== 201) throw new Error(`revue refusée (${r.status}) : ${r.corps?.erreur ?? ''}`);
  return { id: p.corps.id, ms: r.ms, octets: r.corps.taille };
}

/**
 * Revue d'un brouillon entier (étape 7, décision 10) : les propositions données sont acceptées dans un brouillon,
 * puis relecture (GET /api/brouillon/relecture), aperçu de la différence finale et page exportée ; le brouillon
 * est abandonné ensuite, pour que le projet reste tel quel. Mesures consignées, sans cible à la section 4.
 */
export async function mesurerRevueBrouillon(studio, propositions) {
  for (const proposition of propositions) {
    const p = await appeler(studio, 'POST', '/api/propositions', proposition);
    if (p.status !== 201) throw new Error(`proposition refusée (${p.status}) : ${p.corps?.erreur ?? ''}`);
    const a = await appeler(studio, 'POST', `/api/propositions/${p.corps.id}/accepter`, { brouillon: true });
    if (a.status !== 200) throw new Error(`acceptation dans le brouillon refusée (${a.status}) : ${a.corps?.erreur ?? ''}`);
  }
  try {
    const relecture = await appeler(studio, 'GET', '/api/brouillon/relecture');
    const vues = await appeler(studio, 'GET', '/api/brouillon/vues');
    const apercu = await appeler(studio, 'GET', '/api/brouillon/apercu');
    const revue = await appeler(studio, 'POST', '/api/brouillon/revue', {});
    if (revue.status !== 201) throw new Error(`revue du brouillon refusée (${revue.status}) : ${revue.corps?.erreur ?? ''}`);
    return {
      'brouillon.relecture.ms': relecture.ms, 'brouillon.relecture.octets': relecture.octets, 'brouillon.changements': relecture.corps.changements.length,
      'brouillon.vues.ms': vues.ms, 'brouillon.vues.octets': vues.octets,
      'brouillon.apercu.ms': apercu.ms, 'brouillon.apercu.octets': apercu.octets, 'brouillon.apercu.touches': apercu.corps.touches ?? null,
      'brouillon.export.ms': revue.ms, 'brouillon.export.octets': revue.corps.taille,
    };
  } finally {
    await appeler(studio, 'POST', '/api/brouillon/abandonner', { motif: 'banc' });
  }
}

/**
 * Parcours de référence de l'assistant (section 11), rejoué par code et sans IA : « ajouter un champ texte à un
 * formulaire et le placer sur sa fiche ». On compte les octets de ce que le modèle lirait : outils et consigne, la
 * demande, chaque appel (entrée) et chaque résultat, tels que les outils les rendent (JSON compact depuis l'étape 8).
 * - `lectures` : le parcours au grain de l'élément (étape 8) : résumé du module visé, fiche de l'entité, puis l'écran
 *   (pour ses pointeurs) et la fonctionnalité en fichiers entiers ;
 * - `fichiers` : le parcours d'avant l'étape 8 (résumé du projet entier, domaine du module, écran, fonctionnalité),
 *   mesuré pour comparaison, en compact et en JSON indenté (la forme des résultats d'avant l'étape 8).
 * La proposition de deux lignes et les scénarios de la fonctionnalité sur la proposition terminent les deux.
 */
export const PARCOURS = {
  'guichet-epreuve': {
    demande: 'Ajouter un motif libre à la demande de niveau d\'accès et le placer sur sa fiche',
    module: 'acces', fonctionnalite: 'niveau-acces',
    lectures: [
      ['projet_resume', { module: 'acces' }, 'resumeModule'],
      ['element_lire', { sorte: 'entite', module: 'acces', nom: 'NiveauAcces' }, 'entite'],
      ['projet_lire', { fichier: 'modules/acces/features/niveau-acces/screens/niveau-acces-detail.json' }, 'ecran'],
      ['projet_lire', { fichier: 'modules/acces/features/niveau-acces/feature.json' }, 'fonctionnalite'],
    ],
    fichiers: ['modules/acces/domain.json', 'modules/acces/features/niveau-acces/screens/niveau-acces-detail.json', 'modules/acces/features/niveau-acces/feature.json'],
    proposition: PROPOSITIONS['guichet-epreuve'].deuxLignes,
  },
  'suivi-achats': {
    demande: 'Ajouter un motif libre à la demande d\'achat et le placer sur sa fiche',
    module: 'achats', fonctionnalite: 'demander-achat',
    lectures: [
      ['projet_resume', { module: 'achats' }, 'resumeModule'],
      ['element_lire', { sorte: 'entite', module: 'achats', nom: 'DemandeAchat' }, 'entite'],
      ['projet_lire', { fichier: 'modules/achats/features/demander-achat/screens/demande-detail.json' }, 'ecran'],
      ['projet_lire', { fichier: 'modules/achats/features/demander-achat/feature.json' }, 'fonctionnalite'],
    ],
    fichiers: ['modules/achats/domain.json', 'modules/achats/features/demander-achat/screens/demande-detail.json', 'modules/achats/features/demander-achat/feature.json'],
    proposition: {
      demande: 'Ajouter un motif libre à la demande d\'achat et le placer sur sa fiche',
      perimetre: [{ module: 'achats', entite: 'DemandeAchat' }, { module: 'achats', fonctionnalite: 'demander-achat' }],
      operations: [
        { op: 'ajouterAttribut', module: 'achats', entite: 'DemandeAchat', attribut: 'motifLibre', definition: { type: 'text', label: 'Motif libre' }, pourquoi: 'la demande nomme ce motif' },
        { op: 'ajouterComposant', module: 'achats', ecran: 'demande-detail', parent: '/content/4/tabs/content/0', composant: { field: { bind: 'motifLibre' } }, pourquoi: 'le placer sur la fiche' },
      ],
    },
  },
};

export async function mesurerAssistant(dossier, parcours, { catalogue = CATALOGUE } = {}) {
  const boite = boiteAOutils({ dossier, catalogue, mode: 'proposer' });
  await boite.types();
  const outils = octets(JSON.stringify(boite.outils.map(({ name, description, inputSchema }) => ({ name, description, input_schema: inputSchema }))));
  const consigne = octets(consigneSysteme('proposer'));
  const demande = octets(messageAnalyste({ demande: parcours.demande, mode: 'proposer' }));
  const appel = async (liste, nom, entree, etiquette = nom) => {
    const r = await boite.appeler(nom, entree);
    if (r.erreur) throw new Error(`${nom} en erreur : ${r.texte}`);
    liste.push({ etiquette, outil: nom, entree: octets(JSON.stringify(entree)), resultat: octets(r.texte), indente: octets(JSON.stringify(r.resultat, null, 2)) });
    return r.resultat;
  };
  const etapes = [];
  for (const [nom, entree, etiquette] of parcours.lectures) await appel(etapes, nom, entree, etiquette);
  // Parcours d'avant l'étape 8, pour comparaison : résumé du projet entier et fichiers entiers.
  const avant = [];
  await appel(avant, 'projet_resume', {});
  for (const fichier of parcours.fichiers) await appel(avant, 'projet_lire', { fichier }, fichier);
  const fin = [];
  const p = await appel(fin, 'proposer', parcours.proposition);
  if (!p.valide) throw new Error(`la proposition du parcours n'est pas valide : ${JSON.stringify(p.anomalies ?? p).slice(0, 400)}`);
  await appel(fin, 'scenarios_jouer', { fonctionnalite: `${parcours.module}:${parcours.fonctionnalite}`, proposition: p.id });
  const fixe = outils + consigne + demande;
  const somme = (liste, cle = 'resultat') => liste.reduce((n, x) => n + x.entree + x[cle], 0);
  return {
    outils, consigne, demande, etapes: [...etapes, ...fin], avant,
    resume: avant[0].resultat,
    resumeModule: etapes.find((e) => e.etiquette === 'resumeModule')?.resultat ?? null,
    total: fixe + somme(etapes) + somme(fin),
    totalFichiers: fixe + somme(avant) + somme(fin),
    totalFichiersIndente: fixe + somme(avant, 'indente') + somme(fin, 'indente'),
  };
}

// ---- Mesures dans le navigateur ---------------------------------------------------------------------

/**
 * Prépare une page, avant le premier goto : un compteur des appels en vol (fetch) et les fonctions du banc
 * (window.__defarBanc), posés par un script d'initialisation (la politique de contenu du studio n'admet pas
 * de code évalué).
 * - attendre(debut, calme, declencher) : déclenche, puis attend qu'aucun appel ne soit en vol et qu'aucune
 *   mutation du DOM ne soit venue depuis `calme` ms ; rend l'instant de la dernière mutation et celui de la
 *   dernière mutation hors des aperçus ([data-modele-apercu], [data-apercu-ecran]), qui arrivent après le
 *   dessin de la vue et sont mesurés à part (aperçu hors cache) ;
 * - etat() : nœuds, hauteur et largeur du document.
 */
export async function preparerPage(page) {
  await page.addInitScript(() => {
    window.__defarEnVol = 0;
    const f = window.fetch.bind(window);
    window.fetch = async (...a) => { window.__defarEnVol += 1; try { return await f(...a); } finally { window.__defarEnVol -= 1; } };
    const horsApercu = (n) => !(n.nodeType === 1 ? n : n.parentElement)?.closest?.('[data-modele-apercu], [data-apercu-ecran]');
    window.__defarBanc = {
      async attendre(debut, calme, declencher) {
        let derniere = debut;
        let derniereVue = debut;
        const obs = new MutationObserver((ms) => { const t = performance.now(); derniere = t; if (ms.some((m) => horsApercu(m.target))) derniereVue = t; });
        obs.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
        declencher();
        // Au plus 60 s : une page qui ne se stabilise pas fait échouer la mesure au lieu de la suspendre.
        const limite = performance.now() + 60000;
        await new Promise((ok, ko) => {
          const v = () => {
            if (performance.now() - derniere > calme && !window.__defarEnVol) ok();
            else if (performance.now() > limite) ko(new Error(`page instable après 60 s (${window.__defarEnVol} appel(s) en vol)`));
            else setTimeout(v, 25);
          };
          setTimeout(v, 50);
        }).finally(() => obs.disconnect());
        return { derniere, derniereVue };
      },
      // Nœuds du corps seul, comme la signature du DOM : les annonces modulepreload de l'en-tête (étape 3) n'y
      // entrent pas, si bien que les cibles gardent le repère sur lequel elles ont été fixées.
      etat: () => ({ noeuds: document.body.querySelectorAll('*').length, hauteur: document.documentElement.scrollHeight, largeur: document.documentElement.scrollWidth, fenetre: document.documentElement.clientWidth }),
    };
  });
}

/**
 * Entre dans une vue par son adresse (changement du fragment, comme un clic du menu) et attend l'état stable.
 * Rend { ms (jusqu'à la dernière mutation de la vue, aperçus exclus), noeuds, hauteur, debordement (px de
 * défilement horizontal) }.
 */
export async function entrerDansVue(page, adresse, { calme = 400 } = {}) {
  return page.evaluate(async ({ adresse, calme }) => {
    const debut = performance.now();
    const { derniereVue } = await window.__defarBanc.attendre(debut, calme, () => { if (location.hash === adresse) dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = adresse; });
    const e = window.__defarBanc.etat();
    return { ms: Math.round(derniereVue - debut), noeuds: e.noeuds, hauteur: e.hauteur, debordement: Math.max(0, e.largeur - e.fenetre) };
  }, { adresse, calme });
}

/** Ouvre le studio et attend la vue d'ensemble. */
export async function ouvrirStudio(page, studio, adresse = '') {
  await page.goto(`${studio.adresse}${adresse}`);
  await page.locator('wf-layout').first().waitFor();
  await page.evaluate(() => window.WF?.ready?.());
  await attendreStable(page);
}

/** Attend l'état stable sans rien déclencher. */
export async function attendreStable(page, calme = 400) {
  await page.evaluate((calme) => window.__defarBanc.attendre(performance.now(), calme, () => {}), calme);
}

/** Toutes les vues, l'une après l'autre (celles absentes du menu comprises : leur adresse répond). */
export async function mesurerVues(page, vues = VUES) {
  const resultat = {};
  for (const v of vues) {
    const m = await entrerDansVue(page, v.adresse);
    resultat[v.cle] = { ...m, ecrans: arrondi(m.hauteur / FENETRE.height) };
  }
  return resultat;
}

/**
 * Tas JavaScript de la page (acquis de la section 4 : « tas JS stable autour de 10 Mo » ; c'est le tas de la page
 * du studio, pas celui du processus du serveur) : octets utilisés après un ramasse-miettes forcé, par le protocole
 * de Chromium (HeapProfiler.collectGarbage, Runtime.getHeapUsage).
 */
export async function mesurerTas(page) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('HeapProfiler.collectGarbage');
    const { usedSize } = await cdp.send('Runtime.getHeapUsage');
    return usedSize;
  } finally { await cdp.detach(); }
}

/** Défilement horizontal de chaque vue à une largeur donnée (px ; 0 attendu). */
export async function debordements(page, vues = VUES) {
  const r = {};
  for (const v of vues) r[v.cle] = (await entrerDansVue(page, v.adresse)).debordement;
  return r;
}

/**
 * Atteindre la `entite`-ième entité et le `ecran`-ième écran (dans l'ordre de leur colonne d'objet), à la souris
 * depuis la vue d'ensemble : un clic au menu, un clic sur le titre du groupe s'il est fermé, un clic sur la ligne
 * (la colonne défile dans son cadre, ce qui n'est pas un clic) ; puis par la recherche : saisir le libellé dans le
 * champ de la barre du haut, cliquer le résultat dans le groupe de sa sorte (deux actions ; un défilement du panneau ou de la page pour voir
 * le résultat en compte une de plus). Rend, pour chacun :
 * { rang, nombre, clics, defilement (px de défilement de la page pour voir la ligne puis la fiche), titre (position
 * du titre de la fiche dans la fenêtre), recherche (actions), libelle } ; `clics` et `recherche` valent null
 * quand l'élément n'est pas atteint (fiche non ouverte, ou titre hors de la fenêtre).
 */
export async function atteindre(page, { entite = 45, ecran = 68 } = {}) {
  const menu = (adresse) => page.locator(`aside.wf-layout-sidebar a[href="${adresse}"]`).first();
  const cliquer = async (cible, compte) => { await cible.click(); compte.clics += 1; await attendreStable(page); };
  const titreFiche = () => page.evaluate(() => {
    const t = document.querySelector('[data-modele-detail] [data-titre-fiche]');
    if (!t) return null;
    const z = t.getBoundingClientRect();
    return z.top >= 0 && z.bottom <= innerHeight ? { haut: Math.round(z.top), texte: t.textContent.trim() } : { haut: Math.round(z.top), texte: t.textContent.trim(), horsFenetre: true };
  });
  // La fiche se lit au serveur : sur une machine lente, la page paraît stable avant sa réponse. On attend donc la fiche
  // demandée, cinq secondes au plus ; non venue, elle compte comme non atteinte.
  const ficheVenue = (libelle) => page.waitForFunction((l) => document.querySelector('[data-modele-detail] [data-titre-fiche]')?.textContent.includes(l), libelle, { timeout: 5000 }).then(() => attendreStable(page), () => {});
  const parcourir = async (vue, sorte, rang) => {
    await entrerDansVue(page, '#/');
    await page.evaluate(() => scrollTo(0, 0));
    const compte = { clics: 0 };
    await cliquer(menu(`#/modele/${vue}`), compte);
    const lignes = page.locator(`[data-colonne="${vue}"] a[data-ligne-objet]`);
    const nombre = await lignes.count();
    if (nombre < rang) return { rang, nombre, clics: null, defilement: null, titre: null, recherche: null, libelle: null };
    const ligne = lignes.nth(rang - 1);
    const libelle = (await ligne.locator('strong').textContent()).trim();
    const adresse = await ligne.getAttribute('href');
    if (!(await ligne.evaluate((n) => n.closest('details')?.open ?? true))) await cliquer(ligne.locator('xpath=ancestor::details[1]/summary'), compte);
    await ligne.scrollIntoViewIfNeeded();
    let defilement = await page.evaluate(() => scrollY);
    await cliquer(ligne, compte);
    await ficheVenue(libelle);
    const t = await titreFiche();
    defilement = Math.max(defilement, await page.evaluate(() => scrollY));
    const atteinte = Boolean(t && !t.horsFenetre && t.texte.includes(libelle)) && (await page.evaluate(() => location.hash)) === adresse;
    // Par la recherche : depuis la vue d'ensemble, le libellé saisi, puis le résultat de la bonne sorte cliqué.
    await entrerDansVue(page, '#/');
    const r = { clics: 0 };
    await page.locator('wf-input[data-recherche] input').fill(libelle);
    r.clics += 1;
    const resultat = page.locator(`[data-recherche-resultats] [data-recherche-groupe="${sorte}"] a[data-resultat][href="${adresse}"]`).first();
    let recherche = null;
    try {
      await resultat.waitFor({ timeout: 5000 });
      // Relecture de l'étape 5 : le résultat doit se voir sans rien faire défiler (dans le panneau des résultats
      // et dans la fenêtre) ; sinon le défilement compte pour une action de plus.
      const visible = await resultat.evaluate((a) => {
        const z = a.getBoundingClientRect();
        const panneau = a.closest('.studio-recherche-resultats, [data-recherche-resultats]')?.getBoundingClientRect();
        const dansPanneau = !panneau || (z.top >= panneau.top && z.bottom <= panneau.bottom);
        return z.height > 0 && dansPanneau && z.top >= 0 && z.bottom <= innerHeight;
      });
      if (!visible) { await resultat.scrollIntoViewIfNeeded(); r.clics += 1; }
      await cliquer(resultat, r);
      await ficheVenue(libelle);
      const tr = await titreFiche();
      if (tr && !tr.horsFenetre && tr.texte.includes(libelle) && (await page.evaluate(() => location.hash)) === adresse) recherche = r.clics;
    } catch { recherche = null; }
    await page.evaluate(() => scrollTo(0, 0));
    return { rang, nombre, clics: atteinte ? compte.clics : null, defilement, titre: t?.haut ?? null, recherche, libelle };
  };
  return { entite: await parcourir('objets', 'entite', entite), ecran: await parcourir('ecrans', 'ecran', ecran) };
}

/**
 * Page de revue d'une proposition dans le studio, avant tout dépli : nœuds, hauteur, écrans rendus dans
 * « Ce que verra l'utilisateur ». La proposition est créée par l'API.
 */
export async function mesurerRevueStudio(page, studio, proposition) {
  const p = await appeler(studio, 'POST', '/api/propositions', proposition);
  if (p.status !== 201) throw new Error(`proposition refusée (${p.status}) : ${p.corps?.erreur ?? ''}`);
  const m = await entrerDansVue(page, `#/propositions/${p.corps.id}`, { calme: 800 });
  const ecransRendus = await page.locator('[data-apercu-ecran]').count();
  return { id: p.corps.id, noeuds: m.noeuds, hauteur: m.hauteur, ecransRendus };
}

/** Modification par défaut du redessin : le libellé de la première entité d'un domain.json (rend le texte attendu). */
export function changerLibelleEntite(domaine) {
  const cible = Object.keys(domaine.entities ?? {})[0];
  const label = domaine.entities[cible].label;
  const nouveau = `${(typeof label === 'object' ? label?.singular : label) ?? cible} (banc)`;
  domaine.entities[cible].label = typeof label === 'object' && label ? { ...label, singular: nouveau } : nouveau;
  return nouveau;
}
/** Le libellé d'un élément typé (job, service…) ou d'un document qui porte un `label` texte. */
export function changerLibelle(doc) {
  doc.label = `${doc.label} (banc)`;
  return doc.label;
}

/**
 * Redessin poussé : la page est sur `adresse`, défilée à `defilement` px ; on change `fichier` sur le disque,
 * comme le ferait un éditeur (`modifier` change le document lu et rend le texte que la page doit montrer
 * ensuite ; par défaut, le libellé de la première entité d'un domain.json). Rend la durée entre l'écriture et
 * la dernière mutation du DOM, les octets relus par la page (par route), la position de défilement après le
 * redessin, et si un <details> ouvert avant l'est resté (studio.md, « Limites » de l'étape 7 du studio).
 */
export async function mesurerRedessin(page, dossier, { adresse = '#/modele/objets', fichier, modifier = changerLibelleEntite, defilement = 20000, details: selecteur = 'main details', colonne = null } = {}) {
  await entrerDansVue(page, adresse);
  const chemin = join(dossier, fichier);
  const doc = JSON.parse(readFileSync(chemin, 'utf8'));
  const nouveau = modifier(doc);
  // Un <details> ouvert dans la vue, s'il y en a un.
  const details = await page.evaluate((sel) => { const d = document.querySelector(sel); if (!d) return false; d.open = true; return true; }, selecteur);
  await page.evaluate((y) => scrollTo(0, y), defilement);
  const avant = await page.evaluate(() => scrollY);
  // Colonne d'objet (étape 4) : tous ses groupes ouverts par un clic, puis défilée dans son cadre de `colonne` px.
  const corpsColonne = '.studio-colonne-objets .studio-revue-corps';
  const colonneAvant = colonne === null ? null : await page.evaluate(({ sel, y }) => {
    for (const r of document.querySelectorAll('[data-colonne] wf-accordion[data-groupe] > details:not([open]) > summary')) r.click();
    const c = document.querySelector(sel);
    if (!c) return null;
    c.scrollTop = y;
    return c.scrollTop;
  }, { sel: corpsColonne, y: colonne });
  const relus = {};
  const surReponse = async (r) => {
    const route = new URL(r.url()).pathname;
    if (!route.startsWith('/api/') || route === '/api/flux') return;
    try { relus[route] = (relus[route] ?? 0) + (await r.body()).length; } catch { /* réponse sans corps */ }
  };
  page.on('response', surReponse);
  const attente = page.evaluate(async ({ calme, texte, sel, corps }) => {
    // Le redessin commence quand le nouveau libellé paraît ; on attend ensuite l'état stable.
    const limite = performance.now() + 30000;
    await new Promise((ok, ko) => { const v = () => (document.body.innerText.includes(texte) ? ok() : performance.now() > limite ? ko(new Error(`redessin attendu en vain : « ${texte} » absent après 30 s`)) : setTimeout(v, 10)); v(); });
    const { derniere } = await window.__defarBanc.attendre(performance.now(), calme, () => {});
    return { fin: performance.timeOrigin + derniere, defilement: scrollY, details: !!document.querySelector(sel)?.open, colonne: document.querySelector(corps)?.scrollTop ?? null };
  }, { calme: 400, texte: nouveau, sel: selecteur, corps: corpsColonne });
  const ecriture = Date.now();
  writeFileSync(chemin, `${JSON.stringify(doc, null, 2)}\n`);
  const fin = await attente;
  page.off('response', surReponse);
  return { ms: Math.round(fin.fin - ecriture), octets: Object.values(relus).reduce((a, b) => a + b, 0), routes: relus, defilementAvant: avant, defilementApres: fin.defilement, detailsOuvertAvant: details, detailsOuvertApres: fin.details, colonneAvant, colonneApres: colonne === null ? null : fin.colonne };
}

// ---- Signature du DOM (section 4) -------------------------------------------------------------------

/**
 * Signature du DOM de la page : une ligne par élément, indentée selon la profondeur, avec sa balise, ses
 * attributs (triés) qui disent l'état et les liens : data-*, href, class, role, aria-* et disabled ; et son texte
 * propre visible (nœuds texte directs, espaces réduits). Les adresses du serveur d'essai (port, jeton) et les
 * dates sont normalisées. Le contenu de <style>, <script> et <svg> n'y entre pas.
 */
export async function signatureDom(page) {
  return page.evaluate(() => {
    const lignes = [];
    // wf numérote ses composants à chaque dessin : le numéro dit combien de fois la page s'est redessinée, ce qui dépend de
    // la machine. La signature garde les liens entre un onglet et son panneau, par l'ordre d'apparition.
    const rangs = new Map();
    const normaliser = (s) => s.replace(/127\.0\.0\.1:\d+/g, '127.0.0.1:PORT').replace(/jeton=[A-Za-z0-9_-]+/g, 'jeton=JETON')
      .replace(/\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/g, 'JJ/MM/AAAA HH:MM')
      .replace(/\bwf-(\d+)(?=-)/g, (_, n) => { if (!rangs.has(n)) rangs.set(n, rangs.size + 1); return `wf-n${rangs.get(n)}`; });
    const visite = (el, profondeur) => {
      if (el.dataset?.action === 'nouveau-studio') return; // offert seulement quand le nouveau client est construit
      const tag = el.tagName.toLowerCase();
      const garde = (n) => n.startsWith('data-') || n.startsWith('aria-') || ['href', 'class', 'role', 'disabled'].includes(n);
      const attrs = [...el.attributes].filter((a) => garde(a.name) && a.name !== 'data-nouveau-studio').map((a) => `${a.name}=${JSON.stringify(normaliser(a.value))}`).sort();
      let texte = '';
      if (!['style', 'script'].includes(tag)) {
        texte = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
        if (texte && typeof el.checkVisibility === 'function' && !el.checkVisibility()) texte = '';
      }
      lignes.push(`${' '.repeat(profondeur)}${tag}${attrs.length ? ` [${attrs.join(' ')}]` : ''}${texte ? ` « ${normaliser(texte)} »` : ''}`);
      if (['style', 'script', 'svg'].includes(tag)) return;
      for (const c of el.children) visite(c, profondeur + 1);
    };
    visite(document.body, 0);
    return lignes;
  });
}

const signee = (lignes) => ({ empreinte: createHash('sha256').update(lignes.join('\n')).digest('hex').slice(0, 16), noeuds: lignes.length, lignes });

/** Signature de chaque vue d'un projet : { <vue>: { empreinte, noeuds, lignes } }. */
export async function signaturesDesVues(page, vues = VUES) {
  const r = {};
  for (const v of vues) {
    await entrerDansVue(page, v.adresse);
    r[v.cle] = signee(await signatureDom(page));
  }
  return r;
}

/**
 * Proposition de la signature d'un projet, tirée de ses fichiers : un attribut texte ajouté à la première entité
 * de son premier module, et placé sur le premier écran qui montre cette entité s'il en a un (sinon l'attribut seul).
 */
export function propositionDeSignature(dossier) {
  const espace = ouvrirEspace(dossier);
  const elements = elementsDuModele(espace);
  const entite = elements.find((e) => e.sorte === 'entite');
  const operations = [{ op: 'ajouterAttribut', module: entite.module, entite: entite.nom, attribut: 'noteDeSignature', definition: { type: 'text', label: 'Note de signature' }, pourquoi: 'signature du DOM' }];
  return { demande: `Ajouter une note à « ${entite.label} »`, perimetre: [{ module: entite.module, entite: entite.nom }], operations };
}

/**
 * Projet de signature muté (gestion-salles) : deux anomalies, la cible d'une relation inconnue et une fonctionnalité
 * absente accordée à un rôle, pour que la vue « Anomalies » ait des lignes.
 */
export function muterPourSignature(dossier) {
  const ecrire = (f, changer) => { const p = join(dossier, f); const d = JSON.parse(readFileSync(p, 'utf8')); changer(d); writeFileSync(p, `${JSON.stringify(d, null, 2)}\n`); };
  ecrire('modules/reservations/domain.json', (d) => { d.entities.Reservation.relations.salle.target = 'SalleInexistante'; });
  ecrire('modules/reservations/roles.json', (d) => { d.roles.directeur.features = [...(d.roles.directeur.features ?? []), 'fonctionnalite-absente']; });
}

/** États chargés que signe le banc en plus des douze vues (relecture des étapes 2 et 3). */
export const ETATS_CHARGES = ['ecran-choisi', 'propositions-en-attente', 'revue', 'brouillon-ouvert', 'relecture-brouillon'];

/**
 * Signatures d'un projet : les douze vues (studio neuf), puis des états chargés, que la page dessine avec des
 * données : un écran choisi avec son aperçu ; une proposition créée par l'API (propositionDeSignature), dans la
 * liste puis dans sa revue ; enfin le brouillon ouvert par son acceptation, et sa relecture (étape 7). `mutee` (projet invalide) : la vue
 * « Anomalies », l'écran choisi, la liste et la revue, sans brouillon (une proposition sur un projet invalide
 * s'accepte quand même, mais la vue « Anomalies » suffit à l'état invalide).
 */
export async function signaturesDuProjet(page, studio, dossier, { vues = VUES, mutee = false } = {}) {
  const r = {};
  const signer = async (cle, adresse, calme = 400) => { await entrerDansVue(page, adresse, { calme }); r[cle] = signee(await signatureDom(page)); };
  if (mutee) await signer('anomalies', '#/anomalies');
  else Object.assign(r, await signaturesDesVues(page, vues));
  const ecran = elementsDuModele(ouvrirEspace(dossier)).find((e) => e.sorte === 'ecran');
  await signer('ecran-choisi', `#/modele/ecrans/${ecran.module}/${ecran.fonctionnalite}/${ecran.nom}`, 800);
  const p = await appeler(studio, 'POST', '/api/propositions', propositionDeSignature(dossier));
  if (p.status !== 201) throw new Error(`proposition de signature refusée (${p.status}) : ${p.corps?.erreur ?? ''}`);
  await attendreStable(page);
  await signer('propositions-en-attente', '#/propositions');
  await signer('revue', `#/propositions/${p.corps.id}`, 800);
  if (!mutee) {
    const a = await appeler(studio, 'POST', `/api/propositions/${p.corps.id}/accepter`, { brouillon: true });
    if (a.status !== 200) throw new Error(`acceptation dans un brouillon refusée (${a.status}) : ${a.corps?.erreur ?? ''}`);
    await attendreStable(page);
    await signer('brouillon-ouvert', '#/brouillon', 800);
    // Relecture du brouillon entier (étape 7), une fois l'aperçu de la différence finale calculé.
    await entrerDansVue(page, '#/brouillon/revue', { calme: 400 });
    await page.waitForFunction(() => !document.querySelector('[data-apercu-chargement]'), null, { timeout: 30000 });
    await signer('relecture-brouillon', '#/brouillon/revue', 800);
  }
  return r;
}

/** Texte d'une signature, tel qu'il est rangé dans le dépôt (tests/studio-echelle/signatures/<projet>.txt). */
export const texteSignatures = (signatures) => `${Object.entries(signatures).map(([vue, s]) => `== ${vue} ${s.empreinte} (${s.noeuds} éléments)\n${s.lignes.join('\n')}`).join('\n')}\n`;
/** Relit un fichier de signatures : { <vue>: { empreinte, lignes } }. */
export function lireSignatures(texte) {
  const r = {};
  let cle = null;
  for (const ligne of texte.replace(/\n$/, '').split('\n')) {
    const m = /^== (\S+) ([0-9a-f]{16}) \(\d+ éléments\)$/.exec(ligne);
    if (m) { cle = m[1]; r[cle] = { empreinte: m[2], lignes: [] }; } else if (cle) r[cle].lignes.push(ligne);
  }
  return r;
}
/** Première différence entre deux listes de lignes (pour un message lisible). */
export function premiereDifference(attendu, obtenu) {
  const n = Math.max(attendu.length, obtenu.length);
  for (let i = 0; i < n; i += 1) if (attendu[i] !== obtenu[i]) return { ligne: i + 1, attendu: attendu[i] ?? '(fin)', obtenu: obtenu[i] ?? '(fin)' };
  return null;
}
