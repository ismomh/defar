// Cibles du studio à l'échelle (docs/conception-studio-echelle.md, section 4), mesurées sur guichet-epreuve.
//
// Chaque cible dit à partir de quelle étape du chantier (section 13) elle bloque (`bloqueDes`). Avant, le banc
// consigne la mesure sans bloquer. Une étape terminée avance ETAPE d'un cran : les cibles de cette étape
// deviennent bloquantes d'elles-mêmes.
//   - une taille, un nombre de nœuds, une hauteur bloquent au-delà de la cible ;
//   - un temps ne bloque qu'au-delà de son plafond (trois fois la cible, décision 1) ;
//   - une mesure absente (null : la route ou le geste n'existe pas encore) bloque si elle manque encore à
//     l'étape de sa cible.
// Les invariants (`invariant: true`) tiennent déjà : ils bloquent dès l'étape 1.

/** Dernière étape réalisée du chantier 14. */
export const ETAPE = 1;

const KO = 1024;
const MODELE = ['objets', 'cycles', 'ecrans', 'droits'];
/** Vues dont la hauteur est bornée (toutes, sauf la revue, qui a sa cible propre). */
const VUES_HAUTEUR = ['accueil', 'besoin', 'anomalies', 'objets', 'cycles', 'ecrans', 'droits', 'automatismes', 'assistant', 'propositions', 'brouillon', 'nouvelle'];
const etapeVue = (v) => (v === 'droits' ? 5 : 4);

export const CIBLES = [
  // ---- Serveur (étape 2)
  { cle: 'api.projet.octets', libelle: 'GET /api/projet, taille', unite: 'octets', cible: 5 * KO, bloqueDes: 2 },
  { cle: 'api.projet.ms', libelle: 'GET /api/projet, appels suivants', unite: 'ms', cible: 30, plafond: 90, bloqueDes: 2 },
  { cle: 'api.index.octets', libelle: 'Index du modèle, taille', unite: 'octets', cible: 24 * KO, bloqueDes: 2 },
  { cle: 'api.fiche.octets', libelle: 'Fiche d\'un élément, la plus lourde (cible revue à la fin de l\'étape 2)', unite: 'octets', cible: 8 * KO, bloqueDes: 2 },
  { cle: 'api.droitsModule.octets', libelle: 'Droits d\'un module, le plus gros', unite: 'octets', cible: 22 * KO, bloqueDes: 2 },
  { cle: 'apercu.ms', libelle: 'Aperçu d\'un écran, hors cache (médiane)', unite: 'ms', cible: 120, plafond: 360, bloqueDes: 2 },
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
];

/**
 * Verdict de chaque cible pour des mesures données, à l'étape `etape` :
 * { cle, libelle, unite, valeur, cible, limite, bloqueDes, etat: 'tient' | 'au-delà de la cible' | 'dépasse' |
 *   'non mesurée', bloquant }. `bloquant` est vrai quand la cible bloque à cette étape et que la mesure dépasse
 * la limite (le plafond pour un temps, la cible sinon) ou manque.
 * Seules les cibles dont la clé est dans `mesures` sont jugées : un banc partiel (sans navigateur) ne juge
 * que ce qu'il a mesuré.
 */
export function evaluerCibles(mesures, etape = ETAPE) {
  return CIBLES.filter((c) => c.cle in mesures).map((c) => {
    const valeur = mesures[c.cle];
    const limite = c.plafond ?? c.cible;
    const etat = valeur === null || valeur === undefined ? 'non mesurée'
      : valeur <= c.cible ? 'tient'
        : valeur <= limite ? 'au-delà de la cible' : 'dépasse';
    const actif = etape >= c.bloqueDes;
    return { ...c, valeur: valeur ?? null, limite, etat, bloquant: actif && (etat === 'dépasse' || etat === 'non mesurée') };
  });
}

const nombre = (x) => (typeof x === 'number' ? (Number.isInteger(x) ? x.toLocaleString('fr-FR') : x.toLocaleString('fr-FR', { maximumFractionDigits: 1 })) : '—');

/** Tableau lisible des verdicts (sortie du banc et diagnostic des tests). */
export function tableauCibles(verdicts, etape = ETAPE) {
  const lignes = [`Cibles du studio à l'échelle, étape ${etape} (docs/conception-studio-echelle.md, section 4)`];
  for (const v of verdicts) {
    const seuil = v.plafond ? `${nombre(v.cible)} (plafond ${nombre(v.plafond)})` : nombre(v.cible);
    lignes.push(`${v.bloquant ? '✗' : etape >= v.bloqueDes ? '✓' : '·'} ${v.libelle} : ${nombre(v.valeur)} ${v.unite} ; cible ${seuil} ; ${v.etat} ; bloque dès l'étape ${v.bloqueDes}`);
  }
  return lignes.join('\n');
}
