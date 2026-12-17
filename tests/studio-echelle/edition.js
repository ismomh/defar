// Banc de l'édition directe (chantier 13, docs/conception-edition-directe.md, section 4 et étape 1 de la section 17) :
// les mesures de la section 4, ajoutées au banc du studio à l'échelle et comparées aux cibles `chantier: 13` de
// tests/studio-echelle/cibles.js. Depuis l'étape 5, les saisies passent par la route des saisies directes
// (POST /api/saisies, l'opération typée qu'envoie la surface, gardée par l'empreinte de l'élément), et « Annuler la
// dernière saisie » par POST /api/saisies/annuler ; l'acceptation directe dans le projet (chemin d'avant, qui reste
// offert sans brouillon) est consignée à part. Le recalcul d'une proposition existe depuis l'étape 3.
// Les écritures de deux processus, l'écrivain tué et la première saisie à froid passent par des processus Node à
// part (tests/studio-echelle/processus.js), sur des copies du projet. Tout est consigné, rien n'est jugé ici.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirSession } from '../../src/assistant/outils.js';
import { brouillonOuvert, dossierBrouillon } from '../../src/assistant/brouillon.js';
import { clonerEspace, ecrireEspace, fichiersRetires, ouvrirEspace } from '../../src/espace.js';
import { appliquerOperations } from '../../src/edition.js';
import { FENETRE, PROPOSITIONS, appeler, attendreStable, copierProjet, entrerDansVue, mesurerRedessin, ouvrirStudio, preparerPage } from './banc.js';

const PROCESSUS = fileURLToPath(new URL('./processus.js', import.meta.url));
const mediane = (xs) => { const t = xs.filter((x) => typeof x === 'number').sort((a, b) => a - b); return t.length ? t[Math.floor((t.length - 1) / 2)] : null; };
const arrondi = (x) => Math.round(x * 10) / 10;

/**
 * Élément où l'analyste saisit, par projet : un attribut dont la saisie change le libellé (modifierAttribut), et la
 * proposition de deux fichiers (domaine et écran) que publie l'écrivain interrompu. Sur guichet-epreuve, l'attribut
 * est sur ZoneDemandee, dont la fiche (2,1 Ko) est celle de la section 4.
 */
export const SAISIES = {
  'guichet-epreuve': { module: 'acces', entite: 'ZoneDemandee', attribut: 'justification', cycle: { module: 'acces', fonctionnalite: 'niveau-acces', nom: 'workflow' }, deuxFichiers: PROPOSITIONS['guichet-epreuve'].deuxLignes },
  'gestion-salles': {
    module: 'reservations', entite: 'Salle', attribut: 'localisation', cycle: { module: 'reservations', fonctionnalite: 'reserver-salle', nom: 'workflow' },
    deuxFichiers: {
      demande: 'Ajouter une note à la salle et la placer sur sa fiche',
      perimetre: [{ module: 'reservations', entite: 'Salle' }, { module: 'reservations', fonctionnalite: 'gerer-salles' }],
      operations: [
        { op: 'ajouterAttribut', module: 'reservations', entite: 'Salle', attribut: 'noteBanc', definition: { type: 'text', label: 'Note du banc' }, pourquoi: 'banc' },
        { op: 'ajouterComposant', module: 'reservations', ecran: 'salle-detail', parent: '/content/0', composant: { field: { bind: 'noteBanc' } }, pourquoi: 'banc' },
      ],
    },
  },
};

/** La saisie d'aujourd'hui : une proposition d'une ligne, le libellé de l'attribut (`n` le distingue). */
export function propositionDeSaisie(saisie, n) {
  return {
    demande: `Libellé de « ${saisie.attribut} » (${n})`,
    perimetre: [{ module: saisie.module, entite: saisie.entite }],
    operations: [{ op: 'modifierAttribut', module: saisie.module, entite: saisie.entite, attribut: saisie.attribut, changements: { label: `Libellé saisi ${n}` }, pourquoi: 'saisie du banc' }],
  };
}

const adresseFiche = (s) => `/api/modele/element?sorte=entite&module=${encodeURIComponent(s.module)}&nom=${encodeURIComponent(s.entite)}`;

/** Une saisie par le chemin d'avant l'étape 5 : proposition puis acceptation (`brouillon` : « Accepter dans un brouillon »). */
async function saisirParProposition(studio, saisie, n, { brouillon = true } = {}) {
  const p = await appeler(studio, 'POST', '/api/propositions', propositionDeSaisie(saisie, n));
  if (p.status !== 201) throw new Error(`proposition refusée (${p.status}) : ${p.corps?.erreur ?? ''}`);
  const a = await appeler(studio, 'POST', `/api/propositions/${p.corps.id}/accepter`, { brouillon });
  if (a.status !== 200) throw new Error(`acceptation refusée (${a.status}) : ${a.corps?.erreur ?? ''}`);
  return { id: p.corps.id, proposition: p.ms, acceptation: a.ms, ms: p.ms + a.ms, cible: a.corps.cible };
}

/** Le corps d'une saisie directe (POST /api/saisies) : le libellé de l'attribut, sur la fiche de son entité. */
export function corpsDeSaisie(saisie, n, empreinteElement) {
  const { operations: [{ pourquoi: _p, ...operation }] } = propositionDeSaisie(saisie, n);
  return { element: { sorte: 'entite', module: saisie.module, nom: saisie.entite }, empreinteElement, operation };
}

/**
 * Une saisie directe (étape 5) : `empreinte` est l'empreinte de l'élément de la fiche ouverte (sinon la fiche est
 * relue d'abord, hors chronomètre). Rend { ms, octets, corps }.
 */
async function saisirDirectement(studio, saisie, n, empreinte = null) {
  const e = empreinte ?? (await appeler(studio, 'GET', adresseFiche(saisie))).corps.empreinteElement;
  const r = await appeler(studio, 'POST', '/api/saisies', corpsDeSaisie(saisie, n, e));
  if (r.status !== 200 || !r.corps?.ecrit) throw new Error(`saisie refusée (${r.status}) : ${r.corps?.erreur ?? ''}`);
  return r;
}

/**
 * Écriture d'un autre écrivain sur un fichier qu'aucune proposition du banc n'écrit : le libellé de l'application
 * (app.json), sous le verrou commun. Les propositions restent en attente ; la base n'est plus l'état courant.
 */
function ecrireAilleurs(dossier) {
  const avant = ouvrirEspace(dossier);
  const app = avant.fichiers.get('app.json');
  const { espace: apres } = appliquerOperations(avant, [{ op: app.label === undefined ? 'ajouter' : 'remplacer', fichier: 'app.json', chemin: '/label', valeur: `${app.label ?? app.name} (banc)` }]);
  ecrireEspace(clonerEspace(apres), { supprimer: fichiersRetires(avant, apres), ecrivain: 'banc' });
}

async function abandonner(studio) {
  const r = await appeler(studio, 'POST', '/api/brouillon/abandonner', { motif: 'banc' });
  if (r.status !== 200) throw new Error(`abandon du brouillon refusé (${r.status}) : ${r.corps?.erreur ?? ''}`);
}

/**
 * Mesures dans le studio, sans navigateur, sur `dossier` (une copie) :
 * - préparation de cinq propositions d'une ligne (repère du recalcul) et liste des propositions de la session, cinq
 *   en attente (propositions(), appel direct, sans HTTP, comme la mesure de la section 4) ; puis la cinquième acceptée
 *   et trois des autres recalculées (POST /api/propositions/:id/recalculer, étape 3) ;
 * - première saisie directe sans brouillon (elle en ouvre un ; trois tours, le brouillon abandonné entre deux), et,
 *   consignée, une proposition acceptée dans le projet (chemin d'avant) ;
 * - saisie directe, brouillon déjà ouvert (trois tours), la fiche à jour dans la réponse ;
 * - « Annuler la dernière saisie » (trois fois), « Refaire », puis trois saisies sur une fiche de cycle de vie
 *   (saisie.cycle.ms ; saisie.ms est la pire des deux fiches), et le retour à l'étape précédente (consigné).
 */
export async function mesurerSaisies(studio, saisie, { tours = 3 } = {}) {
  const v = {};
  // La page a ouvert le projet : résumé et index lus, la validation déjà faite.
  await appeler(studio, 'GET', '/api/projet');
  await appeler(studio, 'GET', '/api/modele/index');
  const preparations = [];
  const ids = [];
  for (let i = 0; i < 5; i += 1) {
    const p = await appeler(studio, 'POST', '/api/propositions', propositionDeSaisie(saisie, `liste ${i}`));
    if (p.status !== 201) throw new Error(`proposition refusée (${p.status}) : ${p.corps?.erreur ?? ''}`);
    preparations.push(p.ms);
    ids.push(p.corps.id);
  }
  const chronometrerListe = () => {
    const temps = [];
    for (let i = 0; i < 5; i += 1) {
      const t0 = performance.now();
      const toutes = studio.session.propositions();
      temps.push(performance.now() - t0);
      if (toutes.filter((p) => p.statut === 'en attente').length !== 5) throw new Error('cinq propositions en attente attendues');
    }
    return temps;
  };
  // Liste sur la base même des propositions (consignée), puis, jugée, après une écriture sur un fichier qu'aucune
  // n'écrit (le libellé de l'application) : la base diffère de l'état courant et la péremption par fichiers est
  // calculée, chemin que nomme la cible de la section 4 (relecture de l'étape 3).
  const listeMemeBase = chronometrerListe();
  ecrireAilleurs(studio.dossier ?? studio.session.dossier);
  const liste = chronometrerListe();
  // Recalcul (étape 3, section 12) : la dernière des cinq est acceptée dans le projet ; les trois premières, qui écrivent
  // le même domaine et changent le même libellé, sont périmées, et chacune est recalculée sur l'état actuel.
  // Sa revue est d'abord ouverte : rejouée sur l'état actuel (le libellé de l'application a changé), mêmes lignes.
  await appeler(studio, 'GET', `/api/propositions/${ids[4]}`);
  const acceptee = await appeler(studio, 'POST', `/api/propositions/${ids[4]}/accepter`, {});
  if (acceptee.status !== 200) throw new Error(`acceptation refusée (${acceptee.status}) : ${acceptee.corps?.erreur ?? ''}`);
  const recalculs = [];
  let lignesChangees = null;
  for (const id of ids.slice(0, 3)) {
    const r = await appeler(studio, 'POST', `/api/propositions/${id}/recalculer`, {});
    if (r.status !== 200) throw new Error(`recalcul refusé (${r.status}) : ${r.corps?.erreur ?? ''}`);
    if (r.corps.proposition.id !== id || r.corps.proposition.statut !== 'en attente') throw new Error('le recalcul aurait dû garder l\'identifiant et remettre la proposition en attente');
    recalculs.push(r.ms);
    lignesChangees = r.corps.recalcul.lignes;
  }
  for (const id of ids.slice(0, 4)) await appeler(studio, 'POST', `/api/propositions/${id}/refuser`, {});
  Object.assign(v, { 'propositions.liste.ms': arrondi(mediane(liste)), 'propositions.liste.memeBase.ms': arrondi(mediane(listeMemeBase)), 'recalcul.ms': mediane(recalculs), 'recalcul.lignesChangees': lignesChangees, 'recalcul.preparation.ms': mediane(preparations) });

  // Première saisie, sans brouillon : elle en ouvre un, nommé d'après l'élément (décision 1) ; abandonné entre deux tours.
  const premieres = [];
  for (let i = 0; i < tours; i += 1) {
    const r = await saisirDirectement(studio, saisie, `première ${i}`);
    if (!r.corps.brouillon?.nouveau) throw new Error('la première saisie aurait dû ouvrir un brouillon');
    premieres.push(r.ms);
    await abandonner(studio);
  }
  // L'acceptation directe dans le projet (chemin d'avant, offert sans brouillon) : consignée.
  const projet = [];
  for (let i = 0; i < tours; i += 1) projet.push(await saisirParProposition(studio, saisie, `projet ${i}`, { brouillon: false }));
  Object.assign(v, { 'saisie.premiere.ms': mediane(premieres), 'saisie.premiereProjet.ms': mediane(projet.map((s) => s.ms)) });

  // Saisies, brouillon ouvert (par une première saisie, hors chronomètre) : l'empreinte de l'élément passe de réponse
  // en réponse, comme sur la page qui saisit ; puis « Annuler la dernière saisie » autant de fois, et « Refaire ».
  const saisies = [];
  try {
    let empreinte = (await saisirDirectement(studio, saisie, 'ouverture')).corps.empreinteElement;
    v['brouillon.ouvertParSaisie'] = true;
    let reponse = null;
    for (let i = 0; i < tours; i += 1) {
      reponse = await saisirDirectement(studio, saisie, `brouillon ${i}`, empreinte);
      saisies.push(reponse.ms);
      empreinte = reponse.corps.empreinteElement;
    }
    const annulations = [];
    // Chaque geste porte le numéro de la saisie que montre le bouton (la pile de la réponse précédente).
    let pile = reponse.corps.pile;
    for (let i = 0; i < tours; i += 1) {
      const a = await appeler(studio, 'POST', '/api/saisies/annuler', { numero: pile.annuler?.numero ?? 0, brouillon: reponse.corps.brouillon.id });
      if (a.status !== 200) throw new Error(`annulation refusée (${a.status}) : ${a.corps?.erreur ?? ''}`);
      annulations.push(a.ms);
      pile = a.corps.pile;
    }
    const refaire = await appeler(studio, 'POST', '/api/saisies/refaire', { numero: pile.refaire?.numero ?? 0, brouillon: reponse.corps.brouillon.id });
    if (refaire.status !== 200) throw new Error(`reprise refusée (${refaire.status}) : ${refaire.corps?.erreur ?? ''}`);
    const b = await appeler(studio, 'GET', '/api/brouillon');
    // Saisie sur une fiche de cycle de vie (modifierCycle) : la fiche rendue dit ses expressions sur le modèle résolu,
    // le chemin le plus cher du budget de la décision 12. saisie.ms est la pire des deux fiches.
    const cycles = [];
    if (saisie.cycle) {
      const element = { sorte: 'cycle', ...saisie.cycle };
      let e = (await appeler(studio, 'GET', `/api/modele/element?${new URLSearchParams(element)}`)).corps.empreinteElement;
      for (let i = 0; i < tours; i += 1) {
        const r = await appeler(studio, 'POST', '/api/saisies', { element, empreinteElement: e, operation: { op: 'modifierCycle', module: element.module, fonctionnalite: element.fonctionnalite, changements: { label: `Cycle saisi ${i}` } } });
        if (r.status !== 200 || !r.corps?.ecrit) throw new Error(`saisie sur le cycle refusée (${r.status}) : ${r.corps?.erreur ?? ''}`);
        cycles.push(r.ms);
        e = r.corps.empreinteElement;
      }
    }
    Object.assign(v, {
      'saisie.entite.ms': mediane(saisies),
      'saisie.cycle.ms': cycles.length ? mediane(cycles) : null,
      'saisie.ms': Math.max(mediane(saisies), cycles.length ? mediane(cycles) : 0),
      'saisie.reponse.octets': reponse.octets,
      'saisie.etape.lignes': b.corps.etapes.at(-1)?.lignes ?? null,
      'annuler.ms': mediane(annulations),
      'refaire.ms': refaire.ms,
    });
    // Revenir à l'étape précédente (repère d'avant l'étape 5, plus gros grain) : consigné.
    const r = await appeler(studio, 'POST', '/api/brouillon/revenir', { etape: b.corps.etape - 1 });
    if (r.status !== 200) throw new Error(`retour à une étape refusé (${r.status}) : ${r.corps?.erreur ?? ''}`);
    v['annuler.retourEtape.ms'] = r.ms;
  } finally { await abandonner(studio); }
  return v;
}

/** Lance tests/studio-echelle/processus.js ; `pendant(enfant)` peut lui écrire. Rend { resultat, signal, sortie }. */
function processus(args, { pendant = null, delai = 180000 } = {}) {
  return new Promise((ok, ko) => {
    const enfant = spawn(process.execPath, [PROCESSUS, ...args], { stdio: ['pipe', 'pipe', 'pipe'] });
    let sortie = '';
    let erreurs = '';
    const minuterie = setTimeout(() => { enfant.kill('SIGKILL'); ko(new Error(`processus ${args[0]} arrêté après ${delai} ms`)); }, delai);
    enfant.stdout.on('data', (d) => { sortie += d; });
    enfant.stderr.on('data', (d) => { erreurs += d; });
    pendant?.(enfant, () => sortie);
    enfant.on('error', ko);
    enfant.on('exit', (code, signal) => {
      clearTimeout(minuterie);
      const json = sortie.split('\n').filter((l) => l.startsWith('{')).at(-1);
      let resultat = null;
      try { resultat = json ? JSON.parse(json) : null; } catch { /* sortie coupée */ }
      if (!resultat && signal !== 'SIGKILL') return ko(new Error(`processus ${args[0]} sans résultat (code ${code}) : ${erreurs.slice(-800)}`));
      ok({ resultat, signal, code, erreurs });
    });
  });
}

const attendreSortie = (lire, texte, delai = 120000) => new Promise((ok, ko) => {
  const fin = Date.now() + delai;
  const v = () => (lire().includes(texte) ? ok() : Date.now() > fin ? ko(new Error(`« ${texte} » attendu en vain`)) : setTimeout(v, 10));
  v();
});

/**
 * Première saisie à froid (section 20) : un processus neuf démarre le studio, puis « page » lit ce que lit la page à
 * son ouverture (la validation est faite à ce moment) avant de saisir ; « demarrage » saisit sans rien lire avant.
 * Depuis l'étape 5, une saisie directe (POST /api/saisies), qui ouvre le brouillon.
 */
export async function mesurerFroid(dossier, saisie, { catalogue }) {
  const v = {};
  for (const variante of ['page', 'demarrage']) {
    const { resultat } = await processus(['froid', dossier, catalogue, variante, JSON.stringify({ module: saisie.module, entite: saisie.entite, attribut: saisie.attribut })]);
    if (!resultat?.ok) throw new Error(`première saisie à froid (${variante}) : ${resultat?.erreur}`);
    if (variante === 'page') Object.assign(v, { 'saisie.froid.ms': resultat.total, 'saisie.froid.ouverture.ms': resultat.ouverture, 'saisie.froid.ouvertureProjet.ms': resultat.ouvertureProjet, 'saisie.froid.chargement.ms': resultat.chargement });
    else Object.assign(v, { 'saisie.froidDemarrage.ms': resultat.total });
    // Le brouillon ouvert par la saisie est abandonné : le dossier sert à la variante suivante.
    const s = ouvrirSession(dossier, { catalogue, enregistrer: true });
    if (s.brouillon()) await s.abandonnerBrouillon('banc');
  }
  return v;
}

/** Contenu des fichiers JSON d'un dossier, pour comparer deux états : { <chemin>: texte }. */
const contenus = (dossier) => Object.fromEntries([...ouvrirEspace(dossier).fichiers].map(([f, d]) => [f, JSON.stringify(d)]));
const memes = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

/**
 * Écriture concurrente (section 4) : deux propositions préparées sur le même état, qui écrivent le même fichier
 * (deux attributs nouveaux dans le domaine du module), acceptées en même temps par deux processus. Compte les
 * acceptations perdues : dites « acceptée » au registre, mais dont l'attribut manque sur le disque à la fin.
 */
export async function mesurerEcritureConcurrente(dossier, saisie, { catalogue }) {
  const session = ouvrirSession(dossier, { catalogue, enregistrer: true, source: 'studio' });
  await session.types();
  const attributs = ['noteConcurrenteA', 'noteConcurrenteB'];
  const ids = [];
  for (const a of attributs) {
    const p = await session.proposer({ demande: `Ajouter ${a}`, perimetre: [{ module: saisie.module, entite: saisie.entite }], operations: [{ op: 'ajouterAttribut', module: saisie.module, entite: saisie.entite, attribut: a, definition: { type: 'text', label: a }, pourquoi: 'banc' }] });
    ids.push(p.id);
  }
  const enfants = [];
  const prets = [];
  const issues = ids.map((id) => processus(['accepter', dossier, catalogue, id], {
    pendant: (enfant, lire) => { enfants.push(enfant); prets.push(attendreSortie(lire, 'pret\n')); },
  }));
  await Promise.all(prets);
  for (const e of enfants) e.stdin.write('go\n');
  const resultats = (await Promise.all(issues)).map((x) => x.resultat);
  const domaine = JSON.parse(readFileSync(join(dossier, 'modules', saisie.module, 'domain.json'), 'utf8'));
  const presents = attributs.map((a) => Boolean(domaine.entities?.[saisie.entite]?.attributes?.[a]));
  const statuts = ids.map((id) => session.proposition(id).statut);
  // Une perte : une acceptation déclarée et absente du projet. Aucune acceptation écrite compte aussi pour une perte :
  // la cible attend le second refusé ou rejoué, pas les deux (relecture de l'étape 3).
  const acceptees = statuts.filter((s) => s === 'acceptée').length;
  const pertes = statuts.filter((s, i) => s === 'acceptée' && !presents[i]).length + (acceptees === 0 ? 1 : 0);
  return {
    'ecriture.concurrente.pertes': pertes,
    'ecriture.concurrente.acceptees': acceptees,
    'ecriture.concurrente.detail': ids.map((id, i) => `${id} ${statuts[i]}, ${presents[i] ? 'écrite' : 'absente'}${resultats[i]?.ok === false ? ` (${resultats[i].erreur})` : ''}`),
  };
}

/**
 * Écrivain tué au milieu d'une écriture de plusieurs fichiers (section 4) : un brouillon qui change deux fichiers est
 * publié par un processus tué juste après la première écriture dans le projet ; l'écrivain suivant (une session
 * neuve) reprend la publication. L'état final doit être complet (projet égal au brouillon, brouillon publié) ou
 * inchangé (projet d'avant, brouillon encore ouvert) : sinon, un état incohérent.
 */
export async function mesurerEcrivainInterrompu(dossier, saisie, { catalogue }) {
  const session = ouvrirSession(dossier, { catalogue, enregistrer: true, source: 'studio' });
  await session.types();
  const p = await session.proposer(saisie.deuxFichiers);
  if (!p.valide) throw new Error(`la proposition de deux fichiers n'est pas valide : ${JSON.stringify(p.anomalies ?? p).slice(0, 300)}`);
  await session.accepter(p.id, null, { brouillon: true });
  const avant = contenus(dossier);
  const attendu = contenus(dossierBrouillon(dossier));
  const changes = Object.keys(attendu).filter((f) => attendu[f] !== avant[f]).length;
  const { signal } = await processus(['publier', dossier, catalogue, '1']);
  const suivante = ouvrirSession(dossier, { catalogue, enregistrer: true, source: 'studio' });
  await suivante.types();
  let reprise = 'publiée';
  try { await suivante.publierBrouillon(); } catch (e) { reprise = `refusée : ${e.message}`; }
  const final = contenus(dossier);
  const complet = memes(final, attendu) && !brouillonOuvert(dossier);
  const inchange = memes(final, avant) && Boolean(brouillonOuvert(dossier));
  return {
    'ecriture.interrompue.incoherences': complet || inchange ? 0 : 1,
    'ecriture.interrompue.detail': `${changes} fichiers à publier ; écrivain ${signal === 'SIGKILL' ? 'tué après la première écriture' : 'non tué'} ; reprise ${reprise} ; état final ${complet ? 'complet' : inchange ? 'inchangé' : 'incohérent'}`,
  };
}

/**
 * Toutes les mesures du chantier 13 sans navigateur. Les copies du projet (processus à part) sont faites depuis
 * `dossier` avant toute écriture, sous un dossier temporaire retiré à la fin.
 */
export async function mesurerEditionSansNavigateur({ projet, dossier, catalogue, demarrerStudio, journal = () => {} }) {
  const saisie = SAISIES[projet];
  if (!saisie) return {};
  const temporaire = mkdtempSync(join(tmpdir(), 'defar-banc-edition-'));
  try {
    const copie = (nom) => copierProjet(dossier, join(temporaire, nom));
    const copies = { froid: copie('froid'), concurrente: copie('concurrente'), interrompue: copie('interrompue') };
    const v = {};
    const studio = await demarrerStudio(dossier, { catalogue, moteur: 'simule' });
    try {
      journal('Saisies directes (POST /api/saisies), annuler et refaire…');
      Object.assign(v, await mesurerSaisies(studio, saisie));
    } finally { await studio.fermer(); }
    journal('Première saisie à froid (processus neuf)…');
    Object.assign(v, await mesurerFroid(copies.froid, saisie, { catalogue }));
    journal('Écriture concurrente (deux processus)…');
    Object.assign(v, await mesurerEcritureConcurrente(copies.concurrente, saisie, { catalogue }));
    journal('Écrivain tué au milieu d\'une publication…');
    Object.assign(v, await mesurerEcrivainInterrompu(copies.interrompue, saisie, { catalogue }));
    return v;
  } finally { rmSync(temporaire, { recursive: true, force: true }); }
}

/**
 * Propositions qui font un brouillon d'environ `total` changements, en trois propositions (trois formulaires de 45 à
 * 60 changements, section 4) : sur les entités de trois modules locaux, chaque proposition ajoute un attribut texte à
 * une entité sur deux et change le libellé d'un attribut existant sur l'autre, jusqu'à son compte.
 */
export function propositionsDeRelecture(dossier, { total = 150, propositions = 3 } = {}) {
  const espace = ouvrirEspace(dossier);
  const modules = [...espace.fichiers.keys()].filter((f) => /^modules\/[^/]+\/domain\.json$/.test(f))
    .map((f) => ({ module: f.split('/')[1], entites: Object.entries(espace.fichiers.get(f).entities ?? {}) }))
    .filter((m) => m.entites.length).sort((a, b) => b.entites.length - a.entites.length).slice(0, propositions);
  const parProposition = Math.ceil(total / propositions);
  return modules.map(({ module, entites }, k) => {
    const operations = [];
    const perimetre = new Map();
    for (let i = 0; operations.length < parProposition; i += 1) {
      const [entite, e] = entites[i % entites.length];
      perimetre.set(entite, { module, entite });
      const existants = Object.keys(e.attributes ?? {});
      const tour = Math.floor(i / entites.length);
      if (i % 2 === 0 || tour >= existants.length) operations.push({ op: 'ajouterAttribut', module, entite, attribut: `noteRelecture${k}x${i}`, definition: { type: 'text', label: `Note de relecture ${i}` }, pourquoi: 'banc' });
      else operations.push({ op: 'modifierAttribut', module, entite, attribut: existants[tour], changements: { label: `Libellé relu ${i}` }, pourquoi: 'banc' });
    }
    return { demande: `Formulaire ${k + 1} : retouches du module ${module}`, perimetre: [...perimetre.values()], operations };
  });
}

/**
 * Mesures du chantier 13 dans Chromium, sur `dossier` (une copie) :
 * - autre page sur une fiche touchée (section 20 : consignée ; la fiche non touchée est la cible du 14) ;
 * - page qui saisit, brouillon ouvert : le libellé d'un attribut saisi dans la surface de sa fiche, de la sortie du
 *   champ à la fiche redessinée (et jusqu'à l'état stable, consigné), octets relus par la page (trois tours) ;
 * - relecture d'un brouillon d'environ 150 changements, avant dépli : nœuds et hauteur.
 */
export async function mesurerEditionDansNavigateur({ projet, dossier, catalogue, wf, demarrerStudio, chromium, journal = () => {} }) {
  const saisie = SAISIES[projet];
  if (!saisie) return {};
  const v = {};
  const studio = await demarrerStudio(dossier, { catalogue, wf, moteur: 'simule' });
  const nav = await chromium.launch();
  try {
    const page = await nav.newPage({ viewport: FENETRE });
    await preparerPage(page);
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') erreurs.push(m.text()); });
    await ouvrirStudio(page, studio);
    journal('Autre page sur une fiche touchée…');
    const touchee = await mesurerRedessin(page, dossier, {
      adresse: `#/modele/objets/${saisie.module}/${saisie.entite}`, fichier: `modules/${saisie.module}/domain.json`, defilement: 0,
      modifier: (d) => {
        const e = d.entities[saisie.entite];
        const nouveau = `${typeof e.label === 'object' ? e.label.singular : e.label ?? saisie.entite} (banc)`;
        e.label = typeof e.label === 'object' && e.label ? { ...e.label, singular: nouveau } : nouveau;
        return nouveau;
      },
    });
    Object.assign(v, { 'redessin.ficheTouchee.ms': touchee.ms, 'redessin.ficheTouchee.octets': touchee.octets });

    journal('Page qui saisit (surface de la fiche, libellé d\'un attribut)…');
    const ouvert = await appeler(studio, 'POST', '/api/brouillon/ouvrir', { nom: 'Banc de la page qui saisit' });
    if (ouvert.status !== 200) throw new Error(`ouverture du brouillon refusée (${ouvert.status})`);
    await attendreStable(page);
    const adresseFiche = `#/modele/objets/${saisie.module}/${saisie.entite}?membre=${saisie.attribut}`;
    const cleChamp = `membre:${saisie.module}:${saisie.entite}:${saisie.attribut}:label`;
    const tours = [];
    for (let i = 0; i < 3; i += 1) {
      await entrerDansVue(page, adresseFiche, { calme: 800 });
      const relus = {};
      const surReponse = async (r) => {
        const route = new URL(r.url()).pathname;
        if (!route.startsWith('/api/') || route === '/api/flux') return;
        try { relus[route] = (relus[route] ?? 0) + (await r.body()).length; } catch { /* réponse sans corps */ }
      };
      page.on('response', surReponse);
      // L'analyste tape le libellé puis quitte le champ : la saisie part à la sortie (événement change), le champ
      // perd le focus ; la mesure s'arrête quand la fiche est redessinée avec la nouvelle valeur (hôte du champ
      // remplacé), puis attend 800 ms de calme (relectures poussées par le flux comprises dans les octets).
      const m = await page.evaluate(async ({ cle, texte }) => {
        const hote = document.querySelector(`[data-cle-champ="${cle}"]`);
        const champ = hote?.querySelector('input');
        if (!champ) throw new Error(`champ « ${cle} » absent de la fiche`);
        champ.focus();
        champ.value = texte;
        let redessinee = null;
        const vu = () => {
          if (redessinee !== null) return;
          const h = document.querySelector(`[data-cle-champ="${cle}"]`);
          if (h && h !== hote && h.getAttribute('value') === texte && document.querySelector('[data-statut-saisie].est-succes, [data-statut-saisie].est-avertissement')) redessinee = performance.now();
        };
        const obs = new MutationObserver(vu);
        obs.observe(document.body, { subtree: true, childList: true, attributes: true });
        const debut = performance.now();
        const { derniere } = await window.__defarBanc.attendre(debut, 800, () => { champ.dispatchEvent(new Event('change', { bubbles: true })); champ.blur(); });
        obs.disconnect();
        vu();
        const statut = document.querySelector('[data-statut-saisie]')?.textContent ?? '';
        return { redessinee: redessinee === null ? null : Math.round(redessinee - debut), stable: Math.round(derniere - debut), statut };
      }, { cle: cleChamp, texte: `Justification (page ${i})` });
      page.off('response', surReponse);
      if (m.redessinee === null) throw new Error(`la fiche n'a pas été redessinée après la saisie (tour ${i} ; statut « ${m.statut} » ; ${erreurs.join(' ; ')})`);
      tours.push({ ...m, octets: Object.values(relus).reduce((a, b) => a + b, 0), routes: { ...relus } });
    }
    Object.assign(v, {
      'saisie.page.ms': mediane(tours.map((t) => t.redessinee)), 'saisie.page.stableMs': mediane(tours.map((t) => t.stable)),
      'saisie.page.octets': mediane(tours.map((t) => t.octets)),
      'saisie.page.routes': Object.entries(tours.at(-1).routes).map(([r, n]) => `${r} ${n}`),
    });
    await abandonner(studio);

    journal('Relecture d\'un brouillon de 150 changements…');
    for (const proposition of propositionsDeRelecture(dossier)) {
      const p = await appeler(studio, 'POST', '/api/propositions', proposition);
      if (p.status !== 201) throw new Error(`proposition de relecture refusée (${p.status}) : ${p.corps?.erreur ?? ''}`);
      const a = await appeler(studio, 'POST', `/api/propositions/${p.corps.id}/accepter`, { brouillon: true });
      if (a.status !== 200) throw new Error(`acceptation dans le brouillon refusée (${a.status}) : ${a.corps?.erreur ?? ''}`);
    }
    try {
      const relecture = await appeler(studio, 'GET', '/api/brouillon/relecture');
      await entrerDansVue(page, '#/brouillon/revue', { calme: 400 });
      await page.waitForFunction(() => !document.querySelector('[data-apercu-chargement]'), null, { timeout: 60000 });
      const r = await entrerDansVue(page, '#/brouillon/revue', { calme: 800 });
      Object.assign(v, { 'relecture.brouillon150.changements': relecture.corps.changements.length, 'relecture.brouillon150.noeuds': r.noeuds, 'relecture.brouillon150.hauteur': r.hauteur });
    } finally { await abandonner(studio); }
    v['edition.page.erreurs'] = erreurs.length;
    if (erreurs.length) v['edition.page.erreursDetail'] = erreurs.slice(0, 5);
  } finally {
    await nav.close();
    await studio.fermer();
  }
  return v;
}
