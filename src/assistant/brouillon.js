// Brouillon d'un projet (docs/studio.md, parcours 5 et 6) : une copie de travail sous
// <projet>/.defar/brouillon/projet/, où s'écrivent les propositions acceptées « dans un brouillon ».
// L'analyste essaie le brouillon (aperçu, maquettes, scénarios), puis le publie (écriture dans le projet,
// après revalidation) ou l'abandonne. Un seul brouillon à la fois ; tant qu'il est ouvert, les propositions
// suivantes se préparent sur lui (l'assistant et le studio lisent l'espace courant, voir ouvrirSession).
//
// Étapes : chaque proposition acceptée dans le brouillon y devient une étape numérotée (demande, source,
// résumés des changements, date), et l'état de la copie de travail après chaque étape est gardé tel quel
// sous <projet>/.defar/brouillon/etapes/<n>/ (l'étape 0 est le brouillon à son ouverture). Revenir à
// l'étape N remet la copie de travail dans cet état, octet pour octet, et annule les étapes suivantes, qui
// restent dans la fiche avec le statut « annulée ». Les numéros ne sont jamais réutilisés.
//
// Traces : <projet>/.defar/brouillon/brouillon.json pour le brouillon ouvert, puis
// <projet>/.defar/brouillons/<id>.json une fois publié ou abandonné (format defar-brouillon/1).
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { clonerEspace, DOSSIER_VERSIONS, ecrireEspace, estImplementation, fichiersRetires, ouvrirEspace, validerEspace } from '../espace.js';
import { copierSansCaches, existe, lireTexte, sousVerrou, transaction, transactionAsync } from '../ecriture.js';
import { comparer } from '../comparaison.js';
import { ErreurEdition } from '../edition.js';
import { empreinteEspace, ouvrirRegistre } from './propositions.js';
import { champActeur } from '../acteur.js';
import { annoter } from './annotations.js';
import { retirerDepotsNonCites } from '../depots.js';
import { annulerSaisiesDesEtapes, archiverJournal, cloreEtapeDeSaisies, poserEtapeHorsOutillage } from './saisies.js';

export const FORMAT_BROUILLON = 'defar-brouillon/1';

const chemins = (dossierProjet) => {
  const racine = join(dossierProjet, '.defar', 'brouillon');
  return { racine, copie: join(racine, 'projet'), meta: join(racine, 'brouillon.json'), etapes: join(racine, 'etapes'), historique: join(dossierProjet, '.defar', 'brouillons') };
};
const dossierEtape = (dossierProjet, numero) => join(chemins(dossierProjet).etapes, String(numero));
const lireJson = (f) => JSON.parse(readFileSync(f, 'utf8'));

/**
 * Empreinte de la base d'un brouillon : celle des métadonnées du projet hors implementations/ (parties à
 * implémenter et provenance), qui n'entrent ni dans la base ni dans la publication (conception-edition-directe.md,
 * section 11) : un passage de l'atelier pendant un brouillon ouvert ne bloque plus sa publication.
 */
export function empreinteBase(espace) {
  return empreinteEspace({ ...espace, fichiers: new Map([...espace.fichiers].filter(([rel]) => !estImplementation(rel))) });
}
/** Empreinte comparable à la base d'une fiche : hors implementations/ pour une fiche récente, entière avant. */
const empreinteCommeLaBase = (fiche, espace) => (fiche.baseHorsImplementations ? empreinteBase(espace) : empreinteEspace(espace));

/** Dossier de la copie de travail (qu'un brouillon soit ouvert ou non). */
export const dossierBrouillon = (dossierProjet) => chemins(dossierProjet).copie;

/** Brouillon ouvert (sa fiche), ou null. */
export function brouillonOuvert(dossierProjet) {
  const { meta, copie } = chemins(dossierProjet);
  if (!existe(copie)) return null;
  const texte = lireTexte(meta);
  return texte === null ? null : JSON.parse(texte);
}

/** Brouillons publiés ou abandonnés, le plus récent d'abord. */
export function historiqueBrouillons(dossierProjet) {
  const { historique } = chemins(dossierProjet);
  if (!existsSync(historique)) return [];
  return readdirSync(historique).filter((f) => /^b\d+\.json$/.test(f)).map((f) => lireJson(join(historique, f)))
    .sort((a, b) => Number(b.id.slice(1)) - Number(a.id.slice(1)));
}

function prochainId(dossierProjet) {
  const n = Math.max(0, ...historiqueBrouillons(dossierProjet).map((b) => Number(b.id.slice(1))));
  return `b${n + 1}`;
}

/**
 * Ouvre un brouillon : copie du projet (métadonnées et parties à implémenter, sans les dossiers cachés), sous le
 * verrou d'écriture. La base (empreinte du projet hors implementations/) est calculée avant la copie : une écriture
 * hors outillage faite pendant la copie fait refuser la publication au lieu d'être écrasée. Le dossier du brouillon
 * (copie, état de l'étape 0, fiche) est préparé à côté puis mis en place d'un renommage. Rend sa fiche. Refusé si
 * un brouillon est déjà ouvert.
 */
export function ouvrirBrouillon(dossierProjet, { nom, catalogue, ecrivain } = {}) {
  return transaction(dossierProjet, (tx) => {
    if (brouillonOuvert(dossierProjet)) throw new ErreurEdition('un brouillon est déjà ouvert : publiez-le ou abandonnez-le d\'abord');
    const { racine } = chemins(dossierProjet);
    const lu = ouvrirEspace(dossierProjet, { catalogue });
    const base = empreinteBase(lu);
    const fiche = {
      format: FORMAT_BROUILLON,
      id: prochainId(dossierProjet),
      nom: nom || 'Brouillon',
      statut: 'ouvert',
      ouvert: new Date().toISOString(),
      ...champActeur(),
      base,
      baseHorsImplementations: true,
      // Empreinte de la copie à l'ouverture (étape 0, implementations/ comprises) : une copie retouchée hors de
      // l'outillage avant la première étape se reconnaît sans relire l'état gardé (saisies.js, poserEtapeHorsOutillage).
      empreinteOuverture: empreinteEspace(lu),
      propositions: [],
      etapes: [],
    };
    tx.placerDossier(racine, (dossier) => {
      // Les versions livrées ne sont pas du modèle : elles restent dans le projet.
      copierSansCaches(dossierProjet, join(dossier, 'projet'), { sauf: [DOSSIER_VERSIONS] });
      copierSansCaches(join(dossier, 'projet'), join(dossier, 'etapes', '0'));
      ecrireFiche(join(dossier, 'brouillon.json'), fiche);
    });
    return fiche;
  }, { ecrivain });
}
const ecrireFiche = (chemin, fiche) => writeFileSync(chemin, `${JSON.stringify(fiche, null, 2)}\n`);

/** Étapes du brouillon qui ne sont pas annulées, dans l'ordre (elles forment une suite : chacune part de la précédente). */
export const etapesActives = (fiche) => (fiche?.etapes ?? []).filter((e) => e.statut !== 'annulée').sort((a, b) => a.numero - b.numero);

/** Numéro de l'étape où en est le brouillon : la dernière étape active, 0 s'il n'y en a pas. */
export const etapeCourante = (fiche) => etapesActives(fiche).at(-1)?.numero ?? 0;

/**
 * Enregistre comme une étape la proposition qui vient d'être acceptée (écrite) dans le brouillon ouvert :
 * numéro, étape de départ, proposition, demande, source, lignes retenues, date, résumés des changements
 * par rapport à l'étape de départ, empreinte ; l'état de la copie de travail est gardé tel quel.
 * `apres` : l'espace de la copie après l'acceptation (en mémoire ; sinon relu sur le disque). Dans la transaction
 * de l'acceptation, l'instantané reprend les fichiers qu'elle prépare. Rend { fiche, etape }, ou null sans
 * brouillon ouvert. `office` : la proposition a été appliquée d'office ({ hypotheses }). `annule` : numéro de l'étape
 * que celle-ci défait (docs/conception-application-d-office.md, O6) ; elle est marquée `defaite`, et sa proposition sort
 * de celles du brouillon.
 */
export function enregistrerEtape(dossierProjet, { proposition = null, demande = null, source = null, indices = null, office = null, annule = null, catalogue, apres: espaceApres = null, avant: espaceAvant = null, ecrivain } = {}) {
  return transaction(dossierProjet, (tx) => {
    const fiche = brouillonOuvert(dossierProjet);
    if (!fiche) return null;
    const { copie, meta } = chemins(dossierProjet);
    // Une proposition acceptée clôt l'étape « Saisies directes » en cours (saisies.js, décision 2).
    cloreEtapeDeSaisies(fiche, 'etape');
    // Copie retouchée hors de l'outillage depuis l'étape courante : la retouche devient une étape à part, avant
    // celle de la proposition (relecture de l'étape 9). `avant` : la copie lue avant l'acceptation (sinon relue sur
    // le disque, que les écritures préparées de l'acceptation n'ont pas encore touché).
    const lue = espaceAvant ?? ouvrirEspace(copie, { catalogue });
    poserEtapeHorsOutillage(tx, dossierProjet, fiche, { avant: lue, empreinteAvant: empreinteEspace(lue), catalogue, copierDuDisque: true });
    const etapes = fiche.etapes ?? [];
    const precedente = etapeCourante(fiche);
    const numero = Math.max(0, ...etapes.map((e) => e.numero)) + 1;
    const apres = espaceApres ?? ouvrirEspace(copie, { catalogue });
    const depart = dossierEtape(dossierProjet, precedente);
    const changements = existsSync(depart) ? comparer(ouvrirEspace(depart, { catalogue }), apres).map((c) => c.resume) : null;
    tx.copierDossier(copie, dossierEtape(dossierProjet, numero));
    const etape = {
      numero, precedente, proposition, demande, source, ...(indices ? { indices } : {}), ...(office ? { office } : {}), ...(annule ? { annule } : {}),
      date: new Date().toISOString(), changements: changements ?? [], ...(changements ? {} : { changementsInconnus: true }),
      empreinte: empreinteEspace(apres), statut: 'active', ...champActeur(),
    };
    fiche.etapes = [...(fiche.etapes ?? []).map((e) => (e.numero === annule ? { ...e, defaite: numero } : e)), etape];
    const defaite = annule ? fiche.etapes.find((e) => e.numero === annule)?.proposition : null;
    if (defaite) fiche.propositions = fiche.propositions.filter((p) => p !== defaite);
    if (proposition && !fiche.propositions.includes(proposition)) fiche.propositions.push(proposition);
    tx.ecrireJson(meta, fiche);
    return { fiche, etape };
  }, { ecrivain });
}

const INVERSE = (r) => ({ ...r, from: r.to, to: r.from });
/**
 * Trace des renommages (renames.json) d'un projet qui reprend le contenu d'une autre version : celle du projet, qui ne
 * perd jamais une ligne, puis les renommages que la version reprise ne connaît pas, défaits du dernier au premier, puis
 * ceux qu'elle est seule à connaître. Sans eux, une application en service perdrait les données des éléments renommés.
 */
export function renommagesRepris(actuels, repris) {
  let communs = 0;
  while (communs < actuels.length && communs < repris.length && JSON.stringify(actuels[communs]) === JSON.stringify(repris[communs])) communs += 1;
  return [...actuels, ...actuels.slice(communs).reverse().map(INVERSE), ...repris.slice(communs)];
}

/**
 * Repart d'une version antérieure du projet (Studio Web, docs/conception-studio-web.md, section 5) : ouvre un brouillon
 * et y met le contenu de `source` (dossier de cette version, ou d'une archive importée : `origine`), en une étape de reprise, que l'on relit, retouche, publie
 * ou abandonne comme une autre ; le projet ne change pas. Les parties à implémenter restent celles du projet : le code
 * se reprend par un développeur. Rend { fiche, etape }.
 */
export async function repartirDUneVersion(dossierProjet, source, { nom, demande, origine = 'version', catalogue, ecrivain } = {}) {
  return sousVerrou(dossierProjet, { ecrivain }, () => {
    if (brouillonOuvert(dossierProjet)) throw new ErreurEdition('un brouillon est déjà ouvert : publiez-le ou abandonnez-le d\'abord', { code: 'brouillon-ouvert' });
    const projet = ouvrirEspace(dossierProjet, { catalogue });
    const apres = clonerEspace(ouvrirEspace(source, { catalogue }));
    for (const rel of [...apres.fichiers.keys()]) if (estImplementation(rel)) apres.fichiers.delete(rel);
    for (const [rel, doc] of projet.fichiers) if (estImplementation(rel)) apres.fichiers.set(rel, doc);
    const [trace, reprise] = [projet, apres].map((e) => e.fichiers.get('renames.json'));
    // Le contenu se juge sans la trace, qui ne fait que s'allonger.
    if (trace) apres.fichiers.set('renames.json', trace);
    const changements = comparer(projet, apres).map((c) => c.resume);
    if (empreinteEspace(projet) === empreinteEspace(apres)) throw new ErreurEdition('le projet a déjà ce contenu', { code: 'version-identique' });
    if (trace) apres.fichiers.set('renames.json', { ...trace, renames: renommagesRepris(trace.renames ?? [], reprise?.renames ?? []) });
    ouvrirBrouillon(dossierProjet, { nom, catalogue, ecrivain });
    return transaction(dossierProjet, (tx) => {
      const { copie, meta } = chemins(dossierProjet);
      const fiche = brouillonOuvert(dossierProjet);
      ecrireEspace({ ...apres, dossier: copie }, { supprimer: fichiersRetires(projet, apres), ecrivain });
      tx.copierDossier(copie, dossierEtape(dossierProjet, 1));
      // Sans proposition, comme une modification hors des étapes : la revue du brouillon la signale donc aussi.
      const etape = { numero: 1, precedente: 0, proposition: null, horsOutillage: true, reprise: true, demande, source: origine, date: new Date().toISOString(), changements, empreinte: empreinteEspace(apres), statut: 'active', ...champActeur() };
      fiche.etapes = [etape];
      tx.ecrireJson(meta, fiche);
      return { fiche, etape };
    }, { ecrivain });
  });
}

/** Dernière étape d'une fiche (son numéro, annulées comprises ; 0 sans étape). */
const derniereEtape = (fiche) => Math.max(0, ...(fiche?.etapes ?? []).map((e) => e.numero));

/**
 * Garde d'un retour en arrière (relecture de l'étape 9) : le brouillon, sa dernière étape et le compteur de son journal
 * des saisies sont ceux que montrait la page (`vu` : { brouillon, derniere, journal }, chacun contrôlé s'il est
 * donné). Sinon ErreurEdition etapes-changees, avec les étapes à jour (`etapes`) : une étape acceptée entre-temps
 * par un autre écrivain, ou une saisie faite dans un autre onglet, n'est jamais annulée sans avoir été vue.
 */
export function verifierEtapesVues(fiche, vu) {
  const raisons = [];
  if (vu.brouillon !== null && vu.brouillon !== undefined && vu.brouillon !== fiche.id) raisons.push('le brouillon que vous voyiez a été publié ou abandonné, et un autre est ouvert');
  else {
    if (vu.derniere !== null && vu.derniere !== undefined && vu.derniere !== derniereEtape(fiche)) raisons.push('une étape a été ajoutée au brouillon depuis');
    if (vu.journal !== null && vu.journal !== undefined && vu.journal !== (fiche.journal ?? 0)) raisons.push('une saisie a été faite, annulée ou refaite depuis');
  }
  if (!raisons.length) return;
  const e = new ErreurEdition(`${raisons.join(' ; ')} : rien n'est défait, relisez les étapes avant de revenir en arrière`, { code: 'etapes-changees' });
  e.etapes = (fiche.etapes ?? []).map(({ numero, statut, proposition, saisies, lignes, date }) => ({ numero, statut, proposition, ...(saisies ? { saisies, lignes } : {}), date }));
  throw e;
}

/**
 * Revient à l'étape `numero` du brouillon ouvert (0 : le brouillon tel qu'à son ouverture) : la copie de
 * travail reprend exactement l'état gardé après cette étape, les étapes suivantes passent au statut
 * « annulée » (avec la date et l'étape de retour) et leurs propositions sortent de la liste du brouillon.
 * Rend { fiche, etape, annulees, retablies, date }. Les propositions annulées sont à remettre en attente par l'appelant.
 */
export function revenirAEtape(dossierProjet, numero, { catalogue, ecrivain, vu = null } = {}) {
  return transaction(dossierProjet, (tx) => {
    const fiche = brouillonOuvert(dossierProjet);
    if (!fiche) throw new ErreurEdition('aucun brouillon ouvert');
    if (vu) verifierEtapesVues(fiche, vu);
    if (!Number.isInteger(numero) || numero < 0) throw new ErreurEdition('étape invalide : un numéro d\'étape (entier, 0 pour l\'ouverture du brouillon) est attendu');
    const actives = etapesActives(fiche);
    const cible = numero === 0 ? null : actives.find((e) => e.numero === numero);
    if (numero !== 0 && !cible) {
      const connue = (fiche.etapes ?? []).find((e) => e.numero === numero);
      throw new ErreurEdition(connue ? `l'étape ${numero} est annulée : on ne revient qu'à une étape active` : `le brouillon n'a pas d'étape ${numero}`);
    }
    if (numero === etapeCourante(fiche)) throw new ErreurEdition(`le brouillon est déjà à l'étape ${numero}`);
    const instantane = dossierEtape(dossierProjet, numero);
    if (!existsSync(instantane)) throw new ErreurEdition(`l'état du brouillon après l'étape ${numero} n'a pas été gardé (brouillon ouvert avant l'enregistrement des étapes) : abandonnez-le plutôt`);
    const { copie, meta } = chemins(dossierProjet);
    // Ce que le retour écarte sans que ce soit une étape (fichier du brouillon modifié à la main depuis l'étape
    // courante) : il n'a pas de proposition à remettre en attente, ses résumés sont gardés dans la trace du retour.
    const courante = etapeCourante(fiche);
    const ecart = ecartHorsEtapes(dossierProjet, fiche, { catalogue });
    const horsEtapes = !ecart ? [] : ecart.changements?.length ? ecart.changements.map((c) => c.resume) : [HORS_ETAPES_NON_DETAILLEES];
    // La nouvelle copie est préparée à côté puis mise en place à la validation : un processus qui lit le brouillon
    // n'y voit jamais un état partiel.
    const preparee = tx.copierDossier(instantane, copie);
    const espacePrepare = ouvrirEspace(preparee, { catalogue });
    const attendue = cible ? cible.empreinte : fiche.base;
    const obtenue = cible ? empreinteEspace(espacePrepare) : empreinteCommeLaBase(fiche, espacePrepare);
    if (attendue && obtenue !== attendue) throw new ErreurEdition(`l'état gardé de l'étape ${numero} ne correspond plus à son empreinte : retour refusé`);
    const date = new Date().toISOString();
    const annulees = actives.filter((e) => e.numero > numero);
    const numerosAnnules = new Set(annulees.map((e) => e.numero));
    for (const e of annulees) tx.supprimer(dossierEtape(dossierProjet, e.numero));
    // Les saisies directes des étapes annulées sont marquées « annulées » ; une étape de saisies où l'on revient est
    // close (on ne refait ni n'annule plus ses saisies : saisies.js).
    annulerSaisiesDesEtapes(tx, dossierProjet, fiche, numerosAnnules, { date, retour: numero });
    if (cible?.saisies && !cible.close) cible.close = { date, par: 'retour' };
    fiche.etapes = (fiche.etapes ?? []).map((e) => (numerosAnnules.has(e.numero) ? { ...e, statut: 'annulée', annulee: { date, retour: numero } } : e));
    // L'annulation d'une étape gardée est elle-même annulée : cette étape compte de nouveau, avec sa proposition.
    const retablies = fiche.etapes.filter((e) => e.statut !== 'annulée' && numerosAnnules.has(e.defaite));
    for (const e of retablies) { delete e.defaite; if (e.proposition && !fiche.propositions.includes(e.proposition)) fiche.propositions.push(e.proposition); }
    const gardees = new Set(etapesActives(fiche).filter((e) => !e.defaite).map((e) => e.proposition));
    const retirees = new Set(annulees.map((e) => e.proposition).filter((p) => !gardees.has(p)));
    fiche.propositions = fiche.propositions.filter((p) => !retirees.has(p));
    fiche.retours = [...(fiche.retours ?? []), { date, etape: numero, depuis: courante, annulees: annulees.map((e) => e.numero), ...champActeur(), ...(horsEtapes.length ? { horsEtapes } : {}) }];
    tx.ecrireJson(meta, fiche);
    return { fiche, etape: numero, annulees: fiche.etapes.filter((e) => numerosAnnules.has(e.numero)), retablies: retablies.map((e) => e.proposition).filter(Boolean), date };
  }, { ecrivain });
}

/** Personne qui ferme le brouillon, à côté de celle qui l'a ouvert. */
const parQui = () => { const { acteur } = champActeur(); return acteur ? { fermePar: acteur } : {}; };

/** Archive la fiche sous .defar/brouillons/ et retire le dossier du brouillon, dans la transaction ouverte. */
function archiver(tx, dossierProjet, fiche) {
  const { racine, historique } = chemins(dossierProjet);
  tx.ecrireJson(join(historique, `${fiche.id}.json`), fiche);
  // Le journal des saisies directes est archivé avec elle, sans les contenus d'avant et d'après.
  archiverJournal(tx, dossierProjet, fiche);
  // Le dossier est renommé avant d'être vidé : un processus qui lit le brouillon n'y voit jamais un état partiel.
  tx.supprimer(racine);
}

const HORS_ETAPES_NON_DETAILLEES = 'modifications hors des étapes (non détaillées)';

/**
 * Changements faits dans la copie de travail hors des étapes (fichier du brouillon modifié à la main depuis la
 * dernière étape active, ou depuis l'ouverture) : null si la copie est dans l'état gardé après l'étape courante ;
 * sinon { etape, changements } (changements de la comparaison entre l'état gardé de cette étape et la copie), ou
 * { etape, changements: null } quand cet état n'a pas été gardé (brouillon ouvert avant l'enregistrement des étapes) ;
 * `avant` : l'espace de cet état gardé.
 * La revue d'un brouillon les signale (docs/conception-studio-echelle.md, section 8), un retour en arrière les écarte.
 */
export function ecartHorsEtapes(dossierProjet, fiche = brouillonOuvert(dossierProjet), { catalogue } = {}) {
  if (!fiche) return null;
  const courante = etapeCourante(fiche);
  const empreinteCourante = courante ? etapesActives(fiche).find((e) => e.numero === courante)?.empreinte : fiche.base;
  const travail = ouvrirEspace(chemins(dossierProjet).copie, { catalogue });
  if (!empreinteCourante || (courante ? empreinteEspace(travail) : empreinteCommeLaBase(fiche, travail)) === empreinteCourante) return null;
  const reference = dossierEtape(dossierProjet, courante);
  if (!existsSync(reference)) return { etape: courante, changements: null };
  const avant = ouvrirEspace(reference, { catalogue });
  return { etape: courante, changements: comparer(avant, travail), avant };
}

/** États gardés avant et après une étape (celle dont elle part, puis elle) : { avant, apres }, ou null s'ils manquent. */
export function etatsDeLEtape(dossierProjet, etape, { catalogue } = {}) {
  const depart = dossierEtape(dossierProjet, etape.precedente ?? etape.numero - 1);
  const arrivee = dossierEtape(dossierProjet, etape.numero);
  if (!existsSync(depart) || !existsSync(arrivee)) return null;
  return { avant: ouvrirEspace(depart, { catalogue }), apres: ouvrirEspace(arrivee, { catalogue }) };
}

/**
 * Note une demande de revue du brouillon ouvert (page exportée, docs/conception-studio-echelle.md, décision 10) :
 * { date, fichier } ajouté à `revues` dans sa fiche. Rend la fiche.
 */
export function noterRevueBrouillon(dossierProjet, { date, fichier, ecrivain }) {
  return transaction(dossierProjet, (tx) => {
    const fiche = brouillonOuvert(dossierProjet);
    if (!fiche) throw new ErreurEdition('aucun brouillon ouvert');
    fiche.revues = [...(fiche.revues ?? []), { date, fichier }];
    // Une demande de revue clôt l'étape « Saisies directes » en cours (décision 2).
    cloreEtapeDeSaisies(fiche, 'revue', date);
    tx.ecrireJson(chemins(dossierProjet).meta, fiche);
    return fiche;
  }, { ecrivain });
}

/** Ajoute ou retire une note sur un schéma de la relecture du brouillon ouvert (annotations.js). Rend les notes. */
export function annoterBrouillon(dossierProjet, demande, { ecrivain } = {}) {
  return transaction(dossierProjet, (tx) => {
    const fiche = brouillonOuvert(dossierProjet);
    if (!fiche) throw new ErreurEdition('aucun brouillon ouvert');
    fiche.annotations = annoter(fiche.annotations, demande);
    tx.ecrireJson(chemins(dossierProjet).meta, fiche);
    return fiche.annotations;
  }, { ecrivain });
}

/** Changements du brouillon par rapport au projet, résumés par la plateforme. */
export function changementsDuBrouillon(dossierProjet, { catalogue } = {}) {
  if (!brouillonOuvert(dossierProjet)) return [];
  return comparer(ouvrirEspace(dossierProjet, { catalogue }), ouvrirEspace(dossierBrouillon(dossierProjet), { catalogue }));
}

/**
 * Publie le brouillon, sous le verrou et dans une seule intention : revalidation (les erreurs bloquent la
 * publication, pas les avertissements), contrôle que le projet n'a pas changé depuis l'ouverture du brouillon
 * (base, hors implementations/), écriture des métadonnées dans le projet, archivage de la fiche et retrait du
 * dossier du brouillon. De implementations/, la publication n'écrit que les fichiers que les étapes ont changés
 * (fusionnerImplementations : un renommage met à jour la provenance), sur la version du projet. Elle ne supprime
 * que les fichiers présents dans l'état gardé à l'ouverture (étape 0) et absents de la copie : la base garantit
 * qu'aucun fichier n'a été créé depuis dans le projet, et un fichier créé hors brouillon fait refuser la
 * publication, sans jamais être supprimé. `apresEcriture(tx, fiche)` complète la même transaction (registre).
 * Rend { fiche, ecrits, supprimes, avertissements }.
 */
export async function publierBrouillon(dossierProjet, { catalogue, ecrivain, apresEcriture = null } = {}) {
  return transactionAsync(dossierProjet, async (tx) => {
    const fiche = brouillonOuvert(dossierProjet);
    if (!fiche) throw new ErreurEdition('aucun brouillon ouvert');
    const projet = ouvrirEspace(dossierProjet, { catalogue });
    if (empreinteCommeLaBase(fiche, projet) !== fiche.base) {
      throw new ErreurEdition('le projet a changé depuis l\'ouverture du brouillon (modification hors du brouillon) : abandonnez le brouillon et refaites les changements');
    }
    const brouillon = ouvrirEspace(dossierBrouillon(dossierProjet), { catalogue });
    const { anomalies } = await validerEspace(brouillon);
    const erreurs = anomalies.filter((a) => a.gravite === 'erreur');
    if (erreurs.length) {
      const e = new ErreurEdition(`le brouillon a ${erreurs.length} erreur(s) : corrigez-les avant de le publier`);
      e.anomalies = erreurs;
      throw e;
    }
    const ouverture = dossierEtape(dossierProjet, 0);
    const avant = existsSync(ouverture) ? ouvrirEspace(ouverture, { catalogue }) : projet;
    // Fichiers de implementations/ (provenance des parties à implémenter) que les étapes ont changés : un renommage
    // accepté dans le brouillon met à jour les clés de provenance.json (relecture de l'étape 9). Ils sont publiés
    // sur la version du projet (l'atelier a pu y écrire depuis l'ouverture) : clés changées dans le brouillon
    // reportées, les autres gardées ; une clé changée des deux côtés fait refuser la publication, en nommant le
    // fichier. Les autres fichiers de implementations/ restent ceux du projet.
    const publie = clonerEspace(brouillon);
    const implementations = fusionnerImplementations(avant, brouillon, projet);
    for (const rel of [...publie.fichiers.keys()]) if (estImplementation(rel)) publie.fichiers.delete(rel);
    for (const [rel, doc] of projet.fichiers) if (estImplementation(rel)) publie.fichiers.set(rel, doc);
    for (const [rel, doc] of implementations) {
      if (doc === null) publie.fichiers.delete(rel);
      else publie.fichiers.set(rel, doc);
    }
    const changements = comparer(projet, publie).map((c) => c.resume);
    const retires = [...avant.fichiers.keys()].filter((rel) => !brouillon.fichiers.has(rel) && (!estImplementation(rel) || implementations.has(rel)));
    // Ressources (fichiers non JSON, docs/conception-documents.md, section 9) : publiées comme les métadonnées, celles
    // de l'ouverture que la copie n'a plus sont retirées du projet.
    for (const rel of avant.ressources?.keys() ?? []) if (!brouillon.ressources?.has(rel)) retires.push(rel);
    const { ecrits, supprimes } = ecrireEspace({ ...publie, dossier: projet.dossier }, { supprimer: retires, exclure: (rel) => estImplementation(rel) && !implementations.has(rel) });
    const archivee = { ...fiche, statut: 'publié', ferme: new Date().toISOString(), ...parQui(), ecrits, supprimes, changements };
    archiver(tx, dossierProjet, archivee);
    apresEcriture?.(tx, archivee);
    // Dépôts que plus aucune proposition en attente ne cite : retirés (section 9, « Dépôt »).
    retirerDepotsNonCites(tx, dossierProjet, ouvrirRegistre(dossierProjet).lister());
    return { fiche: archivee, ecrits, supprimes, avertissements: anomalies.length };
  }, { ecrivain });
}

const egaux = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Fichiers de implementations/ à publier : ceux que les étapes du brouillon ont changés (l'ouverture `avant`
 * comparée à la copie `brouillon`), sur la version du projet `projet`. Rend Map(chemin → document, ou null pour
 * un fichier retiré). Un fichier que le projet n'a pas touché depuis l'ouverture est repris de la copie ; sinon,
 * pour deux objets, les clés de premier niveau changées dans le brouillon sont reportées sur le projet ; une clé
 * changée des deux côtés autrement, ou un fichier changé des deux côtés qui n'est pas un objet, fait refuser la
 * publication (ErreurEdition implementation-changee), en nommant le fichier.
 */
export function fusionnerImplementations(avant, brouillon, projet) {
  const sortie = new Map();
  const chemins = new Set([...avant.fichiers.keys(), ...brouillon.fichiers.keys()].filter(estImplementation));
  for (const rel of [...chemins].sort()) {
    const base = avant.fichiers.has(rel) ? avant.fichiers.get(rel) : undefined;
    const voulu = brouillon.fichiers.has(rel) ? brouillon.fichiers.get(rel) : undefined;
    if (egaux(base, voulu)) continue;
    const actuel = projet.fichiers.has(rel) ? projet.fichiers.get(rel) : undefined;
    if (egaux(actuel, base)) { sortie.set(rel, voulu === undefined ? null : voulu); continue; }
    if (egaux(actuel, voulu)) continue;
    const refus = () => new ErreurEdition(`le fichier « ${rel} » a été changé dans le projet depuis l'ouverture du brouillon (passage de l'atelier) et aussi par une étape du brouillon : la publication ne peut pas les réunir ; abandonnez le brouillon ou refaites ce changement`, { code: 'implementation-changee' });
    if (![base, voulu, actuel].every(estObjet)) throw refus();
    const fusion = { ...actuel };
    for (const cle of new Set([...Object.keys(base), ...Object.keys(voulu)])) {
      if (egaux(base[cle], voulu[cle])) continue;
      if (!egaux(actuel[cle], base[cle]) && !egaux(actuel[cle], voulu[cle])) throw refus();
      if (voulu[cle] === undefined) delete fusion[cle];
      else fusion[cle] = voulu[cle];
    }
    sortie.set(rel, fusion);
  }
  return sortie;
}

/** Abandonne le brouillon : rien n'est écrit dans le projet. `apresEcriture(tx, fiche)` : comme pour publier. */
export function abandonnerBrouillon(dossierProjet, { motif, catalogue, ecrivain, apresEcriture = null } = {}) {
  return transaction(dossierProjet, (tx) => {
    const fiche = brouillonOuvert(dossierProjet);
    if (!fiche) throw new ErreurEdition('aucun brouillon ouvert');
    const changements = changementsDuBrouillon(dossierProjet, { catalogue }).map((c) => c.resume);
    const archivee = { ...fiche, statut: 'abandonné', ferme: new Date().toISOString(), ...parQui(), changements, ...(motif ? { motif } : {}) };
    archiver(tx, dossierProjet, archivee);
    apresEcriture?.(tx, archivee);
    return archivee;
  }, { ecrivain });
}
