// Les vues et ce qu'elles ajoutent au cadre (panneaux, actions de la recherche).
import { inscrireVue } from '../App';
import { inscrirePanneau } from '../cadre/Panneau';
import { inscrireActions } from '../cadre/Palette';
import { aller, parentDe, route } from '../cadre/route';
import { clientRequetes, CLES, ficheConnue } from '../api/requetes';
import type { Index } from '../api/types';
import { fenetre as fenetreApplication } from './application/commun';
import { adresseNouveau } from './automatismes/commun';
import { fenetre as fenetreCycles } from './cycles/commun';
import { fenetre as fenetreDocuments } from './documents/commun';
import { fenetre as fenetreDroits } from './droits/commun';
import { fenetre as fenetreEcrans } from './ecrans/commun';
import { fenetre } from './objets/commun';
import { adresseGenerer } from './objets/Invitation';
import { fenetre as fenetreParametres } from './parametres/commun';
import { fenetre as fenetreReprises } from './reprises/commun';
import { fenetre as fenetreRegles } from './regles/commun';
import { confierALAssistant } from '../metier/assistant';
import { adresseNouveau as adresseScenario } from '../metier/scenarios';
import { creerUneRegle } from '../metier/LienCreerRegle';

// ---- Objets gérés (lot S2) ----------------------------------------------------------------------------------------
inscrireVue('objets', () => import('./objets/index'));
const panneaux = () => import('./objets/Panneaux');
inscrirePanneau('entite', () => panneaux().then((m) => ({ default: m.PanneauObjet })), { paresseux: true });
inscrirePanneau('membre', () => panneaux().then((m) => ({ default: m.PanneauMembre })), { paresseux: true });
inscrirePanneau('enumeration', () => panneaux().then((m) => ({ default: m.PanneauListe })), { paresseux: true });
inscrireActions({
  libelle: 'Créer un objet', mots: 'entité nouveau nouvelle', icone: 'plus', ecrit: true,
  faire: () => {
    const r = route.lire();
    const module = r.element?.module ?? clientRequetes.getQueryData<Index>(CLES.index)?.modules[0]?.nom;
    if (!module) { aller('#/modele/application'); return; }
    if (r.vue !== 'objets') aller(`#/modele/objets/${module}`);
    fenetre.poser({ sorte: 'objet', module });
  },
});

const depuisLExistant = (source: string) => () => { const module = moduleOuvert(); aller(module ? `#/modele/objets/${module}?depuis=${source}` : '#/modele/application'); };
inscrireActions(
  { libelle: 'Créer un objet depuis un tableau', mots: 'excel csv tableur coller importer colonnes', icone: 'liste', ecrit: true, faire: depuisLExistant('tableau') },
  {
    libelle: 'Générer depuis un objet', mots: 'écrans menu cycle droits modèle fiche liste automatique', icone: 'ecrans', ecrit: true,
    faire: () => { const r = route.lire(); const e = [r.panneau, r.element].find((x) => x?.sorte === 'entite'); const module = moduleOuvert(); if (e) aller(adresseGenerer(e.module!, e.nom!)); else aller(module ? `#/modele/objets/${module}` : '#/modele/application'); },
  },
  { libelle: 'Créer un objet depuis un formulaire PDF', mots: 'champs importer document', icone: 'documents', ecrit: true, faire: depuisLExistant('formulaire') },
);

// ---- Cycles de vie (lot S3) ---------------------------------------------------------------------------------------
inscrireVue('cycles', () => import('./cycles/index'));
const panneauxCycle = () => import('./cycles/Panneaux');
inscrirePanneau('etat', () => panneauxCycle().then((m) => ({ default: m.PanneauEtat })), { paresseux: true });
inscrirePanneau('transition', () => panneauxCycle().then((m) => ({ default: m.PanneauTransition })), { paresseux: true });
inscrirePanneau('circuit', () => panneauxCycle().then((m) => ({ default: m.PanneauCircuit })), { paresseux: true });
inscrirePanneau('etape', () => panneauxCycle().then((m) => ({ default: m.PanneauEtape })), { paresseux: true });
inscrireActions({
  libelle: 'Créer un cycle de vie', mots: 'workflow état transition nouveau', icone: 'cycles', ecrit: true,
  faire: () => {
    const r = route.lire();
    const module = r.element?.module ?? clientRequetes.getQueryData<Index>(CLES.index)?.modules[0]?.nom;
    if (!module) { aller('#/modele/application'); return; }
    if (r.vue !== 'cycles') aller('#/modele/cycles');
    fenetreCycles.poser({ sorte: 'cycle', module });
  },
});

inscrireActions({ libelle: 'Voir les modèles de cycle de vie', mots: 'template organisation réutiliser workflow', icone: 'cycles', faire: () => aller('#/modele/cycles?vue=modeles') });

// ---- Écrans, fonctionnalités et règles (lot S4) -------------------------------------------------------------------
const moduleOuvert = () => route.lire().element?.module ?? clientRequetes.getQueryData<Index>(CLES.index)?.modules[0]?.nom;
inscrireVue('ecrans', () => import('./ecrans/index'));
inscrirePanneau('ecran', () => import('./ecrans/Fiche').then((m) => ({ default: m.PanneauEcran })), { paresseux: true });
inscrireVue('regles', () => import('./regles/index'));
inscrirePanneau('regle', () => import('./regles/Regle').then((m) => ({ default: m.PanneauRegle })), { paresseux: true });
inscrireActions({
  libelle: 'Créer un écran', mots: 'page formulaire liste tableau de bord nouveau', icone: 'plus', ecrit: true,
  faire: () => { if (route.lire().vue !== 'ecrans') aller('#/modele/ecrans'); fenetreEcrans.poser({ sorte: 'creer', module: moduleOuvert() }); },
}, {
  libelle: 'Créer une fonctionnalité', mots: 'nouvelle', icone: 'plus', ecrit: true,
  faire: () => { const module = moduleOuvert(); if (!module) { aller('#/modele/application'); return; } if (route.lire().vue !== 'regles') aller('#/modele/regles'); fenetreRegles.poser({ sorte: 'fonctionnalite', module }); },
}, {
  libelle: 'Créer une règle', mots: 'condition contrôle nouvelle', icone: 'plus', ecrit: true,
  faire: () => {
    const { element } = route.lire();
    const module = moduleOuvert();
    if (!module) { aller('#/modele/application'); return; }
    const fonctionnalite = element?.sorte === 'fonctionnalite' ? element.nom : element?.fonctionnalite;
    creerUneRegle({ module, fonctionnalite, element: fonctionnalite ? { sorte: 'fonctionnalite', module, nom: fonctionnalite } : { sorte: 'module', module } });
  },
});

// ---- Droits et cadre du modèle (lot S5) ---------------------------------------------------------------------------
inscrireVue('droits', () => import('./droits/index'));
inscrirePanneau('role', () => import('./droits/Role').then((m) => ({ default: m.PanneauRole })), { paresseux: true });
inscrirePanneau('acces', () => import('./droits/Acces').then((m) => ({ default: m.PanneauAcces })), { paresseux: true });
inscrirePanneau('ouverture', () => import('./droits/Acces').then((m) => ({ default: m.PanneauOuverture })), { paresseux: true });
inscrireVue('parametres', () => import('./parametres/index'));
inscrirePanneau('parametre', () => import('./parametres/index').then((m) => ({ default: m.PanneauParametre })), { paresseux: true });
inscrireVue('structures', () => import('./structures/index'));
inscrirePanneau('structure', () => import('./structures/index').then((m) => ({ default: m.PanneauStructure })), { paresseux: true });
inscrireVue('application', () => import('./application/index'));
/** Ouvre la page d'un module, puis sa fenêtre de création ; sans module, la page où en créer un. */
const dansUnModule = (vue: string, faire: (module: string) => void) => () => { const module = moduleOuvert(); if (!module) { aller('#/modele/application'); return; } if (route.lire().vue !== vue) aller(`#/modele/${vue}`); faire(module); };
inscrireActions(
  { libelle: 'Expliquer un droit', mots: 'pourquoi qui peut accès refus permission', icone: 'droits', faire: () => aller('#/modele/droits/@expliquer') },
  { libelle: 'Créer un rôle', mots: 'droit accès nouveau profil', icone: 'plus', ecrit: true, faire: dansUnModule('droits', (module) => fenetreDroits.poser({ sorte: 'role', module })) },
  { libelle: 'Ajouter un paramètre', mots: 'seuil délai valeur réglage nouveau', icone: 'plus', ecrit: true, faire: dansUnModule('parametres', (module) => fenetreParametres.poser({ module })) },
  { libelle: 'Créer un module', mots: 'nouveau application', icone: 'plus', ecrit: true, faire: () => { if (route.lire().vue !== 'application') aller('#/modele/application'); fenetreApplication.poser({ sorte: 'module' }); } },
);

// ---- Automatismes, documents, reprises (lot S6) -------------------------------------------------------------------
inscrireVue('automatismes', () => import('./automatismes/index'));
const panneauxAutomatismes = () => import('./automatismes/Fiche');
inscrirePanneau('automatisme', () => panneauxAutomatismes().then((m) => ({ default: m.PanneauAutomatisme })), { paresseux: true });
inscrirePanneau('reaction', () => panneauxAutomatismes().then((m) => ({ default: m.PanneauReaction })), { paresseux: true });
inscrirePanneau('evenement', () => panneauxAutomatismes().then((m) => ({ default: m.PanneauEvenement })), { paresseux: true });
inscrireActions({ libelle: 'Ajouter un automatisme', mots: 'traitement planifié service externe numéro message relance nouveau', icone: 'plus', ecrit: true, faire: () => { const module = moduleOuvert(); aller(module ? adresseNouveau(module) : '#/modele/application'); } });
inscrireVue('documents', () => import('./documents/index'));
inscrirePanneau('document', () => import('./documents/Fiche').then((m) => ({ default: m.PanneauDocument })), { paresseux: true });
inscrireVue('reprises', () => import('./reprises/index'));
inscrirePanneau('reprise', () => import('./reprises/Fiche').then((m) => ({ default: m.PanneauReprise })), { paresseux: true });
inscrireActions(
  { libelle: 'Ajouter un document', mots: 'pdf gabarit bon attestation reçu nouveau', icone: 'documents', ecrit: true, faire: dansUnModule('documents', (module) => fenetreDocuments.poser({ sorte: 'creer', module })) },
  { libelle: 'Ajouter une reprise de données', mots: 'import csv excel ancien outil fichier nouvelle', icone: 'reprises', ecrit: true, faire: dansUnModule('reprises', (module) => fenetreReprises.poser({ sorte: 'creer', module })) },
);

// ---- Besoin, scénarios, jeu d'essai, anomalies (lot S7) ------------------------------------------------------------
inscrireVue('besoin', () => import('./besoin/index'));
inscrireVue('scenarios', () => import('./scenarios/index'));
inscrireVue('essai', () => import('./essai/index'));
inscrireVue('anomalies', () => import('./anomalies/index'));
inscrireActions(
  { libelle: 'Écrire un scénario', mots: 'cas test vérifier nouveau créer', icone: 'scenarios', ecrit: true, faire: () => { const { element } = route.lire(); const f = element?.sorte === 'fonctionnalite' ? element.nom : element?.fonctionnalite; aller(element?.module && f ? adresseScenario(element.module, f) : '#/modele/scenarios'); } },
  { libelle: 'Jouer tous les scénarios', mots: 'rejouer tester vérifier', icone: 'jouer', faire: () => { aller('#/modele/scenarios'); void import('./scenarios/commun').then((m) => m.jouer(m.TOUS)); } },
);

// ---- Assistant, propositions, brouillon, versions (lot S8) ---------------------------------------------------------
inscrireVue('assistant', () => import('./assistant/index'));
inscrireVue('propositions', () => import('./changements/Propositions'));
inscrireVue('revue', () => import('./changements/Revue'));
inscrireVue('nouvelle', () => import('./changements/Nouvelle'));
inscrireVue('brouillon', () => import('./changements/Brouillon'));
inscrireVue('relecture', () => import('./changements/Relecture'));
inscrireVue('publier', () => import('./changements/Publier'));
inscrireVue('versions', () => import('./changements/Versions'));
inscrireActions(
  { libelle: 'Écrire à l\'assistant', mots: 'demander proposer question discuter ia', icone: 'assistant', assistant: true, faire: () => { const e = route.lire().panneau ?? route.lire().element; const label = e && ficheConnue(e)?.label; confierALAssistant(e && label && !parentDe(e) ? { cible: { element: e, libelle: label }, suite: false } : {}); } },
  { libelle: 'Relire le brouillon', mots: 'publier changements différence', icone: 'changements', faire: () => aller('#/brouillon/revue') },
);

// ---- Accueil, livraison, membres (lot S9) --------------------------------------------------------------------------
inscrireVue('accueil', () => import('./accueil/index'));
inscrireVue('bon', () => import('./livraison/Bon'));
const miseEnService = () => import('./livraison/MiseEnService');
inscrireVue('livrees', miseEnService);
inscrireVue('effet', miseEnService);
inscrireVue('dossier', () => import('./livraison/Dossier'));
inscrireVue('membres', () => import('./membres/index'));
inscrireActions(
  { libelle: 'Lire le bon de livraison', mots: 'vérifier signer réserves fabriquer contrôle', icone: 'livraison', faire: () => aller('#/bon') },
  { libelle: 'Mettre en service', mots: 'livrer version installer télécharger fabriquer données', icone: 'livraison', faire: () => aller('#/livrees') },
  { libelle: 'Imprimer le dossier de l\'application', mots: 'pdf valider validation papier signature enregistrer', icone: 'documents', faire: () => aller('#/dossier') },
);
