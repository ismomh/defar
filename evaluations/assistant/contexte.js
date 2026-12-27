// Ce que les attentes d'un cas savent regarder : le modèle d'avant et celui d'après, et l'application de référence qui
// l'exécute. Une attente ne connaît pas les noms que l'IA a choisis : elle les retrouve par leur place ou leur libellé.
import { chargerProjet } from '../../src/projet.js';
import { verifierProjet } from '../../src/validateur.js';
import { resoudreProjet } from '../../src/resolution.js';
import { appliquerOperations } from '../../src/edition.js';
import { systemeDeFichiers } from '../../src/espace.js';
import { creerApi } from '../../src/execution/api.js';
import { chargerImplementations } from '../../src/execution/implementations.js';
import { creerMoteur } from '../../src/execution/moteur.js';
import { transportLocal } from '../../src/execution/scenarios.js';
import { jouerLesScenarios } from '../../src/studio/besoin.js';

const lire = (espace, module, fichier) => espace.fichiers.get(`modules/${module}/${fichier}`);
export const entites = (espace, module) => lire(espace, module, 'domain.json')?.entities ?? {};
export const roles = (espace, module) => lire(espace, module, 'roles.json')?.roles ?? {};
export const parametres = (espace, module) => lire(espace, module, 'settings.json')?.settings ?? {};

/** Fichiers d'une fonctionnalité du module : [{ fonctionnalite, nom, document }]. */
export function fichiersDe(espace, module) {
  const debut = `modules/${module}/features/`;
  return [...espace.fichiers].filter(([f]) => f.startsWith(debut)).map(([f, document]) => {
    const [fonctionnalite, ...reste] = f.slice(debut.length).split('/');
    return { fonctionnalite, nom: reste.join('/'), document };
  });
}
export const ecrans = (espace, module) => fichiersDe(espace, module).filter((f) => f.nom.startsWith('screens/')).map((f) => ({ ...f.document, fonctionnalite: f.fonctionnalite }));
export const elements = (espace, module, type) => fichiersDe(espace, module).filter((f) => f.document?.type === type).map((f) => ({ ...f.document, fonctionnalite: f.fonctionnalite }));

/** Les clés ajoutées à un objet. */
export const nouveaux = (avant = {}, apres = {}) => Object.keys(apres).filter((k) => !Object.hasOwn(avant, k));

/** Toutes les valeurs d'une clé, à toute profondeur. */
export function valeursDe(noeud, cle, trouvees = []) {
  if (noeud && typeof noeud === 'object') for (const [k, v] of Object.entries(noeud)) { if (k === cle) trouvees.push(v); valeursDe(v, cle, trouvees); }
  return trouvees;
}
/** Le membre est-il montré par un champ d'un écran ? */
export const montre = (ecran, membre) => valeursDe(ecran.content, 'field').some((c) => c?.bind === membre) || valeursDe(ecran.header, 'values').flat().includes(membre);

export function contexte({ avant, apres, fiche }) {
  let resolu = null;
  /** L'application de référence du modèle d'après, sur son jeu d'essai : appels de son API au nom d'une personne. */
  async function application({ settings } = {}) {
    resolu ??= (async () => {
      const projet = await chargerProjet(apres.dossier, { catalogue: apres.catalogue, fs: systemeDeFichiers(apres) });
      if (!verifierProjet(projet).valide) throw new Error('le modèle n\'est pas valide');
      const r = resoudreProjet(projet);
      return { ...r, ...(await chargerImplementations(projet, r.modele)) };
    })();
    const { modele, essai, ressources, implementations } = await resolu;
    const transport = transportLocal(creerApi(creerMoteur(modele, { implementations, essai, ressources })));
    const appeler = (methode, chemin, options = {}) => transport(methode, chemin, options);
    await appeler('POST', '/api/essai/reinitialiser', { corps: { clock: essai.clock, ...(settings ? { settings } : {}) } });
    return { modele, essai, appeler };
  }
  return {
    avant, apres, fiche, application,
    /** Écrans ouverts par le menu d'une personne : « module:écran ». */
    async menuDe(persona) {
      const { appeler } = await application();
      const { corps } = await appeler('GET', '/api/meta/app', { persona });
      return valeursDe(corps.menu, 'screen');
    },
    /**
     * Joue un scénario caché sur le modèle d'après. Rend true, ou ce qui n'a pas marché. `refusALEtape` : la dernière
     * étape (rang à partir de 1) doit être refusée, quel que soit le code (une même exigence s'écrit de plusieurs façons).
     */
    async jouer(module, fonctionnalite, scenario, { refusALEtape } = {}) {
      const id = 'banc-d-essai';
      const { espace } = appliquerOperations(apres, [{ op: 'ajouterScenario', module, fonctionnalite, scenario: { id, label: 'Attente du banc d\'essai', ...scenario } }]);
      const bilan = await jouerLesScenarios(espace, { scenario: `${module}:${id}` });
      if (!bilan.valide) return `le scénario caché ne s'écrit pas sur ce modèle : ${bilan.erreurs[0]}`;
      const r = bilan.resultats.get(`${module}:${id}`);
      const probleme = `étape ${r.etape ?? '?'} : ${r.erreur ?? r.ecarts?.join(' ; ')}`;
      if (refusALEtape === undefined) return r.ok || probleme;
      if (r.ok) return 'l\'étape qui devait être refusée est passée';
      return r.etape === refusALEtape || probleme;
    },
  };
}
