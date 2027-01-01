// Accueil : ce qui manque à un projet neuf, la prochaine étape et ce qui a changé récemment. Calcul pur, testé sans page.
import { adresseDe } from '../../../../src/studio/adresses.js';
import { libelleOrigine } from '../../../../src/studio/interface.js';
import type { NomIcone } from '../atelier/Icone';
import type { Index, Projet, ProjetWeb } from '../api/types';
import { pluriel } from '../atelier/base';
import { attendUneDecision, enClair, statutDe } from './revue';

export interface EtapeDepart { cle: string; icone: NomIcone; titre: string; /** Ce qui manque, pour qui ne peut que lire. */ manque: string; detail: string; href: string; fait: boolean; compte: string }
/** Ce qu'il faut pour qu'une application s'ouvre et serve à quelqu'un, dans l'ordre. `projet.manques` vient du serveur. */
export function etapesDeDepart(projet: Projet, index: Index): EtapeDepart[] {
  const sans = (cle: string) => !(projet.manques ?? []).includes(cle);
  const fonctionnalites = index.modules.flatMap((m) => m.fonctionnalites ?? []);
  const objets = index.modules.reduce((n, m) => n + (m.entites?.length ?? 0), 0);
  const ecrans = fonctionnalites.reduce((n, f) => n + (f.ecrans?.length ?? 0), 0);
  const roles = index.rolesApplicatifs.length;
  return [
    { cle: 'module', icone: 'application', titre: 'Créer un module', manque: 'Aucun module', detail: 'Il réunit des objets, des fonctionnalités et des rôles qui vont ensemble.', href: '#/modele/application', fait: index.modules.length > 0, compte: pluriel(index.modules.length, 'module') },
    { cle: 'objet', icone: 'objets', titre: 'Créer un premier objet géré', manque: 'Aucun objet géré', detail: 'Ce que l\'on suit : une demande, un matériel, un dossier.', href: '#/modele/objets', fait: objets > 0, compte: pluriel(objets, 'objet') },
    { cle: 'fonctionnalite', icone: 'regles', titre: 'Créer une fonctionnalité', manque: 'Aucune fonctionnalité', detail: 'Ce que l\'application permet de faire ; elle porte les écrans et le cycle de vie.', href: '#/modele/regles', fait: fonctionnalites.length > 0, compte: pluriel(fonctionnalites.length, 'fonctionnalité') },
    { cle: 'ecran', icone: 'ecrans', titre: 'Créer un écran', manque: 'Aucun écran', detail: 'Une liste ou une fiche, à partir de l\'objet.', href: '#/modele/ecrans', fait: ecrans > 0, compte: pluriel(ecrans, 'écran') },
    { cle: 'droits', icone: 'droits', titre: 'Donner les droits', manque: 'Aucun rôle applicatif', detail: 'Un rôle applicatif réunit ce qu\'une personne peut voir et faire.', href: '#/modele/droits', fait: roles > 0, compte: pluriel(roles, 'rôle applicatif', 'rôles applicatifs') },
    { cle: 'menu', icone: 'menu', titre: 'Composer le menu', manque: 'Aucun menu', detail: 'Sans menu, personne n\'ouvre les écrans.', href: '#/modele/application', fait: sans('menu'), compte: 'le menu a ses entrées' },
    { cle: 'connexion', icone: 'verrou', titre: 'Dire qui se connecte', manque: 'Connexion non réglée', detail: 'L\'objet qui décrit les utilisateurs de l\'application.', href: '#/modele/application?onglet=connexion', fait: sans('connexion'), compte: 'la connexion est réglée' },
    { cle: 'personnes', icone: 'membres', titre: 'Ajouter une personne d\'essai', manque: 'Aucune personne d\'essai', detail: 'Elle ouvre l\'application quand vous l\'essayez.', href: '#/modele/essai', fait: sans('personnes'), compte: 'le jeu d\'essai a ses personnes' },
  ];
}

export interface Etape { cle: string; titre: string; raison: string; href: string; /** Bouton de l'étape. */ geste: string; /** Le geste écrit dans le projet : qui ne peut que lire n'a pas le bouton. */ ecrit?: boolean; /** Élément dont la page doit dire la suite en arrivant. */ suivre?: any }
interface Lu { projet: Projet; index: Index; scenarios: { module: string; fonctionnalite: string; nom: string; label: string; etat: string }[]; propositions: any[]; web: ProjetWeb | null; lecture: boolean; /** Éléments à qui il manque le nécessaire pour servir (src/studio/suites.js). */ restes?: { element: any; titre: string; detail: string }[] }

/** Tout ce qui attend quelqu'un, dans l'ordre où le faire ; le premier est la « Prochaine étape » de l'accueil. */
export function aFaire({ projet, index, scenarios, propositions, web, lecture, restes = [] }: Lu): Etape[] {
  const manque = etapesDeDepart(projet, index).find((e) => !e.fait);
  const { erreurs } = projet.validation;
  const rouges = scenarios.filter((s) => s.etat === 'rouge');
  const attente = propositions.filter(attendUneDecision);
  const { brouillon, bon, besoin } = projet;
  const b = bon?.id && !bon.enCours ? bon : null;
  const publie = !web || Boolean(web.version);
  const r: (Etape | false | null | undefined)[] = [
    manque && { cle: `depart-${manque.cle}`, titre: lecture ? manque.manque : manque.titre, raison: manque.detail, href: manque.href, geste: manque.titre, ecrit: true },
    erreurs > 0 && { cle: 'anomalies', titre: lecture ? `${pluriel(erreurs, 'erreur')} à corriger` : `Corriger ${pluriel(erreurs, 'erreur')}`, raison: `L'application ne peut être ni essayée ni publiée tant qu'il en reste.`, href: '#/anomalies?gravite=erreur', geste: erreurs > 1 ? 'Voir les erreurs' : 'Voir l\'erreur' },
    !manque && restes.length > 0 && { cle: 'suites', titre: `Finir « ${restes[0]!.titre} »`, raison: `${restes[0]!.detail}${restes.length > 1 ? ` ${pluriel(restes.length - 1, 'autre élément attend', 'autres éléments attendent')} aussi.` : ''}`, href: adresseDe(restes[0]!.element)!, geste: 'Finir', ecrit: true, suivre: restes[0]!.element },
    rouges.length > 0 && { cle: 'scenarios', titre: `${pluriel(rouges.length, 'scénario')} en échec`, raison: `« ${rouges[0]!.label} »${rouges.length > 1 ? ` et ${pluriel(rouges.length - 1, 'autre')}` : ''} : l'application ne fait plus ce qui est attendu.`, href: rouges.length > 1 ? '#/modele/scenarios' : `#/modele/scenarios/${rouges[0]!.module}/${rouges[0]!.fonctionnalite}/${rouges[0]!.nom}`, geste: rouges.length > 1 ? 'Voir les scénarios' : 'Voir où il échoue' },
    attente.length > 0 && { cle: 'propositions', titre: attente.length > 1 ? `${attente.length} propositions à relire` : `Relire « ${attente[0].demande ?? attente[0].id} »`, raison: [libelleOrigine(attente[0].source, attente[0].acteur), attente[0].aTrancher ? `${pluriel(attente[0].aTrancher, 'point')} à regarder de près` : null, attente[0].introduites ? pluriel(attente[0].introduites, 'anomalie introduite', 'anomalies introduites') : null].filter(Boolean).join(', '), href: attente.length > 1 ? '#/propositions' : `#/propositions/${attente[0].id}`, geste: 'Relire' },
    brouillon && (web?.demande && web.droit === 'responsable'
      ? { cle: 'brouillon', titre: `${web.demande.par.nom} demande la publication`, raison: `« ${web.demande.phrase} »`, href: '#/publier', geste: 'Relire et publier', ecrit: true }
      : web?.demande ? { cle: 'brouillon', titre: 'La publication est demandée', raison: `« ${web.demande.phrase} », par ${web.demande.par.nom}. Un responsable du projet la relira.`, href: '#/brouillon', geste: 'Voir le brouillon' }
        : { cle: 'brouillon', titre: lecture ? 'Un brouillon est en cours' : web?.droit === 'concepteur' ? 'Demander la publication du brouillon' : 'Relire et publier le brouillon', raison: `${pluriel(brouillon.etapes ?? 0, 'étape')} depuis l'ouverture : le projet ne change qu'une fois le brouillon publié.`, href: '#/brouillon/revue', geste: 'Relire le brouillon' }),
    // Au-delà de ce qui presse : ce que l'application attend avant de servir.
    besoin?.aConfirmer ? { cle: 'besoin', titre: `${pluriel(besoin.aConfirmer, 'hypothèse')} à confirmer`, raison: 'Ce qui a été supposé en décrivant l\'application : à confirmer ou à rejeter.', href: '#/besoin', geste: 'Voir les hypothèses' } : null,
    bon?.enCours ? { cle: 'bon', titre: 'Vérification en cours', raison: 'Le bon de livraison se prépare. Vous pouvez continuer à travailler.', href: '#/bon', geste: 'Suivre' }
      : b?.conforme && !b.perime && b.lues < b.total ? { cle: 'bon', titre: `${pluriel(b.total - b.lues, 'réserve')} à lire`, raison: 'La signature du bon de livraison attend cette lecture.', href: '#/bon', geste: 'Lire le bon' }
        : b && !b.conforme && !b.perime ? { cle: 'bon', titre: 'La vérification a échoué', raison: 'Le bon de livraison dit ce qui ne va pas.', href: '#/bon', geste: 'Voir ce qui a échoué' }
          : !manque && !erreurs && publie && !brouillon && (!b || b.perime) ? { cle: 'bon', titre: lecture ? 'L\'application n\'est pas vérifiée' : 'Vérifier l\'application entière', raison: b ? 'Le modèle a changé depuis le dernier bon de livraison.' : 'Le bon de livraison dit ce qui est prouvé, et ce qui reste à accepter.', href: '#/bon', geste: 'Aller au bon de livraison', ecrit: true } : null,
  ];
  return r.filter(Boolean) as Etape[];
}

export interface Fait { cle: string; quand: string; titre: string; qui: string; href: string }
interface Sources { propositions: any[]; brouillon: any; versions: any[]; bon: any; web: boolean }
const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Derniers faits du projet, du plus récent au plus ancien : propositions, étapes du brouillon, publications, bon. */
export function recents({ propositions, brouillon, versions, bon, web }: Sources, combien = 6): Fait[] {
  // Sans compte, le studio local ne sait pas qui agit : il le tait plutôt que de le deviner.
  const par = (a?: { nom: string } | null, defaut = '') => (a?.nom ? `Par ${a.nom}` : defaut);
  const faits: Fait[] = propositions.map((p) => ({ cle: `p-${p.id}`, quand: p.date, titre: p.demande ?? `Proposition ${p.id}`, qui: `${libelleOrigine(p.source, p.acteur)}, ${statutDe(p).texte.toLowerCase()}`, href: `#/propositions/${p.id}` }));
  for (const e of (brouillon?.etapes ?? []).filter((x: any) => x.statut !== 'annulée')) {
    if (e.proposition) continue; // déjà dite par sa proposition
    const n = e.changements?.length ?? 0;
    const saisies = (brouillon.saisies?.lignes ?? []).filter((l: any) => l.etape === e.numero && l.statut !== 'annulée');
    const titre = e.reprise ? e.demande : e.saisies ? pluriel(saisies.length || n, 'saisie') : n === 1 ? enClair(e.changements[0]) : `${pluriel(n, 'modification')} hors du studio`;
    faits.push({ cle: `e-${e.numero}`, quand: saisies.at(-1)?.date ?? e.date, titre, qui: par(e.acteur, 'Dans le brouillon'), href: '#/brouillon' });
  }
  if (web) for (const v of versions) faits.push({ cle: `v-${v.id}`, quand: v.date, titre: `Version publiée : ${v.phrase}`, qui: par(v.par), href: '#/versions' });
  else for (const b of brouillon?.historique ?? []) faits.push({ cle: `b-${b.id}`, quand: b.ferme, titre: `${b.nom}, ${b.statut}`, qui: `${pluriel(b.changements?.length ?? 0, 'changement')}`, href: '#/brouillon' });
  if (bon?.id) faits.push({ cle: 'bon', quand: bon.date, titre: `Bon de livraison : ${bon.verdict}`, qui: bon.perime ? 'Périmé depuis' : '', href: '#/bon' });
  return faits.filter((f) => f.quand).map((f) => ({ ...f, titre: majuscule(f.titre) })).sort((a, b) => b.quand.localeCompare(a.quand)).slice(0, combien);
}

// ---- Carte du projet ---------------------------------------------------------------------------------------------

export interface ModuleCarte { id: string; module: string; label: string; description?: string; voisin?: boolean; version?: string; objets?: number; fonctionnalites?: number; ecrans?: number }
export interface Dependance { id: string; source: string; cible: string; usages: { relations: string[]; messages: string[] } }
export interface Carte { noeuds: ModuleCarte[]; liens: Dependance[] }
/** Par où un module se sert d'un autre : « 3 relations, 1 message ». */
export const usagesEnMots = ({ usages: { relations, messages } }: Dependance): string => [relations.length ? pluriel(relations.length, 'relation') : null, messages.length ? pluriel(messages.length, 'message') : null].filter(Boolean).join(', ');
export const adresseDuModule = (n: ModuleCarte) => (n.voisin ? '#/modele/application' : `#/modele/objets/${n.module}`);
