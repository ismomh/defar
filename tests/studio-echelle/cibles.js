// Cibles du studio à l'échelle (docs/conception-studio-echelle.md, section 4), mesurées sur guichet-epreuve.
//
// Chaque cible dit à partir de quelle étape du chantier (section 13) elle bloque (`bloqueDes`). Avant, le banc
// consigne la mesure sans bloquer. Une étape terminée avance ETAPE d'un cran : les cibles de cette étape
// deviennent bloquantes d'elles-mêmes.
//   - une taille, un nombre de nœuds, une hauteur bloquent au-delà de la cible ;
//   - un temps ne bloque qu'au-delà de son plafond (trois fois la cible, décision 1) ;
//   - une mesure absente (null : la route ou le geste n'existe pas encore) bloque si elle manque encore à
//     l'étape de sa cible.
// Les temps ne se jugent que dans le job « Studio dans un navigateur », où le banc tourne seul dans son étape
// (`temps: true`) ; dans `npm test`, joué en parallèle des autres fichiers, ils sont consignés sans bloquer.
// Les invariants (`invariant: true`) tiennent déjà : ils bloquent dès l'étape 1.
//
// Chantier 13 (édition directe, docs/conception-edition-directe.md, section 4 et décision 12) : ses cibles entrent
// dans la même table avec `chantier: 13` et se jugent contre un compteur à part, ETAPE_13 (section 17) ; les
// cibles du chantier 14 (`chantier: 14`) gardent ETAPE. `bloqueDes` est l'étape du chantier de la cible.

/** Dernière étape réalisée du chantier 14 (étape 9, documents : le chantier est réalisé). */
export const ETAPE = 9;
/** Dernière étape réalisée du chantier 13 (étape 9, documents : le chantier est réalisé ; aucune cible nouvelle, section 4 ; docs/conception-edition-directe.md, section 17). */
export const ETAPE_13 = 9;
/** Étape courante de chaque chantier : celle contre laquelle se jugent ses cibles. */
export const ETAPES = Object.freeze({ 14: ETAPE, 13: ETAPE_13 });

// Les tailles de la conception sont en Ko de 1 000 octets (20,7 Ko pour 20 692 octets de /api/projet).
const KO = 1000;
const MODELE = ['objets', 'cycles', 'ecrans', 'droits'];
/** Vues dont la hauteur est bornée (toutes, sauf la revue, qui a sa cible propre). */
const VUES_HAUTEUR = ['accueil', 'besoin', 'anomalies', 'objets', 'cycles', 'ecrans', 'droits', 'automatismes', 'parametres', 'structures', 'assistant', 'propositions', 'brouillon', 'nouvelle'];
const etapeVue = (v) => (['droits', 'parametres', 'structures'].includes(v) ? 5 : 4);

const CIBLES_14 = [
  // ---- Serveur (étape 2)
  { cle: 'api.projet.octets', libelle: 'GET /api/projet, taille', unite: 'octets', cible: 5 * KO, bloqueDes: 2 },
  { cle: 'api.projet.ms', libelle: 'GET /api/projet, appels suivants', unite: 'ms', cible: 30, plafond: 90, bloqueDes: 2 },
  { cle: 'api.index.octets', libelle: 'Index du modèle, taille', unite: 'octets', cible: 24 * KO, bloqueDes: 2 },
  // Cible revue à la fin de l'étape 2 sur la fiche servie (8 Ko sur maquette) : « Utilisé par » porte tous les
  // éléments qui citent ; rh-socle:Agent (entité du catalogue, 33 entités qui la visent, 33 écrans, 88 lignes)
  // pèse 19,9 Ko, guichet:FicheAgent 12,6 Ko. Cible de 22 Ko, celle des droits d'un module, soit 10 % de marge.
  { cle: 'api.fiche.octets', libelle: 'Fiche d\'un élément, la plus lourde (cible revue à l\'étape 2)', unite: 'octets', cible: 22 * KO, bloqueDes: 2 },
  { cle: 'api.droitsModule.octets', libelle: 'Droits d\'un module, le plus gros', unite: 'octets', cible: 22 * KO, bloqueDes: 2 },
  { cle: 'apercu.ms', libelle: 'Aperçu d\'un écran, hors cache, état du modèle déjà chargé (médiane)', unite: 'ms', cible: 120, plafond: 360, bloqueDes: 2 },
  // Relecture des étapes 2 et 3 : le premier aperçu après une écriture est celui que paie l'analyste à chaque
  // changement du modèle ; même cible que l'aperçu (la section 4 ne distingue pas). La page relit /api/projet
  // d'abord, comme sur l'événement du flux. Ce premier appel refait l'analyse : il n'a pas de cible dans la
  // section 4 (30 ms vaut pour les appels suivants) ; cible motivée de 150 ms, soumise à Ismaël : validation seule
  // 78-97 ms et espace relu 25 ms (sections 4 et 6), soit environ 125 ms.
  { cle: 'apercu.apresEcriture.ms', libelle: 'Premier aperçu d\'un écran après une écriture (médiane de 3)', unite: 'ms', cible: 120, plafond: 360, bloqueDes: 2 },
  { cle: 'api.projet.apresEcriture.ms', libelle: 'GET /api/projet, premier appel après une écriture (médiane de 3)', unite: 'ms', cible: 150, plafond: 450, bloqueDes: 2 },
  // ---- Groupe « Modèle » (étape 4 ; Droits : étape 5)
  // Refonte en React (docs/refonte-studio-defar.md, section 7.4), cibles revues le 27 décembre 2026 : la première entrée
  // dans une vue charge aussi son module (150 ms auparavant, tout le client étant déjà là), et trois de ces vues
  // s'ouvrent sur un schéma, qui a 500 ms pour être prêt.
  // Les écrans s'ouvrent sur leur galerie (DA-42) : les titres paraissent tout de suite, et la mesure attend la dernière
  // image visible, chacune rendue avec le jeu d'essai des personnes montrées (500 ms quand la page s'ouvrait sur le schéma).
  ...MODELE.map((v) => ({ cle: `vue.${v}.ms`, libelle: `Première entrée dans la vue ${v}`, unite: 'ms', cible: { droits: 350, ecrans: 1100 }[v] ?? 500, plafond: { droits: 1050, ecrans: 3300 }[v] ?? 1500, bloqueDes: etapeVue(v) })),
  ...MODELE.map((v) => ({ cle: `vue.${v}.noeuds`, libelle: `Nœuds DOM, vue ${v}`, unite: 'nœuds', cible: 1300, bloqueDes: etapeVue(v) })),
  ...VUES_HAUTEUR.map((v) => ({ cle: `vue.${v}.ecrans`, libelle: `Hauteur, vue ${v}`, unite: 'écrans de 900 px', cible: 3, bloqueDes: etapeVue(v) })),
  { cle: 'redessin.ms', libelle: 'Redessin poussé après une écriture de domain.json', unite: 'ms', cible: 500, plafond: 1500, bloqueDes: 4 },
  // La page relit l'index (24 Ko) et le schéma du module ouvert (20 Ko), qu'elle ne montrait pas avant la refonte.
  { cle: 'redessin.octets', libelle: 'Redessin poussé : octets relus (schéma d\'un module ouvert)', unite: 'octets', cible: 45 * KO, bloqueDes: 4 },
  // ---- Revue (étape 6)
  { cle: 'revue.studio.noeuds', libelle: 'Revue du renommage de FicheAgent dans le studio, avant dépli : nœuds', unite: 'nœuds', cible: 1423, bloqueDes: 6 },
  { cle: 'revue.studio.hauteur', libelle: 'Revue du renommage de FicheAgent dans le studio, avant dépli : hauteur', unite: 'px', cible: 4148, bloqueDes: 6 },
  { cle: 'revue.export.ms', libelle: 'Revue exportée, renommage de FicheAgent : durée', unite: 'ms', cible: 3000, plafond: 9000, bloqueDes: 6 },
  { cle: 'revue.export.octets', libelle: 'Revue exportée, renommage de FicheAgent : taille', unite: 'octets', cible: 400 * KO, bloqueDes: 6 },
  { cle: 'revue.deuxLignes.ms', libelle: 'Revue exportée, deux lignes : durée', unite: 'ms', cible: 1000, plafond: 3000, bloqueDes: 6 },
  // ---- Assistant (étape 8)
  { cle: 'assistant.contexte.octets', libelle: 'Contexte d\'une demande ciblée de l\'assistant (parcours rejoué par code)', unite: 'octets', cible: 108 * KO, bloqueDes: 8 },
  { cle: 'assistant.resumeModule.octets', libelle: 'projet_resume filtré par module (acces)', unite: 'octets', cible: 6.3 * KO, bloqueDes: 8 },
  // ---- Acquis (section 3) : tiennent déjà, bloquent dès l'étape 1
  ...VUES_HAUTEUR.map((v) => ({ cle: `vue.${v}.debordement1360`, libelle: `Défilement horizontal à 1360 px, vue ${v}`, unite: 'px', cible: 0, bloqueDes: 1, invariant: true })),
  ...VUES_HAUTEUR.map((v) => ({ cle: `vue.${v}.debordement390`, libelle: `Défilement horizontal à 390 px, vue ${v}`, unite: 'px', cible: 0, bloqueDes: 1, invariant: true })),
  { cle: 'page.erreurs', libelle: 'Erreurs de la page (console, exceptions) pendant le banc', unite: 'erreurs', cible: 0, bloqueDes: 1, invariant: true },
  // « Ce qui tient déjà, et doit tenir » (section 4), gardé depuis la relecture des étapes 2 et 3.
  { cle: 'vue.besoin.ms', libelle: 'Première entrée dans la vue Besoin', unite: 'ms', cible: 350, plafond: 1050, bloqueDes: 1, invariant: true },
  { cle: 'scenarios.jouer.ms', libelle: 'Scénarios joués depuis le studio (POST /api/scenarios/jouer, tous)', unite: 'ms', cible: 1400, plafond: 4200, bloqueDes: 1, invariant: true },
  // Écrans et scénarios sans l'assistant (docs/conception-ecrans-scenarios.md, section 11).
  { cle: 'scenarios.un.ms', libelle: 'Un scénario joué depuis sa fiche, avec son compte rendu (médiane de 3)', unite: 'ms', cible: 400, plafond: 1200, bloqueDes: 1, invariant: true },
  { cle: 'ecrans.preparer.ms', libelle: 'Écran préparé après un choix de « Créer un écran » (médiane de 3)', unite: 'ms', cible: 400, plafond: 1200, bloqueDes: 1, invariant: true },
  { cle: 'page.tas.octets', libelle: 'Tas JavaScript de la page après le tour des vues (ramasse-miettes forcé)', unite: 'octets', cible: 10 * KO * KO, bloqueDes: 1, invariant: true },
];

/**
 * Cibles du chantier 13 (docs/conception-edition-directe.md, section 4). Jusqu'à l'étape qui rend le geste
 * possible, la mesure est jouée par le chemin d'avant (une proposition puis son acceptation) et consignée ; un geste
 * qui n'existe pas encore vaut null. Depuis l'étape 5, la saisie, la première saisie, la saisie à froid et
 * « Annuler » passent par les routes des saisies directes (POST /api/saisies, /api/saisies/annuler). La ligne
 * « Autre page ouverte sur une fiche non touchée » est la cible du 14 (redessin.ms, redessin.octets), inchangée.
 */
const CIBLES_13 = [
  // Saisies (étape 5) : saisie enregistrée, brouillon déjà ouvert (envoi → réponse avec la fiche à jour) ; première
  // saisie, qui ouvre le brouillon ; première saisie à froid, après l'ouverture de la page (section 20 : cible
  // fixée à l'étape 1 sur la première saisie, la page ayant déjà fait valider le projet) ; annuler la dernière saisie.
  { cle: 'saisie.ms', libelle: 'Saisie enregistrée, brouillon déjà ouvert (la pire des fiches d\'entité et de cycle, médiane de 3 chacune)', unite: 'ms', cible: 300, plafond: 900, bloqueDes: 5 },
  { cle: 'saisie.premiere.ms', libelle: 'Première saisie, sans brouillon (en ouvre un ; médiane de 3)', unite: 'ms', cible: 420, plafond: 1260, bloqueDes: 5 },
  { cle: 'saisie.froid.ms', libelle: 'Première saisie à froid, après l\'ouverture de la page (processus neuf)', unite: 'ms', cible: 420, plafond: 1260, bloqueDes: 5 },
  { cle: 'annuler.ms', libelle: 'Annuler la dernière saisie', unite: 'ms', cible: 300, plafond: 900, bloqueDes: 5 },
  // Page qui saisit (étape 6) : clic → fiche redessinée, et octets relus.
  { cle: 'saisie.page.ms', libelle: 'Page qui saisit : clic → fiche redessinée (médiane de 3)', unite: 'ms', cible: 400, plafond: 1200, bloqueDes: 6 },
  { cle: 'saisie.page.octets', libelle: 'Page qui saisit : octets relus', unite: 'octets', cible: 30 * KO, bloqueDes: 6 },
  // Péremption par fichiers (étape 3).
  { cle: 'propositions.liste.ms', libelle: 'Liste des propositions, 5 en attente (propositions() de la session, médiane de 5)', unite: 'ms', cible: 25, plafond: 75, bloqueDes: 3 },
  { cle: 'recalcul.ms', libelle: 'Recalcul d\'une proposition d\'une ligne', unite: 'ms', cible: 400, plafond: 1200, bloqueDes: 3 },
  // Relecture d'un brouillon de 150 changements, avant dépli (étape 6). Refonte en React : 2 000 nœuds au lieu de 1 423,
  // qui comptaient des composants wf ; chaque changement se lit sans rien déplier (1 852 nœuds mesurés).
  { cle: 'relecture.brouillon150.noeuds', libelle: 'Relecture d\'un brouillon de 150 changements, avant dépli : nœuds', unite: 'nœuds', cible: 2000, bloqueDes: 6 },
  { cle: 'relecture.brouillon150.hauteur', libelle: 'Relecture d\'un brouillon de 150 changements, avant dépli : hauteur', unite: 'px', cible: 4148, bloqueDes: 6 },
  // Écriture commune (étape 2) : deux processus qui acceptent en même temps, écrivain tué au milieu d'une
  // publication de plusieurs fichiers.
  { cle: 'ecriture.concurrente.pertes', libelle: 'Écriture concurrente, deux processus : acceptations perdues', unite: 'écritures perdues', cible: 0, bloqueDes: 2 },
  { cle: 'ecriture.interrompue.incoherences', libelle: 'Écrivain tué au milieu d\'une publication : état final ni complet ni inchangé', unite: 'états incohérents', cible: 0, bloqueDes: 2 },
];

export const CIBLES = [...CIBLES_14.map((c) => ({ chantier: 14, ...c })), ...CIBLES_13.map((c) => ({ chantier: 13, ...c }))];

/** Étapes courantes : `etape` est celle du chantier 14 (un nombre, comme avant le chantier 13) ou { 14, 13 }. */
const etapesDe = (etape) => (typeof etape === 'number' ? { ...ETAPES, 14: etape } : { ...ETAPES, ...etape });

/**
 * Verdict de chaque cible pour des mesures données, à l'étape `etape` de son chantier (`etape` : un nombre, l'étape
 * du chantier 14, ou { 14, 13 } ; un chantier absent prend son étape courante) :
 * { cle, libelle, unite, valeur, cible, limite, bloqueDes, etat: 'tient' | 'au-delà de la cible' | 'dépasse' |
 *   'non mesurée', actif (la cible est jugée), bloquant }. `bloquant` est vrai quand la cible bloque à cette étape et que la mesure dépasse
 * la limite (le plafond pour un temps, la cible sinon) ou manque.
 * Seules les cibles dont la clé est dans `mesures` sont jugées : un banc partiel (sans navigateur) ne juge
 * que ce qu'il a mesuré. `temps: false` : les temps sont consignés sans bloquer.
 */
export function evaluerCibles(mesures, etape = ETAPES, { temps = true } = {}) {
  const etapes = etapesDe(etape);
  return CIBLES.filter((c) => c.cle in mesures).map((c) => {
    const valeur = mesures[c.cle];
    const limite = c.plafond ?? c.cible;
    const etat = valeur === null || valeur === undefined ? 'non mesurée'
      : valeur <= c.cible ? 'tient'
        : valeur <= limite ? 'au-delà de la cible' : 'dépasse';
    const actif = etapes[c.chantier] >= c.bloqueDes && (temps || c.unite !== 'ms');
    return { ...c, valeur: valeur ?? null, limite, etat, actif, bloquant: actif && (etat === 'dépasse' || etat === 'non mesurée') };
  });
}

const nombre = (x) => (typeof x === 'number' ? (Number.isInteger(x) ? x.toLocaleString('fr-FR') : x.toLocaleString('fr-FR', { maximumFractionDigits: 1 })) : '—');

/** Tableau lisible des verdicts (sortie du banc et diagnostic des tests). */
export function tableauCibles(verdicts, etape = ETAPES) {
  const etapes = etapesDe(etape);
  const lignes = [`Cibles du studio à l'échelle, étape ${etapes[14]} du chantier 14 (docs/conception-studio-echelle.md, section 4), étape ${etapes[13]} du chantier 13 (docs/conception-edition-directe.md, section 4) ; ✓ jugée et tenue, ✗ bloquante, · consignée`];
  for (const v of verdicts) {
    const seuil = v.plafond ? `${nombre(v.cible)} (plafond ${nombre(v.plafond)})` : nombre(v.cible);
    lignes.push(`${v.bloquant ? '✗' : v.actif ? '✓' : '·'} ${v.libelle} : ${nombre(v.valeur)} ${v.unite} ; cible ${seuil} ; ${v.etat} ; bloque dès l'étape ${v.bloqueDes}${v.chantier === 13 ? ' du chantier 13' : ''}`);
  }
  return lignes.join('\n');
}
