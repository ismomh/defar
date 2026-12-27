// Studio defar : vues dessinées avec les composants wf à partir de l'API du studio (src/studio/serveur.js).
// Point d'entrée du client, module ES chargé tel quel par la page, sans dépendance ni construction (décision 7 de
// docs/conception-studio-echelle.md) : un module par vue (vue-*.js), plus le cadre (cadre.js), l'appel à l'API
// (api.js), le flux (flux.js), l'état (etat.js), le dessin (dessin.js), les actions (actions.js), le commun du groupe
// « Modèle » (modele.js) et la recherche (recherche.js). Les règles
// d'interface (menu, lignes à trancher, confirmation d'un retour en arrière) sont dans ../interface.js.
// Ici : écoute des événements de la page (clics, choix, saisies, ancre) et premier chargement.
import { agir } from './actions.js';
import { brancherLesClics } from './clics.js';
import { nommerReperes } from './cadre.js';
import { echapper, estEtroit, etroit, telephone } from './commun.js';
import { premierAvis } from './contexte.js';
import { charger, dessiner, naviguer, preparer } from './dessin.js';
import { ecrirePersonaDansLAdresse, etat, racine, route } from './etat.js';
import { ouvrirFlux, saisieEnCours } from './flux.js';
import { filtrerColonne } from './modele.js';
import { passerAuNouveau } from './passage.js';
import { choisirPremierePersona, filtrerPersonas } from './personne.js';
import { quitterLaPage } from './publication.js';
import { fermerRecherche } from './recherche.js';
import { demarrerSeance } from './seance.js';
import { apresLesSaisies, filtrerChoix, lireChamp, rechargerFormulaire, saisirChamp } from './saisie.js';
import { chercherALier } from './surfaces-besoin.js';
import { adresseAnomalies, optionsFiltres } from './vue-anomalies.js';
import { changerMode } from './vue-assistant.js';
import { deplier } from './vue-besoin.js';
import { choisirDansLaQuestion } from './vue-explication.js';
import { marquerReserve, retenirSignataire } from './vue-bon.js';
import { agirPlan, clavierDuPlan, cliquerRendu, glisserPlan } from './surfaces-ecrans.js';
import { chargerApercuModele } from './vue-ecrans.js';
import { agirCreation, changerCreation, choisirForme, montrerEcranCree } from './vue-creation-ecran.js';
import { choisirDansLApercu, retenirNom } from './vue-documents.js';
import { choisirFichierDEssai, filtrerCompteRendu } from './vue-reprises.js';
import { deplierElementRelecture } from './vue-relecture.js';
import { choisirReponse, remplirOngletEffet, saisirValeur } from './effet-donnees.js';
import { basculerHistorique, choisirScenarioHistorique } from './historique-apercu.js';
import { chargerApercu, decider, noterDepli, ongletModele, redessinerApercu, remplirOngletModele } from './vue-revue.js';
import { agirAutomatisme, choisirDateEssai, choisirModuleAutomatisme, montrerReponse } from './vue-automatismes.js';
import { apercevoirFormat } from './surfaces-automatismes.js';

document.addEventListener('click', (ev) => {
  // L'aperçu se regarde : aucun lien n'y mène nulle part (le serveur les retire déjà).
  if (ev.target.closest('[data-apercu] .studio-fenetre a, [data-apercu] .studio-fenetre [href]')) { ev.preventDefault(); return; }
  // Le rendu d'un écran du modèle : un clic choisit un composant, il ne navigue pas.
  if (cliquerRendu(ev)) { ev.preventDefault(); return; }
  const voir = ev.target.closest('button[data-deplier]');
  if (voir) { deplier(voir); return; }
  if (ev.target.closest('a[data-ligne-objet]')) etat.focusFiche = true;
  // Groupe de la colonne d'objet ouvert ou fermé par l'analyste : gardé pour la vue (le clic précède le basculement).
  const resume = ev.target.closest('wf-accordion[data-groupe] > details > summary');
  if (resume) {
    const vue = resume.closest('[data-colonne]')?.dataset.colonne;
    const groupe = resume.closest('wf-accordion').dataset.groupe;
    if (vue) {
      const ouverts = (etat.groupesOuverts[vue] ??= new Set());
      if (resume.parentElement.open) ouverts.delete(groupe); else ouverts.add(groupe);
    }
  }
  const cible = ev.target.closest('[data-action]');
  if (!cible || cible.hasAttribute('disabled')) return;
  ev.preventDefault();
  if (cible.dataset.action.startsWith('creation-')) { agirCreation(cible.dataset.action, cible); return; }
  if (cible.dataset.action.startsWith('plan-')) { agirPlan(cible.dataset.action, cible); return; }
  if (cible.dataset.action.startsWith('automatisme-')) { agirAutomatisme(cible.dataset.action, cible); return; }
  agir(cible.dataset.action, cible);
});
brancherLesClics(agir);
for (const type of ['dragstart', 'dragover', 'drop', 'dragend']) document.addEventListener(type, glisserPlan);
document.addEventListener('wf-change', (ev) => {
  if (ev.target.closest('wf-segmented[data-creation-montre]')) { montrerEcranCree(ev.detail.index); return; }
  const seg = ev.target.closest('wf-segmented[data-decision]');
  if (seg) { decider(Number(seg.dataset.decision), ev.detail.index === 0 ? 'garder' : 'ecarter'); return; }
  if (ev.target.closest('wf-segmented[data-conv-mode]')) { etat.conv.suite = ev.detail.index === 1; return; }
  if (ev.target.closest('wf-segmented[data-conv-mode-ia]')) { changerMode(ev.detail.index); return; }
  if (ev.target.closest('wf-segmented[data-reprise-onglet]')) { filtrerCompteRendu({ indiceOnglet: ev.detail.index }); return; }
  if (ev.target.closest('wf-segmented[data-reponse-service]')) { montrerReponse(ev.detail.index); return; }
  const onglets = ev.target.closest('wf-tabs[data-onglets]');
  if (onglets) {
    etat.onglets[onglets.dataset.onglets] = ev.detail.index;
    // L'onglet « Modèle » de la revue se dessine quand on l'ouvre.
    if (onglets.dataset.onglets === 'revue' && ev.detail.index === ongletModele()) remplirOngletModele();
    if (onglets.dataset.onglets === 'revue' && ev.detail.index === 2) remplirOngletEffet();
  }
});
// Revue : un écran touché indirectement se rend quand on le déplie (« toggle » ne remonte pas : capture).
document.addEventListener('toggle', (ev) => {
  if (ev.target instanceof HTMLDetailsElement && ev.target.matches('[data-ecran-indirect], [data-groupe-indirect]')) noterDepli(ev.target);
  // Relecture d'un brouillon : un élément de la différence se dessine quand on le déplie.
  if (ev.target instanceof HTMLDetailsElement && ev.target.matches('[data-groupe-element]')) deplierElementRelecture(ev.target);
  if (ev.target instanceof HTMLDetailsElement && ev.target.matches('[data-menu-actions][open]')) placerMenu(ev.target);
  // Aperçu : le panneau d'historique d'un enregistrement joue son scénario quand on le déplie.
  if (ev.target instanceof HTMLDetailsElement && ev.target.matches('[data-historique-apercu]')) basculerHistorique(ev.target);
}, true);
// Menu d'actions : la liste s'ouvre vers la droite du bouton, ou vers sa gauche si elle sortirait de la colonne ou de
// la fenêtre de ce côté (relecture de l'étape 9 du chantier 13, remarque 1).
function placerMenu(menu) {
  menu.classList.remove('est-a-droite');
  const liste = menu.querySelector('.studio-menu-liste');
  if (!liste) return;
  const colonne = menu.closest('main, .wf-layout-main') ?? document.documentElement;
  const limite = Math.min(colonne.getBoundingClientRect().right, document.documentElement.clientWidth - 16);
  if (liste.getBoundingClientRect().right > limite) menu.classList.add('est-a-droite');
}
// Menu latéral : sur un écran étroit, l'état déplié est gardé pour la session (pas dans la mémoire du grand écran).
document.addEventListener('wf-toggle', (ev) => {
  if (estEtroit()) etat.menuEtroitDeplie = !ev.detail.collapsed;
  requestAnimationFrame(nommerReperes);
});
// Téléphone : le menu déplié passe par-dessus le contenu ; il se referme par Échap (focus rendu au bouton de
// repli) ou par un toucher à côté (avalé : il ne déclenche rien sous le menu).
const menuEtroitOuvert = () => (telephone?.matches ? racine.querySelector('wf-sidebar[collapsible]:has(> .wf-sidebar:not(.is-collapsed))') : null);
const fermerMenuEtroit = (menuOuvert) => {
  if (window.WF?.toggleSidebar) window.WF.toggleSidebar(menuOuvert, true);
  menuOuvert.querySelector('.wf-sidebar-toggle')?.focus();
};
document.addEventListener('keydown', (ev) => {
  if (clavierDuPlan(ev)) return;
  // Entrée dans « Chercher une personne » : la première personne qui correspond devient le persona montré.
  const cherche = ev.key === 'Enter' ? ev.target.closest?.('wf-input[data-cherche-persona]') : null;
  if (cherche && choisirPremierePersona(cherche)) { ev.preventDefault(); return; }
  // Échap dans une confirmation : elle est annulée, rien n'est écrit ; dans un menu d'actions : il se referme.
  if (ev.key === 'Escape' && !ev.defaultPrevented && ev.target.closest?.('[data-confirmation]')) { ev.preventDefault(); agir('confirmation-annuler', ev.target.closest('[data-confirmation]').querySelector('[data-action="confirmation-annuler"]') ?? ev.target); return; }
  const menuOuvert = ev.key === 'Escape' && !ev.defaultPrevented ? ev.target.closest?.('details[data-menu-actions][open]') : null;
  if (menuOuvert) { ev.preventDefault(); menuOuvert.removeAttribute('open'); menuOuvert.querySelector('summary')?.focus(); return; }
  const m = ev.key === 'Escape' && !ev.defaultPrevented ? menuEtroitOuvert() : null;
  if (m) { ev.preventDefault(); fermerMenuEtroit(m); return; }
  // Ctrl ou Cmd+Z (et Maj pour refaire) : la dernière saisie de l'étape « Saisies directes » en cours, hors d'un champ
  // seulement (section 10 du chantier 13) ; le bouton de la page, s'il est offert, fait le geste.
  if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && (ev.key === 'z' || ev.key === 'Z') && !ev.defaultPrevented && !saisieEnCours()) {
    const bouton = racine.querySelector(`wf-button[data-action="${ev.shiftKey ? 'refaire-saisie' : 'annuler-saisie'}"]:not([disabled])`);
    if (bouton) { ev.preventDefault(); agir(bouton.dataset.action, bouton); }
  }
});
document.addEventListener('click', (ev) => {
  const m = menuEtroitOuvert();
  if (!m || m.contains(ev.target)) return;
  ev.preventDefault();
  ev.stopPropagation();
  fermerMenuEtroit(m);
}, true);
etroit?.addEventListener?.('change', () => { etat.menuEtroitDeplie = false; if (etat.projet && !saisieEnCours()) dessiner(); });
const enAttenteDeSortie = new WeakSet(); // champs de date modifiés, encore actifs
document.addEventListener('change', (ev) => {
  // Page « Créer un écran » : chaque choix est préparé, rien n'est écrit.
  if (ev.target.matches('[data-creation-forme]')) { choisirForme(ev.target.value); return; }
  const creation = ev.target.closest('[data-creation-ecran] [data-cle-champ]');
  if (creation) { changerCreation(creation); return; }
  if (ev.target.closest('wf-select[data-module-automatisme]')) { choisirModuleAutomatisme(ev.target.selectedIndex); return; }
  if (ev.target.closest('[data-date-essai]')) { choisirDateEssai(ev.target.value); return; }
  // Surfaces de saisie (chantier 13) : un champ simple s'enregistre à sa sortie ; la sorte d'une contrainte à ajouter
  // montre ses champs.
  const sorteContrainte = ev.target.closest('[data-formulaire-contrainte] [data-nom="regle"]');
  if (sorteContrainte) {
    etat.regleContrainte = lireChamp(sorteContrainte).valeur ?? 'after';
    dessiner();
    document.querySelector('[data-formulaire-contrainte] [data-nom="regle"] select')?.focus();
    return;
  }
  // Un champ qui change les autres champs de son formulaire (sorte d'une règle, objet, champ comparé) : le formulaire
  // est redessiné, ses valeurs gardées.
  const recharge = ev.target.closest('[data-formulaire] [data-recharger][data-cle-champ]');
  if (recharge) { rechargerFormulaire(recharge); return; }
  const champSaisi = ev.target.closest('[data-saisie][data-cle-champ]');
  if (champSaisi) {
    // Une date tapée au clavier passe par des valeurs intermédiaires (année 0002, puis 0020…) : elle ne s'enregistre
    // qu'à la sortie du champ.
    if (['date', 'time', 'datetime-local'].includes(ev.target.type) && document.activeElement === ev.target) {
      if (!enAttenteDeSortie.has(ev.target)) {
        enAttenteDeSortie.add(ev.target);
        ev.target.addEventListener('blur', () => { enAttenteDeSortie.delete(ev.target); saisirChamp(champSaisi); }, { once: true });
      }
      return;
    }
    saisirChamp(champSaisi);
    return;
  }
  if (ev.target.matches('[data-maj-choix]')) { choisirReponse(ev.target.dataset.majChoix, ev.target.value); return; }
  if (ev.target.matches('select[data-maj-valeur]')) { saisirValeur(ev.target.dataset.majValeur, ev.target.value); return; }
  const filtreAnomalies = ev.target.closest('wf-select[data-filtre-anomalies]');
  if (filtreAnomalies) {
    const r = route();
    const cle = filtreAnomalies.dataset.filtreAnomalies;
    const valeur = optionsFiltres(r.filtres)[cle]?.[ev.target.selectedIndex]?.[0] ?? null;
    const filtres = { ...r.filtres, [cle]: valeur, ...(cle === 'module' ? { fonctionnalite: null } : {}) };
    location.hash = adresseAnomalies(filtres);
    return;
  }
  // « Expliquer un droit » : un choix de la question change l'adresse, donc la réponse.
  const choixExplication = ev.target.closest('wf-select[data-explication-choix]');
  if (choixExplication) { choisirDansLaQuestion(choixExplication.dataset.explicationChoix, ev.target.selectedIndex); return; }
  const personneStructures = ev.target.closest('wf-select[data-personne-structures]');
  if (personneStructures) {
    const id = personneStructures.dataset.ids.split(' ')[ev.target.selectedIndex];
    if (id && id !== etat.personneChoisie) { etat.personneChoisie = id; dessiner(); }
    return;
  }
  // Panneau d'historique de l'aperçu : un autre scénario.
  const scenarioHistorique = ev.target.closest('wf-select[data-historique-scenario]');
  if (scenarioHistorique) { choisirScenarioHistorique(scenarioHistorique, ev.target.selectedIndex); return; }
  // Aperçu d'un document : scénario ou persona choisi (vue « Documents »).
  const choixDocument = ev.target.closest('wf-select[data-document-choix]');
  if (choixDocument) { choisirDansLApercu(choixDocument.dataset.documentChoix, ev.target.selectedIndex); return; }
  // Reprise : fichier d'essai choisi, colonne du compte rendu (vue « Reprises »).
  if (ev.target.closest('wf-select[data-reprise-fichier]')) { choisirFichierDEssai(ev.target.selectedIndex); return; }
  if (ev.target.closest('wf-select[data-reprise-colonne]')) { filtrerCompteRendu({ indiceColonne: ev.target.selectedIndex }); return; }
  const personaModele = ev.target.closest('wf-select[data-persona-modele]');
  if (personaModele) {
    const choisi = etat.modeleApercu?.personas?.[ev.target.selectedIndex];
    if (choisi && choisi.id !== etat.personaModele) {
      etat.personaModele = choisi.id;
      ecrirePersonaDansLAdresse(choisi.id);
      chargerApercuModele();
    }
    return;
  }
  const persona = ev.target.closest('wf-select[data-persona]');
  if (persona) {
    const choisi = etat.apercu?.personas?.[ev.target.selectedIndex];
    if (choisi && choisi.id !== etat.persona) {
      etat.persona = choisi.id;
      ecrirePersonaDansLAdresse(choisi.id);
      etat.apercu = null;
      const za = document.querySelector('[data-apercu]');
      if (za) redessinerApercu();
      chargerApercu();
    }
    return;
  }
  // Revue : le persona montré est ajouté à la page de revue exportée (ou retiré).
  const personaRevue = ev.target.closest('wf-checkbox[data-persona-revue]');
  if (personaRevue) {
    const id = etat.apercu?.persona;
    if (id) etat.personasRevue = ev.target.checked ? [...new Set([...etat.personasRevue, id])] : etat.personasRevue.filter((x) => x !== id);
    const n = etat.personasRevue.length;
    const texte = document.querySelector('[data-personas-revue]');
    if (texte) texte.textContent = `La page de revue montre chaque écran touché une fois${n ? ` · ${n > 1 ? `${n} personnes ajoutées` : '1 personne ajoutée'} à la page de revue` : ''}.`;
    return;
  }
  // Bon de livraison : une réserve marquée lue, ou de nouveau à lire.
  const reserve = ev.target.closest('wf-checkbox[data-reserve-lue]');
  if (reserve) { marquerReserve(reserve.dataset.reserveLue, ev.target.checked); return; }
});
document.addEventListener('input', (ev) => {
  const creation = ev.target.closest('[data-creation-ecran] wf-input[data-cle-champ]');
  if (creation) { changerCreation(creation, { frappe: true }); return; }
  const format = ev.target.closest('.studio-champ-format [data-nom="format"]');
  if (format) apercevoirFormat(format);
  const hote = ev.target.closest('[data-champ]');
  if (hote) etat.formulaire[hote.dataset.champ] = ev.target.value;
  const conv = ev.target.closest('wf-input[data-conv]');
  if (conv) etat.conv[conv.dataset.conv] = ev.target.value;
  const motif = ev.target.closest('[data-motif]');
  if (motif) etat.motifs[motif.dataset.motif] = ev.target.value;
  const signataire = ev.target.closest('wf-input[data-signataire]');
  if (signataire) retenirSignataire(signataire.dataset.signataire, ev.target.value);
  const parDocument = ev.target.closest('wf-input[data-document-par]');
  if (parDocument) retenirNom(ev.target.value);
  if (ev.target.matches('input[data-maj-valeur]')) saisirValeur(ev.target.dataset.majValeur, ev.target.value);
  if (ev.target.closest('wf-input[data-maj-version]')) etat.majVersion = ev.target.value;
  const cherchePersona = ev.target.closest('wf-input[data-cherche-persona]');
  if (cherchePersona) filtrerPersonas(cherchePersona, ev.target.value);
  const filtre = ev.target.closest('wf-input[data-filtre-colonne]');
  if (filtre) filtrerColonne(filtre.dataset.filtreColonne, ev.target.value);
  const chercheChoix = ev.target.closest('wf-input[data-chercher-choix]');
  if (chercheChoix) filtrerChoix(chercheChoix, ev.target.value);
  const lier = ev.target.closest('wf-input[data-lier-recherche]');
  if (lier) chercherALier(lier, ev.target.value);
});
window.addEventListener('hashchange', () => {
  if (passerAuNouveau(apresLesSaisies)) return;
  const garderMessage = etat.garderMessage;
  etat.garderMessage = false;
  quitterLaPage();
  etat.retourDemande = null;
  etat.rejet = null;
  etat.saisieRetour = false;
  etat.menuEtroitDeplie = false;
  // Surfaces de saisie : panneau ouvert, confirmation et ligne d'état valent pour la fiche qu'on quitte.
  etat.panneau = null;
  etat.confirmation = null;
  etat.regleContrainte = null;
  Object.assign(etat, { majSaisies: {}, majErreur: null, majVersion: null });
  // … sauf la ligne d'état qu'une saisie porte vers la page qu'elle ouvre (suppression, création).
  const suivant = etat.statutSuivant;
  etat.statutSuivant = null;
  const memeAdresse = (a, b) => { try { return decodeURIComponent(a) === decodeURIComponent(b); } catch { return a === b; } };
  etat.statutSaisie = suivant && memeAdresse(suivant.adresse, location.hash) ? { ...suivant.statut, cle: null, porte: true } : null;
  etat.valeursPanneau = null;
  etat.panneauRegle = null;
  fermerRecherche({ vider: true });
  naviguer({ garderMessage }).catch(afficherErreur);
});
// Lien vers un élément du modèle, survolé un instant, touché ou atteint au clavier : ses fiches sont lues d'avance.
let survol = null;
const viserLien = (delai) => (ev) => {
  clearTimeout(survol);
  const lien = ev.target.closest?.('a[href^="#/modele/"]');
  if (lien) survol = setTimeout(() => preparer(lien.getAttribute('href')), delai);
};
document.addEventListener('pointerover', viserLien(60));
document.addEventListener('pointerdown', viserLien(0));
document.addEventListener('focusin', viserLien(60));

/**
 * Le serveur n'a pas pu servir l'état du modèle : on le dit, en français, à la place de la page. La signature du
 * dernier dessin est oubliée, si bien que le prochain événement du flux (le modèle de nouveau lisible) redessine la
 * page entière sans rechargement.
 */
function afficherErreur(e) {
  etat.signature = null;
  racine.innerHTML = `<wf-alert variant="error" title="Studio indisponible" data-studio-indisponible>${echapper(`Le studio n'a pas pu lire l'état du modèle (${e.message}). La page se rétablira d'elle-même dès qu'il sera de nouveau lisible.`)}</wf-alert>`;
}
// Venu du nouveau studio par « Demander à l'assistant » (refonte.js, CLE_CIBLE_ASSISTANT) : l'élément visé est repris une fois.
try {
  const vise = JSON.parse(sessionStorage.getItem('defar-cible-assistant') ?? 'null');
  sessionStorage.removeItem('defar-cible-assistant');
  if (vise?.sorte && route().vue === 'assistant') Object.assign(etat.conv, { element: vise, mode: 'proposer' });
} catch { /* l'assistant s'ouvre sans cible */ }
if (!passerAuNouveau(apresLesSaisies)) demarrerSeance().then(() => charger()).then(() => { premierAvis(); return ouvrirFlux(); }, (e) => { afficherErreur(e); ouvrirFlux(); });
