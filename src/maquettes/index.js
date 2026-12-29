// Maquettes wf navigables d'une application décrite par un projet defar (docs/maquettes.md).
// Déterministe et sans IA : le moteur de référence exécute le modèle avec le jeu d'essai, chaque persona
// lit l'API comme le ferait le client, et ses écrans sont traduits en composants wf ordinaires.
import { readFileSync } from 'node:fs';
import { demarrer } from '../execution/demarrage.js';
import { jouerScenarios, transportLocal } from '../execution/scenarios.js';
import { creerFormat } from './format.js';
import { elementDeListe, serialiser } from './html.js';
import {
  applicationWf, contenuAccueil, contenuProcessus, creerNotes, documentHtml, gabarit, menuDuPersona, pagesDuPersona, specs,
} from './pages.js';

export const REGISTRE = JSON.parse(readFileSync(new URL('../wf-registre.json', import.meta.url), 'utf8'));
export const CDN_WF = `https://cdn.jsdelivr.net/gh/ismomh/wf@${REGISTRE.version}/lib/`;
/**
 * Empreintes sha384 de wf.js et wf.css à la version du registre (scripts/importer-wf.mjs) : émises en
 * attributs integrity (avec crossorigin="anonymous") chaque fois que wf vient du CDN, pour qu'un fichier
 * modifié (étiquette déplacée, CDN compromis) ne soit ni exécuté ni appliqué.
 */
export const INTEGRITE_WF = REGISTRE.integrite ?? {};
/** Attributs d'intégrité d'un fichier de wf (« wf.js » ou « wf.css ») servi depuis `base` : vides hors du CDN. */
export const attributsIntegrite = (base, fichier) => (base === CDN_WF && INTEGRITE_WF[fichier] ? ` integrity="${INTEGRITE_WF[fichier]}" crossorigin="anonymous"` : '');

/** Source de données d'un persona : lectures de l'API du moteur, mises en cache. */
export function creerSource(api, persona, avertir, aujourdhui = () => null) {
  const cache = new Map();
  const appeler = (methode, chemin, requete = {}, corps = null) => {
    const propre = Object.fromEntries(Object.entries(requete).filter(([, v]) => v !== undefined && v !== null && v !== ''));
    const cle = JSON.stringify([methode, chemin, propre, corps]);
    if (cache.has(cle)) return cache.get(cle);
    let r = api.traiter({ methode, chemin, requete: propre, corps, identifiant: persona });
    // Un chemin d'une colonne que le persona ne peut pas lire : on redemande sans les chemins.
    if (r.status >= 400 && propre.fields?.includes('.')) {
      const fields = [...new Set(propre.fields.split(',').map((f) => f.split('.')[0]))].join(',');
      r = api.traiter({ methode, chemin, requete: { ...propre, fields }, corps, identifiant: persona });
    }
    const sortie = r.status < 400 ? r.corps : null;
    if (r.status >= 400 && r.status !== 404) avertir(`${persona} : ${methode} ${chemin} → ${r.status} ${r.corps?.detail ?? ''}`.trim());
    cache.set(cle, sortie);
    return sortie;
  };
  const chemin = (ref) => `/api/data/${ref.replace(':', '/')}`;
  return {
    appeler,
    lister: (entite, params) => appeler('GET', chemin(entite), params),
    agreger: (entite, params) => appeler('GET', `${chemin(entite)}/aggregate`, params),
    lire: (entite, id) => appeler('GET', `${chemin(entite)}/${encodeURIComponent(id)}`),
    lies: (entite, id, relation, params) => appeler('GET', `${chemin(entite)}/${encodeURIComponent(id)}/${relation}`, params),
    defauts: (entite) => appeler('GET', `${chemin(entite)}/defaults`),
    aujourdhui,
    conditions: (ecran, corps) => appeler('POST', `/api/screens/${ecran.module}/${ecran.id}/conditions`, {}, corps)?.conditions ?? {},
  };
}

/**
 * Joue les premières étapes d'un scénario du jeu d'essai pour placer les données dans l'état voulu.
 * @param {string} designation « id » ou « id@n » (n premières étapes ; toutes par défaut)
 */
async function jouerDebut(demarrage, designation) {
  const [id, n] = designation.split('@');
  const s = demarrage.essai.scenarios.find((x) => x.id === id || x.id.split(':').pop() === id);
  if (!s) throw new Error(`scénario inconnu : ${id} (connus : ${demarrage.essai.scenarios.map((x) => x.id.split(':').pop()).join(', ')})`);
  const etapes = n === undefined ? s.steps : s.steps.slice(0, Number(n));
  const bilan = await jouerScenarios({ modele: demarrage.modele, essai: demarrage.essai, transport: transportLocal(demarrage.api), scenarios: [{ ...s, steps: etapes }] });
  const r = bilan.resultats[0];
  if (!r.ok) throw new Error(`le scénario ${s.id} échoue : ${r.erreur ?? r.etapes.find((e) => !e.ok)?.erreurs.join(' ; ')}`);
  return { id: s.id, label: s.label, etapes: etapes.length, total: s.steps.length };
}

/**
 * Produit les maquettes d'un projet, sans rien écrire.
 * @param {object} options
 *   dossier, catalogue : projet et catalogue ; personas : identifiants à garder (tous par défaut) ;
 *   wf : { mode: 'cdn' } | { mode: 'local' } (wf copié dans lib/ de la sortie) | { mode: 'url', base } ;
 *   theme : sketch (défaut) ou clean ; scenario : « id[@n] » joué avant la lecture des données ;
 *   preparer : async (api) => void, appelé avant la lecture des données (tests).
 * @returns {Promise<{ fichiers: Array<{ chemin, contenu }>, avertissements: string[], resume: object }>}
 */
export async function genererMaquettes({ dossier, catalogue, personas: voulus = [], wf = { mode: 'cdn' }, theme = 'sketch', scenario = null, preparer = null } = {}) {
  const demarrage = await demarrer(dossier, { catalogue });
  const { modele, essai, api } = demarrage;
  const avertissements = [];
  const avertir = (m) => { if (!avertissements.includes(m)) avertissements.push(m); };
  let joue = null;
  if (scenario) joue = await jouerDebut(demarrage, scenario);
  if (preparer) await preparer(api);

  const tous = Object.entries(essai.personas ?? {});
  const inconnus = voulus.filter((v) => !tous.some(([id]) => id === v));
  if (inconnus.length) throw new Error(`persona inconnu : ${inconnus.join(', ')} (connus : ${tous.map(([id]) => id).join(', ')})`);
  const choisis = tous.filter(([id]) => !voulus.length || voulus.includes(id));
  // Sans jeu d'essai : pas de pages d'écrans (elles montrent ce que voit un persona), mais l'accueil et les processus.
  if (!choisis.length) avertir('le jeu d\'essai ne déclare aucun persona (trial.json) : seuls l\'accueil et les processus sont produits');

  const format = creerFormat(modele.app.locale, modele.enums);
  // Horloge du jeu d'essai : date-heure locale (fuseau de l'application) ou instant avec décalage.
  const horlogeLue = !essai.clock ? '—' : /Z|[+-]\d\d:?\d\d$/.test(essai.clock)
    ? format.instant(essai.clock)
    : `${format.date(essai.clock)} ${String(essai.clock).slice(11, 16)}`.trim();

  // Pages des workflows (communes à tous les personas).
  const processus = modele.workflows.map((w) => {
    const notes = creerNotes();
    notes.ajouter('Source', `workflow.json de la fonctionnalité « ${modele.features[w.feature]?.label ?? w.feature} » (type workflow du module business-lifecycle)`);
    notes.ajouter('Lecture du diagramme', 'boîte mise en avant : état initial ; flèche épaisse : transition soumise à un circuit d\'approbation');
    return { id: w.id, label: w.label ?? w.id, menu: modele.entities[w.entity]?.label?.plural ?? w.label ?? w.id, fichier: `${w.id.replace(/[:/]/g, '-')}.html`, contenu: contenuProcessus(modele, w, format), notes };
  });

  // Pages de chaque persona.
  const personas = [];
  for (const [id, infos] of choisis) {
    const lire = (chemin) => {
      const r = api.traiter({ methode: 'GET', chemin, requete: {}, corps: null, identifiant: id });
      if (r.status >= 400) throw new Error(`${id} : ${chemin} → ${r.status} ${r.corps?.detail ?? ''}`);
      return r.corps;
    };
    const meta = lire('/api/meta/app');
    const session = lire('/api/meta/session');
    const taches = lire('/api/tasks');
    const source = creerSource(api, id, avertir, () => demarrage.moteur.aujourdhui());
    const p = { id, label: session.label ?? infos.label, description: infos.label, login: infos.login, roles: infos.roles ?? [], meta, session, taches, source, modele, format, registre: REGISTRE, avertir };
    const { pages, exemples, base } = pagesDuPersona(p);
    personas.push({ ...p, pages, exemples, base });
  }

  const lib = wf.mode === 'local' ? 'lib/' : wf.mode === 'url' ? wf.base.replace(/\/?$/, '/') : CDN_WF;
  const libDepuis = (profondeur) => (wf.mode === 'local' ? `${'../'.repeat(profondeur)}lib/` : lib);
  const app = modele.app;
  const icones = Object.fromEntries(Object.entries(modele.icons ?? {}).filter(([nom]) => !REGISTRE.icones.includes(nom)));
  const fichiers = [];
  const signaler = (chemin) => (m) => avertir(`${chemin} : ${m}`);
  const ecrire = (chemin, titre, noeuds, profondeur) => {
    const corps = serialiser(noeuds, { registre: REGISTRE, signaler: signaler(chemin) });
    fichiers.push({ chemin, contenu: documentHtml({ titre, app, theme, wfBase: libDepuis(profondeur), corps, integrite: { js: attributsIntegrite(lib, 'wf.js'), css: attributsIntegrite(lib, 'wf.css') }, icones }) });
  };

  // Gabarit commun de l'accueil et des processus : menu des personas et des processus.
  const itemsCommuns = (prefixe) => [
    `[home]Accueil@${prefixe}index.html`,
    '# Personas',
    ...personas.map((p) => `[user]${elementDeListe(p.label)}@${prefixe}${p.id}/${premierePage(p)}`),
    ...(processus.length ? ['# Processus', ...processus.map((w) => `[flow]${elementDeListe(w.menu)}@${prefixe}processus/${w.fichier}`)] : []),
  ];

  const enteteCommune = [{ badge: { variant: 'info', content: `Maquettes — jeu d'essai au ${horlogeLue}` } }];

  // Accueil.
  {
    const notes = creerNotes();
    notes.ajouter('Génération', `déterministe, depuis le modèle résolu et le jeu d'essai (trial.json)${joue ? ` après les ${joue.etapes} première(s) étape(s) sur ${joue.total} du scénario « ${joue.label} »` : ''}`);
    notes.ajouter('Éditeur de wf', 'editeur/<persona>/app.json : les pages d\'un persona au format de wf (wf edit, wf generate)');
    const contenu = [...contenuAccueil({ modele, essai, personas, processus, format, horloge: horlogeLue }), ...specs(notes)];
    ecrire('index.html', 'Accueil', gabarit({ app, items: itemsCommuns(''), actif: 'Accueil', fil: [{ label: 'Accueil' }], contenu, entete: enteteCommune }), 0);
  }

  // Processus.
  for (const w of processus) {
    const contenu = [...w.contenu, ...specs(w.notes)];
    ecrire(`processus/${w.fichier}`, w.label, gabarit({ app, items: itemsCommuns('../'), actif: w.menu, fil: [{ label: 'Accueil', href: '../index.html' }, { label: 'Processus' }, { label: w.label }], contenu, entete: enteteCommune }), 1);
  }

  // Pages des personas.
  for (const p of personas) {
    const items = menuDuPersona(p.pages, p.meta, processus);
    const ordre = [...p.pages.keys()].sort();
    for (const fichier of ordre) {
      const page = p.pages.get(fichier);
      const autres = personas.filter((x) => x.id !== p.id).map((x) => `[user]${elementDeListe(x.label)}@../${x.id}/${x.pages.has(fichier) ? fichier : premierePage(x)}`);
      const entete = [];
      if (autres.length) entete.push({ dropdown: { label: 'Voir en tant que', icon: 'users', ghost: true, align: 'right', items: autres } });
      const n = p.taches?.total ?? 0;
      entete.push({ button: { ghost: true, icon: 'bell', href: 'taches.html', content: `${n} tâche${n > 1 ? 's' : ''}` } });
      const noeuds = gabarit({ app, user: p.label, items, actif: page.actif, fil: page.fil, contenu: [...page.contenu, ...specs(page.notes)], entete });
      ecrire(`${p.id}/${fichier}`, page.titre, noeuds, 1);
    }
    const appWf = applicationWf({ app, persona: p, pagesPersona: new Map(ordre.map((f) => [f, p.pages.get(f)])), processus, theme, icones, lib: wf.mode === 'local' ? '../../lib/' : wf.mode === 'url' ? lib : 'cdn' });
    fichiers.push({ chemin: `editeur/${p.id}/app.json`, contenu: `${JSON.stringify(appWf, null, 2)}\n` });
  }

  fichiers.sort((a, b) => (a.chemin < b.chemin ? -1 : a.chemin > b.chemin ? 1 : 0));
  return {
    fichiers,
    avertissements,
    resume: {
      application: app.label ?? app.name,
      personas: personas.map((p) => ({ id: p.id, pages: p.pages.size })),
      processus: processus.length,
      pages: fichiers.filter((f) => f.chemin.endsWith('.html')).length,
      scenario: joue,
    },
  };
}

/** Première page du menu d'un persona (ou ses tâches). */
function premierePage(p) {
  for (const g of p.meta.menu) for (const i of g.items) if (p.meta.screens[i.screen]) return `${p.base(i.screen)}.html`;
  return 'taches.html';
}
