// Revue d'un brouillon entier (docs/conception-studio-echelle.md, décision 10, section 8) : ce que le brouillon
// change, pris d'un seul tenant. La différence finale entre le projet et la copie de travail, et non la suite des
// propositions mises bout à bout : une proposition qui en défait une autre ne laisse rien, un écran touché par trois
// étapes n'est vu qu'une fois. Les étapes y figurent en lecture (numéro, origine, demande, nombre de changements) ;
// les changements faits à la main dans la copie depuis la dernière étape sont signalés comme tels ; le contrôle dit
// les anomalies que la publication introduirait ou corrigerait.
//
// Les vues métier, « Ce que verra l'utilisateur » et la page exportée sont celles d'une proposition (vues.js,
// apercu.js, revue.js), calculées sur les deux espaces (projet, copie). Dans le studio, l'analyste voit tout, y
// compris ses scénarios tenus à l'écart, comme sur la page « Brouillon » ; pour la page exportée (`masquer`), les
// changements, le contrôle et les comptes des étapes passent par masquerProposition, comme la revue d'une proposition.
import { comparer, rejouerRenommage } from '../comparaison.js';
import { clonerEspace } from '../espace.js';
import { ouvrirRegistre } from '../assistant/propositions.js';
import { avecLieux } from '../anomalies.js';
import { lecteurEspace, libelles } from '../lieux.js';
import { elementDuLieu, segmentsDuPointeur } from '../utilisations.js';
import { anomaliesEnMots } from './en-mots.js';
import { masquerProposition } from '../assistant/scenarios.js';
import { ecartHorsEtapes, etapeCourante, etapesActives, etatsDeLEtape } from '../assistant/brouillon.js';
import { lireJournal } from '../assistant/saisies.js';
import { verificationPartagee } from './verification.js';

/**
 * Ce que contient l'application, compté, quand le projet n'avait encore aucun objet : la première relecture porte sur
 * l'application entière, et soixante changements ne la disent pas. Null ensuite.
 */
export function contenuDeLApplication(projet, copie) {
  const objets = (espace) => (espace.fichiers.get('app.json')?.modules?.local ?? []).flatMap((m) => Object.values(espace.fichiers.get(`modules/${m}/domain.json`)?.entities ?? {}));
  if (objets(projet).length || !objets(copie).length) return null;
  const fichiers = [...copie.fichiers];
  const app = copie.fichiers.get('app.json') ?? {};
  const compter = (motif) => fichiers.filter(([f]) => motif.test(f)).length;
  return {
    objets: objets(copie).map((e) => e?.label?.plural ?? e?.label?.singular).filter(Boolean),
    ecrans: compter(/^modules\/[^/]+\/features\/[^/]+\/screens\/[^/]+\.json$/),
    circuits: fichiers.reduce((n, [, d]) => n + (d?.type === 'workflow' ? Object.keys(d.approvals ?? {}).length : 0), 0),
    roles: Object.values(app.roles ?? {}).map((r) => r?.label).filter(Boolean),
    regles: fichiers.reduce((n, [f, d]) => n + (/^modules\/[^/]+\/features\/[^/]+\/rules\.json$/.test(f) ? Object.keys(d?.rules ?? {}).length : 0), 0),
    scenarios: fichiers.reduce((n, [, d]) => n + (Array.isArray(d?.scenarios) ? d.scenarios.length : 0), 0),
  };
}

const cleAnomalie = (a) => `${a.gravite}|${a.code}|${a.fichier}|${a.chemin}|${a.message}`;

/** Changement réduit à ce que la revue montre (résumé, nature, bloc, détails, détail technique, lieu technique). */
const changement = ({ resume, nature, bloc, fichier, chemin, details, technique }) => ({
  resume, nature, bloc: bloc ?? null, fichier: fichier ?? '', chemin: chemin ?? '',
  ...(details?.length ? { details } : {}), ...(technique?.length ? { technique } : {}),
});

/**
 * Groupe d'un changement de la différence finale (relecture repliée par module puis par élément, chantier 13,
 * section 4) : { module, moduleLabel, element, elementLabel }. L'élément est celui du lieu (elementDuLieu), lu dans
 * la copie puis, pour un élément retiré, dans le projet ; un membre se range sous son entité, une transition sous son
 * cycle de vie. Hors des modules (app.json, besoin, jeu d'essai) : module null, « Application ».
 */
function groupeDuChangement(c, copie, projet, L) {
  const segments = segmentsDuPointeur(c.chemin);
  const e = (copie.fichiers.has(c.fichier) ? elementDuLieu(copie, c.fichier, segments) : null) ?? elementDuLieu(projet, c.fichier, segments) ?? null;
  const module = e?.module ?? /^modules\/([^/]+)\//.exec(c.fichier ?? '')?.[1] ?? null;
  const nomDe = (x) => {
    if (!x) return 'Autres changements';
    const lu = (l) => (typeof l === 'string' && l ? l : null);
    switch (x.sorte) {
      case 'entite': return lu(L.copie.entite(x.module, x.nom)) ?? L.projet.entite(x.module, x.nom);
      case 'module': return 'Le module lui-même';
      case 'enumeration': {
        const liste = (esp) => esp.fichiers.get(`modules/${x.module}/domain.json`)?.enums?.[x.nom]?.label;
        return lu(liste(copie)) ?? lu(liste(projet)) ?? x.nom;
      }
      case 'fonctionnalite': return L.copie.fonctionnalite(x.module, x.nom);
      case 'role': return L.copie.role(x.module, x.nom);
      case 'regle': return L.copie.regle(x.module, x.nom);
      case 'parametre': return L.copie.parametre(x.module, x.nom);
      case 'roleApplicatif': return copie.fichiers.get('app.json')?.roles?.[x.nom]?.label ?? x.nom;
      case 'application': return 'Application';
      case 'jeuEssai': return 'Jeu d\'essai';
      case 'exigence': case 'hypothese': return 'Besoin';
      default: {
        // Cycle, automatisme, écran : leur libellé dans le fichier (titre pour un écran).
        const doc = copie.fichiers.get(c.fichier) ?? projet.fichiers.get(c.fichier);
        return (x.sorte === 'ecran' ? doc?.title : doc?.label) ?? x.nom ?? x.sorte;
      }
    }
  };
  const { membre, transition, ...element } = e ?? {};
  // Le besoin se relit d'un bloc : ses demandes ne sont pas autant d'éléments du modèle.
  if (['exigence', 'hypothese'].includes(element.sorte)) delete element.nom;
  if (element.sorte === 'hypothese') element.sorte = 'exigence';
  return { module, moduleLabel: module ? (L.copie.module(module) ?? module) : 'Application', element: e ? element : null, elementLabel: nomDe(e ? element : null) };
}

/** Changements d'une liste passés par masquerProposition (scénarios tenus à l'écart), entre deux espaces. */
const masquer = (changements, avant, apres) => masquerProposition({ lignes: [{ changements }] }, avant, apres).lignes[0].changements;

/**
 * Journal des renommages des étapes actives du brouillon, rejoués sur une copie du projet (comme comparer le fait
 * d'une proposition) : [{ operation, modifications }]. Les opérations `renommer` viennent des propositions acceptées
 * (lignes retenues de chaque étape) et des saisies actives des étapes « Saisies directes » ; un renommage qui ne s'applique plus au projet est ignoré. Avec lui, la
 * différence finale dit « Renommage de l'entité … » et range sous lui les références mises à jour, au lieu d'une
 * entité supprimée et d'une autre ajoutée.
 */
export function journalDesRenommages(dossierProjet, fiche, projet) {
  const registre = ouvrirRegistre(dossierProjet);
  const reference = clonerEspace(projet);
  const journal = [];
  // Étapes « Saisies directes » (chantier 13, étape 5) : leurs opérations sont celles des saisies actives du journal.
  const saisies = fiche.etapes?.some((e) => e.saisies) ? lireJournal(dossierProjet, fiche).lignes : [];
  for (const e of etapesActives(fiche)) {
    if (e.defaite) continue;
    const operations = e.saisies ? saisies.filter((l) => l.etape === e.numero && l.statut === 'active').flatMap((l) => [l.operation, ...(l.suite ?? [])])
      : (e.proposition ? registre.lire(e.proposition)?.operations ?? [] : []);
    const indices = Array.isArray(e.indices) && !e.saisies ? e.indices : operations.map((_, i) => i);
    for (const i of indices) {
      const brute = operations[i];
      if (brute?.op !== 'renommer') continue;
      const { pourquoi, hypothese, ...operation } = brute;
      try {
        journal.push({ operation, modifications: rejouerRenommage(reference, operation) });
      } catch {
        // Renommage qui ne s'applique plus au projet (élément retiré, déjà renommé) : la différence le dira autrement.
      }
    }
  }
  return journal;
}

/**
 * Relecture du brouillon ouvert de `dossierProjet` : { brouillon, etapes, changements, horsEtapes, controle }.
 * `projet` et `copie` : espaces du projet et de la copie de travail ; `fiche` : fiche du brouillon (brouillon.js).
 * - `etapes` : toutes les étapes, en lecture, chacune avec le nombre de ses changements ; une étape annulée par un
 *   retour en arrière le dit (elle ne compte pas dans la différence finale) ;
 * - `changements` : la différence finale, projet → copie ; un changement qui porte sur un lieu changé hors des
 *   étapes est marqué `horsEtapes` ;
 * - `horsEtapes` : null si la copie est dans l'état gardé après la dernière étape ; sinon { etape, changements }
 *   (changements null : non détaillés, l'état de l'étape n'a pas été gardé) ;
 * - `controle` : { valide, erreurs, avertissements, introduites, corrigees } de la copie par rapport au projet, avec
 *   le lieu lisible de chaque anomalie.
 * `masquer` (page exportée) : changements, hors étapes, anomalies et comptes des étapes sans les scénarios tenus à
 * l'écart, comme masquerProposition le fait pour une proposition.
 */
export async function relectureDuBrouillon(dossierProjet, { fiche, projet, copie, catalogue, masquer: pourExport = false }) {
  const ecart = ecartHorsEtapes(dossierProjet, fiche, { catalogue });
  let finale = comparer(projet, copie, { journal: journalDesRenommages(dossierProjet, fiche, projet) });
  let hors = ecart?.changements ?? null;
  const [verifProjet, verifCopie] = await Promise.all([verificationPartagee(projet), verificationPartagee(copie)]);
  const clesProjet = new Set(verifProjet.anomalies.map(cleAnomalie));
  const clesCopie = new Set(verifCopie.anomalies.map(cleAnomalie));
  let introduites = avecLieux(verifCopie.anomalies.filter((a) => !clesProjet.has(cleAnomalie(a))), lecteurEspace(copie));
  let corrigees = avecLieux(verifProjet.anomalies.filter((a) => !clesCopie.has(cleAnomalie(a))), lecteurEspace(projet));
  // Lieux changés hors des étapes : un changement de la différence finale qui porte sur l'un d'eux est signalé, qu'il
  // soit encore hors des étapes ou rangé dans une étape « Modifications hors des étapes » (relecture de l'étape 9).
  const lieuxHors = new Set((hors ?? []).map((c) => `${c.fichier}|${c.chemin}`));
  for (const e of etapesActives(fiche)) {
    if (!e.horsOutillage) continue;
    const etats = etatsDeLEtape(dossierProjet, e, { catalogue });
    if (etats) for (const c of comparer(etats.avant, etats.apres)) lieuxHors.add(`${c.fichier}|${c.chemin}`);
  }
  if (pourExport) {
    finale = masquer(finale, projet, copie);
    if (hors) hors = masquer(hors, ecart.avant, copie);
    const m = masquerProposition({ lignes: [], introduites, corrigees }, projet, copie);
    ({ introduites, corrigees } = m);
  }
  const actives = new Set(etapesActives(fiche).map((e) => e.numero));
  const etapes = (fiche.etapes ?? []).map((e) => {
    let nombre = e.changements?.length ?? 0;
    // Page exportée : le compte d'une étape active est refait sur ses états gardés, sans les scénarios tenus à l'écart.
    if (pourExport && actives.has(e.numero)) {
      const etats = etatsDeLEtape(dossierProjet, e, { catalogue });
      if (etats) nombre = masquer(comparer(etats.avant, etats.apres), etats.avant, etats.apres).length;
    }
    return {
      numero: e.numero, precedente: e.precedente ?? null, proposition: e.proposition, source: e.source ?? null, demande: e.demande ?? null,
      date: e.date, statut: e.statut, changements: nombre, ...(e.changementsInconnus ? { changementsInconnus: true } : {}),
      ...(e.annulee ? { annulee: e.annulee } : {}),
      // Étape « Saisies directes » : le nombre de ses saisies, et sa clôture.
      ...(e.saisies ? { saisies: true, lignes: e.lignes ?? 0, ...(e.close ? { close: e.close } : {}) } : {}),
      ...(e.horsOutillage ? { horsOutillage: true } : {}),
      ...(e.reprise ? { reprise: true } : {}),
      // Appliquée d'office, défaite par une étape plus récente, ou étape qui en défait une autre.
      ...(e.office ? { office: e.office } : {}), ...(e.defaite ? { defaite: e.defaite } : {}), ...(e.annule ? { annule: e.annule } : {}),
    };
  });
  const erreurs = verifCopie.anomalies.filter((a) => a.gravite === 'erreur').length;
  const dites = (espace, liste) => anomaliesEnMots(espace, liste).map(({ gravite, code, fichier, chemin, message, lieu, technique }) => ({ gravite, code, fichier, chemin, message, lieu, ...(technique ? { technique } : {}) }));
  const L = { copie: libelles(lecteurEspace(copie)), projet: libelles(lecteurEspace(projet)) };
  return {
    brouillon: { id: fiche.id, nom: fiche.nom, ouvert: fiche.ouvert, etape: etapeCourante(fiche), propositions: fiche.propositions ?? [], revues: fiche.revues ?? [], annotations: fiche.annotations ?? [] },
    etapes,
    ...(pourExport ? {} : { contenu: contenuDeLApplication(projet, copie) }),
    changements: finale.map((c) => ({ ...changement(c), groupe: groupeDuChangement(c, copie, projet, L), ...(lieuxHors.has(`${c.fichier}|${c.chemin}`) ? { horsEtapes: true } : {}) })),
    horsEtapes: ecart ? { etape: ecart.etape, changements: hors ? hors.map(changement) : null } : null,
    controle: {
      valide: verifCopie.valide, erreurs, avertissements: verifCopie.anomalies.length - erreurs,
      introduites: dites(copie, introduites),
      corrigees: dites(projet, corrigees),
    },
  };
}
