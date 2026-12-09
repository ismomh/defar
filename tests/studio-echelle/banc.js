// Banc du studio à l'échelle (chantier 14, docs/conception-studio-echelle.md, décision 1 et section 4) :
// mesures rejouables sur une copie temporaire d'un projet, sans rien changer au studio. Le studio est lancé
// par demarrerStudio (moteur simulé), la page est ouverte dans Chromium (Playwright) en 1360 × 900.
// Servi à tests/studio-echelle.test.js (CI, job « Studio dans un navigateur ») et à scripts/mesurer-studio.mjs
// (mesure à la main, sur n'importe quel projet). Les tailles sont en octets ; « Ko » vaut 1 024 octets.
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boiteAOutils } from '../../src/assistant/moteurs/en-processus.js';
import { consigneSysteme, messageAnalyste } from '../../src/assistant/moteurs/consigne.js';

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
 * Routes du studio : GET /api/projet (premier appel, puis médiane des appels suivants), GET /api/modele (le
 * modèle entier, que l'index et la fiche remplaceront), et les routes que l'étape 2 ajoutera (index, fiche,
 * droits d'un module) : mesurées si elles répondent, `null` sinon.
 */
export async function mesurerApi(studio, { repetitions = 5 } = {}) {
  const premier = await appeler(studio, 'GET', '/api/projet');
  const suivants = [];
  for (let i = 0; i < repetitions; i += 1) suivants.push(await appeler(studio, 'GET', '/api/projet'));
  const modele = await appeler(studio, 'GET', '/api/modele');
  const facultative = async (chemin) => { const r = await appeler(studio, 'GET', chemin); return r.status === 200 ? r.octets : null; };
  return {
    projet: { octets: suivants.at(-1).octets, premierMs: premier.ms, ms: mediane(suivants.map((x) => x.ms)), mesures: suivants.map((x) => x.ms) },
    modele: { octets: modele.status === 200 ? modele.octets : null },
    index: { octets: await facultative('/api/modele/index') },
    corps: { projet: premier.corps, modele: modele.corps },
  };
}

/**
 * Aperçu d'écrans du modèle hors cache (GET /api/modele/apercu) : `nombre` écrans pris dans l'ordre de la vue
 * « Écrans », chacun demandé une fois (le cache du serveur est par écran et par persona).
 */
export async function mesurerApercus(studio, modele, { nombre = 4 } = {}) {
  const ecrans = (modele?.ecrans ?? []).slice(0, nombre);
  const ms = [];
  for (const e of ecrans) {
    const r = await appeler(studio, 'GET', `/api/modele/apercu?module=${encodeURIComponent(e.module)}&fonctionnalite=${encodeURIComponent(e.fonctionnalite)}&ecran=${encodeURIComponent(e.ecran)}`);
    if (r.status === 200) ms.push(r.ms);
  }
  return { ms: mediane(ms), max: ms.length ? Math.max(...ms) : null, mesures: ms };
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
 * Parcours de référence de l'assistant (section 11), rejoué par code et sans IA : résumé du projet, domaine du
 * module, écran de détail et fonctionnalité, une proposition de deux lignes, puis les scénarios de la
 * fonctionnalité sur la proposition. On compte les octets de ce que le modèle lirait : outils et consigne, la
 * demande, chaque appel (entrée) et chaque résultat ; en JSON indenté (tel qu'aujourd'hui) et en JSON compact.
 */
export const PARCOURS = {
  'guichet-epreuve': {
    demande: 'Ajouter un motif libre à la demande de niveau d\'accès et le placer sur sa fiche',
    module: 'acces', fonctionnalite: 'niveau-acces',
    fichiers: ['modules/acces/domain.json', 'modules/acces/features/niveau-acces/screens/niveau-acces-detail.json', 'modules/acces/features/niveau-acces/feature.json'],
    proposition: PROPOSITIONS['guichet-epreuve'].deuxLignes,
  },
  'suivi-achats': {
    demande: 'Ajouter un motif libre à la demande d\'achat et le placer sur sa fiche',
    module: 'achats', fonctionnalite: 'demander-achat',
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
  const etapes = [];
  const appel = async (nom, entree, etiquette = nom) => {
    const r = await boite.appeler(nom, entree);
    if (r.erreur) throw new Error(`${nom} en erreur : ${r.texte}`);
    const e = octets(JSON.stringify(entree));
    etapes.push({ etiquette, outil: nom, entree: e, resultat: octets(r.texte), compact: octets(JSON.stringify(r.resultat)) });
    return r.resultat;
  };
  await appel('projet_resume', {});
  for (const fichier of parcours.fichiers) await appel('projet_lire', { fichier }, fichier);
  const p = await appel('proposer', parcours.proposition);
  if (!p.valide) throw new Error(`la proposition du parcours n'est pas valide : ${JSON.stringify(p.anomalies ?? p).slice(0, 400)}`);
  await appel('scenarios_jouer', { fonctionnalite: `${parcours.module}:${parcours.fonctionnalite}`, proposition: p.id });
  const fixe = outils + consigne + demande;
  const somme = (cle) => etapes.reduce((n, x) => n + x.entree + x[cle], 0);
  return {
    outils, consigne, demande, etapes,
    resume: etapes[0].resultat,
    total: fixe + somme('resultat'),
    totalCompact: fixe + somme('compact'),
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
        await new Promise((ok) => { const v = () => (performance.now() - derniere > calme && !window.__defarEnVol ? ok() : setTimeout(v, 25)); setTimeout(v, 50); });
        obs.disconnect();
        return { derniere, derniereVue };
      },
      etat: () => ({ noeuds: document.querySelectorAll('*').length, hauteur: document.documentElement.scrollHeight, largeur: document.documentElement.scrollWidth, fenetre: document.documentElement.clientWidth }),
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

/** Défilement horizontal de chaque vue à une largeur donnée (px ; 0 attendu). */
export async function debordements(page, vues = VUES) {
  const r = {};
  for (const v of vues) r[v.cle] = (await entrerDansVue(page, v.adresse)).debordement;
  return r;
}

/**
 * Atteindre la 45e entité (vue « Objets gérés ») et le 68e écran (vue « Écrans ») sans clavier :
 * - entité : un clic au menu, puis le défilement de page qui amène sa carte en haut ;
 * - écran : un clic au menu, le défilement qui amène sa ligne dans la fenêtre, un clic sur la ligne ; puis la
 *   position du titre de l'écran choisi (négative : au-dessus de la fenêtre, la sélection paraît sans effet).
 * `recherche` : nombre d'actions par une recherche, `null` tant que le studio n'en a pas (étape 4).
 */
export async function atteindre(page, { entite = 45, ecran = 68 } = {}) {
  await entrerDansVue(page, '#/modele/objets');
  const e = await page.evaluate((rang) => {
    const cartes = document.querySelectorAll('[data-modele-entite]');
    const c = cartes[rang - 1];
    return { nombre: cartes.length, defilement: c ? Math.max(0, Math.round(c.getBoundingClientRect().top + scrollY)) : null };
  }, entite);
  await entrerDansVue(page, '#/modele/ecrans');
  const lignes = page.locator('[data-modele-ecran]');
  const nombre = await lignes.count();
  let x = { nombre, defilement: null, titre: null };
  if (nombre >= ecran) {
    const ligne = lignes.nth(ecran - 1);
    const defilement = await ligne.evaluate((n) => Math.max(0, Math.round(n.getBoundingClientRect().bottom + scrollY - innerHeight)));
    await ligne.scrollIntoViewIfNeeded();
    await ligne.click();
    await attendreStable(page);
    const titre = await page.evaluate(() => { const t = document.querySelector('[data-titre-ecran]'); return t ? Math.round(t.getBoundingClientRect().top) : null; });
    x = { nombre, defilement, titre };
    await page.evaluate(() => scrollTo(0, 0));
  }
  return {
    entite: { rang: entite, nombre: e.nombre, clics: 1, defilement: e.defilement, recherche: null },
    ecran: { rang: ecran, nombre: x.nombre, clics: 2, defilement: x.defilement, titre: x.titre, recherche: null },
  };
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

/**
 * Redessin poussé : la page est sur `adresse`, défilée à `defilement` px ; on change le libellé d'une entité
 * dans `fichier` (domain.json), sur le disque, comme le ferait un éditeur. Rend la durée entre l'écriture et
 * la dernière mutation du DOM, les octets relus par la page, la position de défilement après le redessin, et
 * si un <details> ouvert avant l'est resté (studio.md, « Limites » de l'étape 7 du studio).
 */
export async function mesurerRedessin(page, dossier, { adresse = '#/modele/objets', fichier, entite, defilement = 20000 } = {}) {
  await entrerDansVue(page, adresse);
  const chemin = join(dossier, fichier);
  const domaine = JSON.parse(readFileSync(chemin, 'utf8'));
  const cible = entite ?? Object.keys(domaine.entities ?? {})[0];
  const nouveau = `${domaine.entities[cible].label ?? cible} (banc)`;
  // Un <details> ouvert dans la vue, s'il y en a un.
  const details = await page.evaluate(() => { const d = document.querySelector('main details'); if (!d) return false; d.open = true; return true; });
  await page.evaluate((y) => scrollTo(0, y), defilement);
  const avant = await page.evaluate(() => scrollY);
  let relus = 0;
  const surReponse = async (r) => { if (!r.url().includes('/api/')) return; try { relus += (await r.body()).length; } catch { /* flux */ } };
  page.on('response', surReponse);
  const attente = page.evaluate(async ({ calme, texte }) => {
    // Le redessin commence quand le nouveau libellé paraît ; on attend ensuite l'état stable.
    await new Promise((ok) => { const v = () => (document.body.innerText.includes(texte) ? ok() : setTimeout(v, 10)); v(); });
    const { derniere } = await window.__defarBanc.attendre(performance.now(), calme, () => {});
    return { fin: performance.timeOrigin + derniere, defilement: scrollY, details: !!document.querySelector('main details[open]') };
  }, { calme: 400, texte: nouveau });
  domaine.entities[cible].label = nouveau;
  const ecriture = Date.now();
  writeFileSync(chemin, `${JSON.stringify(domaine, null, 2)}\n`);
  const fin = await attente;
  page.off('response', surReponse);
  return { ms: Math.round(fin.fin - ecriture), octets: relus, defilementAvant: avant, defilementApres: fin.defilement, detailsOuvertAvant: details, detailsOuvertApres: fin.details };
}

// ---- Signature du DOM (section 4) -------------------------------------------------------------------

/**
 * Signature du DOM de la page : une ligne par élément, indentée selon la profondeur, avec sa balise, ses
 * attributs data-* (triés) et son texte propre visible (nœuds texte directs, espaces réduits). Les adresses du
 * serveur d'essai (port, jeton) sont normalisées. Le contenu de <style>, <script> et <svg> n'y entre pas.
 */
export async function signatureDom(page) {
  return page.evaluate(() => {
    const lignes = [];
    const normaliser = (s) => s.replace(/127\.0\.0\.1:\d+/g, '127.0.0.1:PORT').replace(/jeton=[A-Za-z0-9_-]+/g, 'jeton=JETON');
    const visite = (el, profondeur) => {
      const tag = el.tagName.toLowerCase();
      const attrs = [...el.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `${a.name}=${JSON.stringify(normaliser(a.value))}`).sort();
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

/** Signature de chaque vue d'un projet : { <vue>: { empreinte, noeuds, lignes } }. */
export async function signaturesDesVues(page, vues = VUES) {
  const r = {};
  for (const v of vues) {
    await entrerDansVue(page, v.adresse);
    const lignes = await signatureDom(page);
    r[v.cle] = { empreinte: createHash('sha256').update(lignes.join('\n')).digest('hex').slice(0, 16), noeuds: lignes.length, lignes };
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
