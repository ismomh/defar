// Bon de livraison dans le studio (maquette UX-A, docs/design/maquettes/UX-A-B-C-L5 ; docs/studio.md) : fabriquer sur
// l'exécution de référence, lire le bon en mots de l'analyste, marquer chaque réserve lue, puis signer.
//
// Rangement, hors du projet versionné :
//   .defar/bon/bon.json            le dernier bon : le bon « defar-bon/1 » tel quel, ce sur quoi il a été fait, les
//                                  réserves lues et les signatures
//   .defar/bon/projet-<id>/        copie du projet au lancement : ce que le bon décrit
//   .defar/bons/<id>.json          bons signés, gardés quand un autre les remplace
//
// Un bon décrit un état du modèle, celui du lancement. Il est périmé dès que le modèle, le code des parties à
// implémenter ou le catalogue n'est plus le même : il se lit encore, il ne se signe plus.
import { fork } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { acteurCourant, champActeur } from '../acteur.js';
import { copierSansCaches, transaction } from '../ecriture.js';
import { DOSSIER_VERSIONS, ouvrirEspace } from '../espace.js';
import { comparer } from '../comparaison.js';
import { empreinteDossier, empreinteImplementations } from '../empreintes.js';
import { empreinteEspace } from '../assistant/propositions.js';
import { estFichierScenarios, idsTenusAEcart } from '../assistant/scenarios.js';
import { lecteurAvecCatalogue, libellesDesStructures, texteCourtCondition, texteCourtPortee } from '../phrases-cloisonnement.js';
import { lireCatalogueDisponible } from '../projet.js';
import { decrirePartie, reservesParGroupe } from './reserves.js';

export const FORMAT_BON_STUDIO = 'defar-bon-studio/1';
const TRAVAILLEUR = fileURLToPath(new URL('./bon-travailleur.js', import.meta.url));

/** Refus d'un geste sur le bon : `code` (bon-change, fabrication-en-cours, signature-refusee, reserve-inconnue, aucun-bon). */
export class RefusBon extends Error {
  constructor(code, message) { super(message); this.name = 'RefusBon'; this.code = code; }
}

// ---- Textes ---------------------------------------------------------------------------------------------

/** Les six vérifications de la chaîne, en mots de l'analyste : nom court (frise), titre, ce que la réussite prouve. */
export const VERIFICATIONS = [
  { court: 'Modèle', titre: 'Modèle valide', preuve: 'Le modèle est complet et cohérent.' },
  { court: 'Scénarios', titre: 'Scénarios sur l\'aperçu', preuve: 'L\'application fait ce que les scénarios attendent.' },
  { court: 'Assemblage', titre: 'Assemblage et démarrage', preuve: 'L\'application se construit et démarre.' },
  { court: 'Application', titre: 'Scénarios sur l\'application', preuve: 'L\'application fabriquée se comporte comme l\'aperçu.' },
  { court: 'Contrôles', titre: 'Contrôles tirés du modèle', preuve: 'Les droits, les structures et les règles sont respectés, personne par personne.' },
  { court: 'Règles', titre: 'Règles à développer', preuve: 'Le code écrit pour cette application fait ce qui est demandé.' },
];

/** Familles de contrôles tirés du modèle (src/fabrication/controles.js), en mots de l'analyste. */
export const FAMILLES = {
  anonyme: 'Accès sans connexion', droits: 'Droits', cloisonnement: 'Cloisonnement des données', portee: 'Portée des rôles', transitions: 'Transitions',
  exclusions: 'Personnes écartées des approbateurs', historique: 'Historique des actes', documents: 'Documents', numerotation: 'Références séquentielles', reprise: 'Reprises de données',
  validation: 'Règles de validation', agregats: 'Totaux affichés', calendriers: 'Calendriers', assistants: 'Création guidée', minuteurs: 'Traitements planifiés', appels: 'Services extérieurs',
  'parametres-applicatifs': 'Paramètres', reference: 'Comparaison avec l\'aperçu', exports: 'Exports de listes', courriels: 'Courriels',
  voies: 'Autres voies d\'accès', fichiers: 'Fichiers joints', personnel: 'Tâches et notifications de chacun', remplacements: 'Remplaçants', journal: 'Journal des modifications', delais: 'Délais par étape',
};

/** Limites générales d'un bon, redites simplement ; les autres gardent leur texte. */
const LIMITES = [
  [/^Performances et tenue en charge/, 'La rapidité et la tenue en charge.'],
  [/^Sécurité de l'infrastructure/, 'La sécurité du serveur et le réglage réel de la connexion.'],
  [/^Rendu des écrans dans le navigateur/, 'L\'affichage des écrans dans le navigateur, vérifié une fois pour toutes les applications.'],
  [/^Envoi réel des notifications/, 'L\'envoi réel des courriels.'],
  [/^Remise des courriels/, 'L\'arrivée des courriels dans la boîte de chacun, qui dépend de la messagerie de l\'organisation.'],
  [/^Migration des données d'une version antérieure/, 'Le passage des données d\'une version à la suivante.'],
  [/^Mise à jour : le volume et la qualité/, 'Le volume et la qualité des données réelles, lors de la mise à jour.'],
  [/^Contraintes que ni un scénario/, 'Les formats de texte et les bornes de dates qu\'aucun scénario ne joue.'],
];

export const SIGNATAIRES = {
  analyste: { titre: 'Analyste', phrase: 'Le modèle et ses scénarios disent ce qui est attendu.' },
  responsable: { titre: 'Responsable applicatif', phrase: 'L\'application peut être mise en production.' },
};

const pluriel = (n, un, plusieurs = `${un}s`) => `${n.toLocaleString('fr-FR')} ${n > 1 ? plusieurs : un}`;
const nombres = (resume) => { const m = /^(\d+) .+? sur (\d+)/.exec(resume ?? ''); return m ? [Number(m[1]), Number(m[2])] : null; };

/** Résultat d'une vérification : { etat: 'reussi' | 'reserve' | 'echoue' | 'non-fait' | 'en-cours' | 'attente', bilan }. */
function resultatDe(ligne, numero) {
  if (!ligne) return { etat: 'attente', bilan: 'En attente' };
  if (ligne.statut === 'en cours') return { etat: 'en-cours', bilan: 'En cours' };
  if (ligne.statut === 'non exécuté') return { etat: 'non-fait', bilan: 'Non fait' };
  const etat = ligne.statut === 'réussi' ? 'reussi' : 'echoue';
  const n = nombres(ligne.resume);
  if (numero === 0) {
    if (etat === 'echoue') return { etat, bilan: ligne.echecs ? pluriel(ligne.echecs.length, 'erreur') : 'En échec' };
    const a = Number(/(\d+) avertissement/.exec(ligne.resume ?? '')?.[1] ?? 0);
    return { etat, bilan: a ? `Aucune erreur, ${pluriel(a, 'avertissement')}` : 'Aucune erreur' };
  }
  if (numero === 5) {
    if (!n || etat === 'echoue') return { etat, bilan: 'En échec' };
    if (!n[1]) return { etat, bilan: 'Aucune' };
    return { etat: n[0] < n[1] ? 'reserve' : etat, bilan: `${pluriel(n[0], 'vérifiée')} sur ${n[1]}` };
  }
  if (!n) return { etat, bilan: etat === 'reussi' ? 'Réussi' : 'En échec' };
  if (n[0] === n[1] && numero === 4) return { etat, bilan: pluriel(n[1], 'réussi') };
  return { etat, bilan: `${pluriel(n[0], 'réussi')} sur ${n[1].toLocaleString('fr-FR')}` };
}

/** Frise des vérifications d'un bon, ou d'une fabrication en cours (lignes déjà connues). */
export const verifications = (lignes = []) => VERIFICATIONS.map((v, i) => ({ ...v, ...resultatDe(lignes.find((l) => l.rang === i), i) }));

/** Échecs de la première vérification manquée : { titre, scenario, detail }. */
function echecsDe(bon, espace, ecartes) {
  const r = bon.rangs.find((x) => x.statut === 'échoué');
  if (!r) return null;
  const libelles = new Map();
  for (const [f, doc] of espace?.fichiers ?? []) if (estFichierScenarios(f)) for (const s of doc?.scenarios ?? []) libelles.set(`${f.split('/')[1]}:${s.id}`, s.label ?? s.id);
  const lignes = (r.echecs?.length ? r.echecs : [r.resume]).map((t) => {
    const m = [1, 3].includes(r.rang) ? /^(\S+) — ([\s\S]*)$/.exec(t) : null;
    const id = m && libelles.has(m[1]) ? m[1] : null;
    // Une anomalie du modèle : « fichier /chemin : message (code) » ; le message d'abord, où elle est ensuite.
    const anomalie = r.rang === 0 ? /^(\S+\.json(?: \/\S*)?) : ([\s\S]*?)(?: \([a-zA-Z-]+\))?$/.exec(t) : null;
    if (anomalie) return { titre: anomalie[2].charAt(0).toUpperCase() + anomalie[2].slice(1), scenario: null, tenuAEcart: false, detail: anomalie[1] };
    return { titre: id ? libelles.get(id) : t, scenario: id, tenuAEcart: id ? ecartes.has(id) : false, detail: id ? m[2].charAt(0).toUpperCase() + m[2].slice(1) : '' };
  });
  return { rang: r.rang, verification: VERIFICATIONS[r.rang].titre, lignes };
}

const VERDICTS_PARTIE = {
  'vérifiée': ['Vérifiée', 'reussi'], 'fournie par la plateforme': ['Vérifiée', 'reussi'], 'sans scénario tenu à l\'écart': ['Vérifiée par ses seuls auteurs', 'reserve'],
  'sans scénario': ['Non vérifiée ici', 'reserve'], 'échouée': ['En échec', 'echoue'], absente: ['Code absent', 'echoue'],
};

/** Qui voit quelles structures : une ligne par rôle à portée, puis les rôles réservés à une structure. */
function structuresDuBon(bon, espace, lire) {
  const c = bon.cloisonnement;
  if (!c?.roles?.length) return null;
  const structures = libellesDesStructures(espace);
  const lignes = c.roles.map((r) => {
    const niveau = /^\{ level: (.+) \}$/.exec(r.portee ?? '');
    const portee = r.portee ? texteCourtPortee(niveau ? { level: niveau[1] } : r.portee, lire) : null;
    const reserve = r.reserveA ? texteCourtCondition({ structure: r.reserveA.structure, includeDescendants: r.reserveA.descendants }, structures) : null;
    return { role: r.label ?? r.role, texte: [portee, reserve && reserve.charAt(0).toUpperCase() + reserve.slice(1)].filter(Boolean).join(', ') };
  });
  const f = bon.rangs.find((r) => r.rang === 4)?.details?.familles ?? {};
  const n = ['cloisonnement', 'portee'].map((k) => f[k]).filter(Boolean);
  return { lignes, controles: n.reduce((s, x) => s + x.total, 0), reussis: n.reduce((s, x) => s + x.reussis, 0) };
}

/** Les règles d'un module du catalogue ne sont pas « à développer » ici : la vérification compte à part celles du projet. */
function avecLeCatalogue(lignes, bon, duCatalogue) {
  const venues = (bon.ilots ?? []).filter((i) => duCatalogue(i.element));
  if (!venues.length || lignes[5].etat === 'echoue') return lignes;
  const siennes = bon.ilots.filter((i) => !duCatalogue(i.element));
  const sures = siennes.filter((i) => ['vérifiée', 'fournie par la plateforme'].includes(i.verdict)).length;
  const bilan = `${siennes.length ? `${pluriel(sures, 'vérifiée')} sur ${siennes.length}` : 'Aucune dans ce projet'}, ${venues.length} du catalogue`;
  return lignes.map((v, i) => (i === 5 ? { ...v, bilan, etat: sures < siennes.length ? 'reserve' : 'reussi' } : v));
}

/**
 * Un bon dit à l'analyste. `fiche` : le fichier bon.json ; `espace` : le projet tel qu'il était au lancement ; `perime` :
 * null, ou { textes, total } ; `motif` d'un refus de signer par rôle : voir motifDeRefus.
 */
export function decrireBon(fiche, { espace, perime = null, enCours = false, publie = true } = {}) {
  const { bon } = fiche;
  const lire = lecteurAvecCatalogue(espace);
  const disponibles = lireCatalogueDisponible(espace?.catalogue);
  const contexte = { lire, controles: new Map((bon.exigences ?? []).filter((e) => e.controles).map((e) => [e.id, e.controles])), catalogue: Object.fromEntries(Object.entries(disponibles).map(([k, v]) => [k, v.label ?? k])) };
  const ecartes = espace ? idsTenusAEcart(espace) : new Set();
  const lues = new Set(fiche.lues ?? []);
  const groupes = reservesParGroupe(bon.reserves, contexte).map((g) => ({ ...g, reserves: g.reserves.map((r) => ({ ...r, lue: lues.has(r.id) })) }));
  const toutes = groupes.flatMap((g) => g.reserves);
  const nLues = toutes.filter((r) => r.lue).length;
  const familles = Object.entries(bon.rangs.find((r) => r.rang === 4)?.details?.familles ?? {}).map(([cle, f]) => ({ label: FAMILLES[cle] ?? cle, ...f })).sort((a, b) => b.total - a.total);
  const cloisonnement = bon.horsChamp.filter((h) => /^Cloisonnement : /.test(h)).map((h) => h.replace(/^Cloisonnement : ./, (x) => x.at(-1).toUpperCase()));
  const signes = fiche.signatures ?? {};
  const locaux = lire('app.json')?.modules?.local;
  const duCatalogue = (element) => Array.isArray(locaux) && !locaux.includes(element.split(':')[0]);
  const etat = { fiche, lues: nLues, total: toutes.length, perime: Boolean(perime), enCours, publie };
  return {
    id: fiche.id, date: bon.date, version: bon.application?.version ?? null, application: bon.application?.label ?? null, empreinte: bon.modele?.empreinte ?? null,
    brouillon: fiche.brouillon, publie, reference: bon.cible.nom === 'reference', cible: bon.cible.nom, verdict: bon.verdict, conforme: /^conforme/.test(bon.verdict),
    perime, verifications: avecLeCatalogue(verifications(bon.rangs), bon, duCatalogue), echecs: echecsDe(bon, espace, ecartes), groupes, lues: nLues, total: toutes.length, familles,
    // Une application fabriquée est de plus comparée à l'aperçu : ce qui fait deux comptes différents du même modèle.
    comparaisons: bon.cible.nom === 'reference' ? 0 : familles.find((f) => f.label === FAMILLES.reference)?.total ?? 0,
    structures: structuresDuBon(bon, espace, lire),
    parties: (bon.ilots ?? []).map((i) => {
      const p = decrirePartie(i.element, contexte);
      const [texte, resultat] = VERDICTS_PARTIE[i.verdict] ?? [i.verdict, 'reserve'];
      const n = (i.scenarios?.length ?? 0) + (i.scenariosEcartes?.length ?? 0);
      const catalogue = duCatalogue(i.element);
      return { label: p.label, catalogue, detail: i.verdict === 'fournie par la plateforme' ? 'Fournie par la plateforme' : catalogue && !n ? `Vient du module « ${p.module} » du catalogue, vérifié quand il est publié` : `Module « ${p.module} », ${n ? pluriel(n, 'scénario') : 'aucun scénario ici'}`, texte, etat: resultat };
    }),
    limites: LIMITES.filter(([m]) => bon.horsChamp.some((h) => m.test(h))).map(([, t]) => t),
    // Limites propres à ce que le projet utilise (paramètres, services, documents…), dans le texte de la fabrication.
    autresLimites: bon.horsChamp.filter((h) => !/^Cloisonnement : /.test(h) && !LIMITES.some(([m]) => m.test(h))),
    limitesCloisonnement: cloisonnement,
    signatures: Object.entries(SIGNATAIRES).map(([role, s]) => ({ role, ...s, signe: signes[role] ? { nom: signes[role].nom, date: signes[role].date } : null, motif: signes[role] ? null : motifDeRefus(role, etat) })),
  };
}

/** Pourquoi ce rôle ne peut pas signer ce bon maintenant, ou null s'il le peut. */
function motifDeRefus(role, { fiche, lues, total, perime, enCours, publie }) {
  const { bon } = fiche;
  if (enCours) return 'Attendez la fin de la fabrication.';
  if (!/^conforme/.test(bon.verdict)) return 'Un bon non conforme ne se signe pas.';
  if (perime) return 'Un bon périmé ne se signe pas.';
  if (lues < total) return `Il reste ${pluriel(total - lues, 'réserve à marquer lue', 'réserves à marquer lues')}.`;
  if (!publie) return 'Ce bon porte sur un brouillon : publiez le brouillon avant de signer.';
  if (role === 'responsable' && bon.cible.nom === 'reference') return 'Ce bon porte sur l\'aperçu : la mise en production demande un bon fabriqué pour la cible de production.';
  return null;
}

// ---- Rangement et fabrication ------------------------------------------------------------------------------

/** Empreinte du contenu de fichiers d'un dossier (les dates ne comptent pas : un projet recopié garde son bon). */
function empreinteContenu(dossier, garder) {
  if (!dossier || !existsSync(dossier)) return null;
  const h = createHash('sha256');
  const parcourir = (rel) => {
    for (const nom of readdirSync(join(dossier, rel)).sort()) {
      if (nom.startsWith('.') || nom === 'node_modules') continue;
      const chemin = rel ? `${rel}/${nom}` : nom;
      const st = statSync(join(dossier, chemin));
      if (!garder(chemin, st.isDirectory())) continue;
      if (st.isDirectory()) parcourir(chemin);
      else h.update(chemin).update('\0').update(createHash('sha256').update(readFileSync(join(dossier, chemin))).digest('hex')).update('\0');
    }
  };
  parcourir('');
  return h.digest('hex');
}
const implementationsSeules = (chemin, estDossier) => { const p = chemin.split('/'); return p.length === 1 ? estDossier : p[1] === 'implementations'; };

/**
 * Le bon d'un projet, pour le studio. `racine` : dossier du projet ; `section(f)` : section d'écriture de la session ;
 * `etat()` : l'état montré par le studio, { espace, empreinte, cible: 'projet' | 'brouillon', brouillon } ; `publier()` :
 * prévient les pages abonnées.
 */
export function creerBons({ racine, catalogue = null, section, etat, publier = () => {} }) {
  const dossier = join(racine, '.defar', 'bon');
  const fichier = join(dossier, 'bon.json');
  let enCours = null; // { id, lance, brouillon, lignes, processus, fin }
  let erreur = null; // { message, date } de la dernière fabrication interrompue
  let lu = null; // { cle, fiche, espace }
  let peremption = null; // { cle, perime }
  let decrit = null; // { cle, bon } : la description du bon, lue par chaque GET /api/projet
  const contenus = new Map(); // dossier → { cle (dates et tailles), empreinte (contenu) }
  let ferme = false;

  const contenu = (quoi, chemin, dates, garder = () => true) => {
    const garde = contenus.get(quoi);
    if (garde && garde.cle === `${chemin}|${dates}`) return garde.empreinte;
    const empreinte = empreinteContenu(chemin, garder);
    contenus.set(quoi, { cle: `${chemin}|${dates}`, empreinte });
    return empreinte;
  };
  /** Ce dont dépend un bon : le modèle, le code des parties à implémenter et le catalogue. */
  const appuis = (dossierProjet) => ({
    implementations: contenu('implementations', join(dossierProjet, 'modules'), empreinteImplementations(dossierProjet), implementationsSeules),
    catalogue: catalogue ? contenu('catalogue', resolve(catalogue), empreinteDossier(catalogue)) : null,
  });

  /** Dernier bon rangé, avec le projet qu'il décrit ; null sans bon (ou s'il ne se lit plus). */
  function lireBon() {
    let st;
    try { st = statSync(fichier); } catch { lu = null; return null; }
    const cle = `${st.mtimeMs}|${st.size}|${st.ino}`;
    if (lu?.cle === cle) return lu;
    let fiche;
    try { fiche = JSON.parse(readFileSync(fichier, 'utf8')); } catch { return null; }
    if (fiche?.format !== FORMAT_BON_STUDIO) return null;
    const copie = join(dossier, `projet-${fiche.id}`);
    // Une lecture ou une signature ne change pas la copie : son espace, déjà ouvert, est repris.
    const espace = lu?.fiche.id === fiche.id ? lu.espace : existsSync(join(copie, 'app.json')) ? ouvrirEspace(copie, { catalogue, tolerant: true }) : null;
    lu = { cle, fiche, espace };
    return lu;
  }

  /** null, ou { textes: ce qui a changé depuis (cinq au plus), total }. */
  function perimeDe({ fiche, espace }) {
    const e = etat();
    const a = appuis(e.espace.dossier);
    const cle = JSON.stringify([fiche.id, e.empreinte, a]);
    if (peremption?.cle === cle) return peremption.perime;
    let perime = null;
    const textes = [];
    if (e.empreinte !== fiche.empreinte) {
      let changements = [];
      try { if (espace) changements = comparer(espace, e.espace).map((c) => c.resume); } catch { /* un état illisible : dit sans détail */ }
      textes.push(...(changements.length ? changements : ['Le modèle a changé.']));
    }
    if (a.implementations !== fiche.implementations) textes.push('Le code d\'une règle à développer a changé.');
    if (a.catalogue !== fiche.catalogue) textes.push('Un module du catalogue a changé.');
    if (textes.length) perime = { textes: textes.slice(0, 5), total: textes.length };
    peremption = { cle, perime };
    return perime;
  }

  const suivi = () => (enCours ? { id: enCours.id, lance: enCours.lance, brouillon: enCours.brouillon, verifications: verifications(enCours.lignes) } : null);

  /** GET /api/bon : { enCours, erreur, bon }. */
  function lire() {
    const b = lireBon();
    if (!b) return { enCours: suivi(), erreur, bon: null };
    const options = { perime: perimeDe(b), enCours: Boolean(enCours), publie: etat().cible === 'projet' };
    const cle = JSON.stringify([b.cle, options]);
    if (decrit?.cle !== cle) decrit = { cle, bon: decrireBon(b.fiche, { espace: b.espace, ...options }) };
    return { enCours: suivi(), erreur, bon: decrit.bon };
  }

  /** Ce que montrent le menu et la vue d'ensemble (GET /api/projet), ou null sans bon ni fabrication. */
  function resumer() {
    const b = lireBon();
    if (!b && !enCours && !erreur) return null;
    const v = (x) => x.map(({ court, etat: e }) => [court, e]);
    if (!b) return { enCours: enCours ? { verifications: v(verifications(enCours.lignes)) } : null, ...(erreur ? { erreur: true } : {}) };
    const d = lire().bon;
    return {
      enCours: enCours ? { verifications: v(verifications(enCours.lignes)) } : null,
      ...(erreur ? { erreur: true } : {}),
      id: d.id, date: d.date, version: d.version, verdict: d.verdict, conforme: d.conforme, perime: Boolean(d.perime), lues: d.lues, total: d.total,
      signe: d.signatures.filter((s) => s.signe).length, verifications: v(d.verifications),
      // Les cinq premières réserves, à lire d'abord : la vue d'ensemble les nomme.
      reserves: d.groupes.flatMap((g) => g.reserves).sort((x, y) => Number(x.lue) - Number(y.lue)).slice(0, 5).map((r) => ({ titre: r.titre, lue: r.lue })),
    };
  }

  /** Lance une fabrication sur l'état montré par le studio. Rend quand elle est lancée ; `attendre()` rend à sa fin. */
  async function fabriquer() {
    if (ferme) throw new RefusBon('fabrication-en-cours', 'le studio s\'arrête');
    if (enCours) throw new RefusBon('fabrication-en-cours', 'une fabrication est déjà en cours');
    const id = `${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}-${randomBytes(3).toString('hex')}`;
    const copie = join(dossier, `projet-${id}`);
    const lancement = { id, lance: new Date().toISOString(), brouillon: null, lignes: [], processus: null };
    enCours = lancement;
    try {
      Object.assign(lancement, await section(() => {
        const e = etat();
        copierSansCaches(e.espace.dossier, copie);
        // Un brouillon ne copie pas les versions livrées ; le bon en a besoin pour dire l'effet de la mise à jour.
        const versions = join(racine, DOSSIER_VERSIONS);
        if (e.brouillon && existsSync(versions)) copierSansCaches(versions, join(copie, DOSSIER_VERSIONS));
        return { brouillon: e.brouillon, empreinte: empreinteEspace(ouvrirEspace(copie, { catalogue, tolerant: true })), ...appuis(e.espace.dossier) };
      }));
      if (ferme) throw new RefusBon('fabrication-en-cours', 'le studio s\'arrête');
    } catch (e) {
      enCours = null;
      rmSync(copie, { recursive: true, force: true });
      throw e;
    }
    erreur = null;
    const processus = fork(TRAVAILLEUR, [], { stdio: ['ignore', 'ignore', 'pipe', 'ipc'], execArgv: [] });
    lancement.processus = processus;
    let bon = null; let raison = null; let sortieErreur = '';
    processus.stderr.on('data', (d) => { sortieErreur = `${sortieErreur}${d}`.slice(-2000); });
    processus.on('message', (m) => {
      if (m.suivi) {
        lancement.lignes = [...lancement.lignes.filter((l) => l.rang !== m.suivi.rang), m.suivi];
        publier();
      } else if (m.bon) bon = m.bon;
      else if (m.erreur) raison = m.erreur;
    });
    lancement.fin = new Promise((ok) => { processus.once('error', (e) => { raison ??= e.message; ok(); }); processus.once('close', ok); }).then(async () => {
      try {
        if (!bon) throw new Error(raison ?? (sortieErreur.trim().split('\n').at(-1) || 'la fabrication s\'est interrompue'));
        await section(() => ranger({ format: FORMAT_BON_STUDIO, id, lance: lancement.lance, brouillon: lancement.brouillon, empreinte: lancement.empreinte, implementations: lancement.implementations, catalogue: lancement.catalogue, lues: [], signatures: {}, bon }));
      } catch (e) {
        rmSync(copie, { recursive: true, force: true });
        if (!ferme) erreur = { message: e.message, date: new Date().toISOString() };
      }
      enCours = null;
      if (!ferme) publier();
    });
    processus.send({ dossierProjet: copie, catalogue: catalogue ? resolve(catalogue) : null });
    publier();
    return suivi();
  }

  /** Range un nouveau bon : l'ancien, s'il est signé, est gardé dans .defar/bons ; les copies devenues inutiles partent. */
  function ranger(fiche) {
    const ancien = lireBon()?.fiche ?? null;
    transaction(racine, (tx) => {
      if (ancien && Object.keys(ancien.signatures ?? {}).length) tx.ecrire(join(racine, '.defar', 'bons', `${ancien.id}.json`), `${JSON.stringify(ancien, null, 2)}\n`);
      tx.ecrire(fichier, `${JSON.stringify(fiche, null, 2)}\n`);
    }, { ecrivain: 'studio' });
    for (const nom of readdirSync(dossier)) if (nom.startsWith('projet-') && nom !== `projet-${fiche.id}`) rmSync(join(dossier, nom), { recursive: true, force: true });
  }

  /**
   * Range un bon rendu par la fabrique du Studio Web pour la cible de production (docs/conception-telechargement.md) :
   * `source`, le projet tel qu'il a été fabriqué. Rend le bon décrit.
   */
  async function recevoir({ bon, id, lance, source }) {
    if (enCours) await enCours.fin;
    const copie = join(dossier, `projet-${id}`);
    await section(() => {
      copierSansCaches(source, copie);
      ranger({ format: FORMAT_BON_STUDIO, id, lance, brouillon: null, empreinte: empreinteEspace(ouvrirEspace(copie, { catalogue, tolerant: true })), ...appuis(copie), lues: [], signatures: {}, bon });
    });
    erreur = null;
    publier();
    return lire().bon;
  }

  /** Change la fiche du bon que montre la page (`id`), dans une section d'écriture ; refusé si ce n'est plus le dernier. */
  const changer = (id, f) => section(() => {
    lu = null;
    const b = lireBon();
    if (!b) throw new RefusBon('aucun-bon', 'aucun bon de livraison : fabriquez-en un');
    if (b.fiche.id !== id) throw new RefusBon('bon-change', 'un autre bon a été fabriqué depuis : relisez-le avant de continuer');
    const fiche = structuredClone(b.fiche);
    f(fiche, decrireBon(b.fiche, { espace: b.espace, perime: perimeDe(b), enCours: Boolean(enCours), publie: etat().cible === 'projet' }));
    transaction(racine, (tx) => tx.ecrire(fichier, `${JSON.stringify(fiche, null, 2)}\n`), { ecrivain: 'studio' });
  });

  async function marquer({ bon: id, reserve, lue }) {
    await changer(id, (fiche, d) => {
      if (enCours) throw new RefusBon('fabrication-en-cours', 'une fabrication est en cours : elle remplacera ce bon');
      if (d.perime) throw new RefusBon('signature-refusee', 'ce bon est périmé : fabriquez à nouveau');
      if (Object.keys(fiche.signatures).length) throw new RefusBon('signature-refusee', 'ce bon est signé : ses réserves lues ne changent plus');
      if (!d.groupes.some((g) => g.reserves.some((r) => r.id === reserve))) throw new RefusBon('reserve-inconnue', 'cette réserve n\'est pas dans le bon');
      const lues = new Set(fiche.lues);
      if (lue) lues.add(reserve); else lues.delete(reserve);
      fiche.lues = [...lues];
    });
    publier();
    return lire();
  }

  async function signer({ bon: id, role, nom }) {
    // Dans le Studio Web, la signature porte la personne connectée, jamais un nom saisi.
    const saisi = acteurCourant()?.nom ?? nom;
    const signataire = typeof saisi === 'string' ? saisi.replace(/\s+/g, ' ').trim() : '';
    if (!Object.hasOwn(SIGNATAIRES, role ?? '')) throw new RefusBon('signature-refusee', 'signataire inconnu');
    if (!signataire || signataire.length > 120) throw new RefusBon('signature-refusee', 'écrivez le nom du signataire (120 caractères au plus)');
    await changer(id, (fiche, d) => {
      const s = d.signatures.find((x) => x.role === role);
      if (s.signe) throw new RefusBon('signature-refusee', `ce bon est déjà signé par ${s.signe.nom}`);
      if (s.motif) throw new RefusBon('signature-refusee', s.motif);
      fiche.signatures[role] = { nom: signataire, date: new Date().toISOString(), modele: fiche.bon.modele?.empreinte ?? null, ...champActeur() };
    });
    publier();
    return lire();
  }

  return {
    lire,
    resumer,
    fabriquer,
    recevoir,
    marquer,
    signer,
    /** Le bon rangé et l'espace qu'il décrit (page exportée, bon détaillé), ou un refus. */
    courant() {
      const b = lireBon();
      if (!b) throw new RefusBon('aucun-bon', 'aucun bon de livraison : fabriquez-en un');
      return b;
    },
    attendre: () => enCours?.fin ?? Promise.resolve(),
    /** Arrête une fabrication en cours (fermeture du studio) : rien n'en est gardé. */
    async fermer() {
      ferme = true;
      const e = enCours;
      if (!e?.processus) return;
      e.processus.kill('SIGKILL');
      await e.fin;
    },
  };
}
