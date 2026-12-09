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

/** Dernière étape réalisée du chantier 14 (étape 9, documents : le chantier est réalisé). */
export const ETAPE = 9;

// Les tailles de la conception sont en Ko de 1 000 octets (20,7 Ko pour 20 692 octets de /api/projet).
const KO = 1000;
const MODELE = ['objets', 'cycles', 'ecrans', 'droits'];
/** Vues dont la hauteur est bornée (toutes, sauf la revue, qui a sa cible propre). */
const VUES_HAUTEUR = ['accueil', 'besoin', 'anomalies', 'objets', 'cycles', 'ecrans', 'droits', 'automatismes', 'parametres', 'structures', 'assistant', 'propositions', 'brouillon', 'nouvelle'];
const etapeVue = (v) => (['droits', 'parametres', 'structures'].includes(v) ? 5 : 4);

export const CIBLES = [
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
  ...MODELE.map((v) => ({ cle: `vue.${v}.ms`, libelle: `Entrée dans la vue ${v}`, unite: 'ms', cible: 150, plafond: 450, bloqueDes: etapeVue(v) })),
  ...MODELE.map((v) => ({ cle: `vue.${v}.noeuds`, libelle: `Nœuds DOM, vue ${v}`, unite: 'nœuds', cible: 1300, bloqueDes: etapeVue(v) })),
  ...VUES_HAUTEUR.map((v) => ({ cle: `vue.${v}.ecrans`, libelle: `Hauteur, vue ${v}`, unite: 'écrans de 900 px', cible: 3, bloqueDes: etapeVue(v) })),
  { cle: 'atteindre.entite.defilement', libelle: 'Atteindre la 45e entité sans clavier : défilement de page', unite: 'px', cible: 0, bloqueDes: 4 },
  { cle: 'atteindre.entite.clics', libelle: 'Atteindre la 45e entité sans clavier : clics', unite: 'clics', cible: 3, bloqueDes: 4 },
  { cle: 'atteindre.entite.recherche', libelle: 'Atteindre la 45e entité par la recherche : actions', unite: 'actions', cible: 2, bloqueDes: 4 },
  { cle: 'atteindre.ecran.defilement', libelle: 'Atteindre le 68e écran sans clavier : défilement de page', unite: 'px', cible: 0, bloqueDes: 4 },
  { cle: 'atteindre.ecran.clics', libelle: 'Atteindre le 68e écran sans clavier : clics', unite: 'clics', cible: 3, bloqueDes: 4 },
  { cle: 'atteindre.ecran.recherche', libelle: 'Atteindre le 68e écran par la recherche : actions', unite: 'actions', cible: 2, bloqueDes: 4 },
  { cle: 'redessin.ms', libelle: 'Redessin poussé après une écriture de domain.json', unite: 'ms', cible: 500, plafond: 1500, bloqueDes: 4 },
  { cle: 'redessin.octets', libelle: 'Redessin poussé : octets relus (fiche ouverte non touchée)', unite: 'octets', cible: 30 * KO, bloqueDes: 4 },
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
  { cle: 'vue.besoin.ms', libelle: 'Entrée dans la vue Besoin', unite: 'ms', cible: 210, plafond: 630, bloqueDes: 1, invariant: true },
  { cle: 'scenarios.jouer.ms', libelle: 'Scénarios joués depuis le studio (POST /api/scenarios/jouer, tous)', unite: 'ms', cible: 1400, plafond: 4200, bloqueDes: 1, invariant: true },
  { cle: 'page.tas.octets', libelle: 'Tas JavaScript de la page après le tour des vues (ramasse-miettes forcé)', unite: 'octets', cible: 10 * KO * KO, bloqueDes: 1, invariant: true },
];

/**
 * Verdict de chaque cible pour des mesures données, à l'étape `etape` :
 * { cle, libelle, unite, valeur, cible, limite, bloqueDes, etat: 'tient' | 'au-delà de la cible' | 'dépasse' |
 *   'non mesurée', actif (la cible est jugée), bloquant }. `bloquant` est vrai quand la cible bloque à cette étape et que la mesure dépasse
 * la limite (le plafond pour un temps, la cible sinon) ou manque.
 * Seules les cibles dont la clé est dans `mesures` sont jugées : un banc partiel (sans navigateur) ne juge
 * que ce qu'il a mesuré. `temps: false` : les temps sont consignés sans bloquer.
 */
export function evaluerCibles(mesures, etape = ETAPE, { temps = true } = {}) {
  return CIBLES.filter((c) => c.cle in mesures).map((c) => {
    const valeur = mesures[c.cle];
    const limite = c.plafond ?? c.cible;
    const etat = valeur === null || valeur === undefined ? 'non mesurée'
      : valeur <= c.cible ? 'tient'
        : valeur <= limite ? 'au-delà de la cible' : 'dépasse';
    const actif = etape >= c.bloqueDes && (temps || c.unite !== 'ms');
    return { ...c, valeur: valeur ?? null, limite, etat, actif, bloquant: actif && (etat === 'dépasse' || etat === 'non mesurée') };
  });
}

const nombre = (x) => (typeof x === 'number' ? (Number.isInteger(x) ? x.toLocaleString('fr-FR') : x.toLocaleString('fr-FR', { maximumFractionDigits: 1 })) : '—');

/** Tableau lisible des verdicts (sortie du banc et diagnostic des tests). */
export function tableauCibles(verdicts, etape = ETAPE) {
  const lignes = [`Cibles du studio à l'échelle, étape ${etape} (docs/conception-studio-echelle.md, section 4) ; ✓ jugée et tenue, ✗ bloquante, · consignée`];
  for (const v of verdicts) {
    const seuil = v.plafond ? `${nombre(v.cible)} (plafond ${nombre(v.plafond)})` : nombre(v.cible);
    lignes.push(`${v.bloquant ? '✗' : v.actif ? '✓' : '·'} ${v.libelle} : ${nombre(v.valeur)} ${v.unite} ; cible ${seuil} ; ${v.etat} ; bloque dès l'étape ${v.bloqueDes}`);
  }
  return lignes.join('\n');
}
