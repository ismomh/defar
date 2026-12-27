// Préparer la copie d'une fonctionnalité (docs/refonte-studio-defar.md, section 6.2, point 1), sans rien écrire : les
// opérations (src/duplication.js) sont essayées sur une copie du projet, et les scénarios repris y sont joués. Un scénario
// qui échoue sur la copie n'est pas proposé : il est nommé, pour être réécrit.
import { appliquerOperations, ErreurEdition } from '../edition.js';
import { departDeLaCopie, dupliquerFonctionnalite } from '../duplication.js';
import { jouerLesScenarios } from './besoin.js';

/** Ce que l'original propose à la fenêtre « Dupliquer », avec les noms déjà pris. */
export function copiePossible(espace, { module, nom }) {
  return {
    ...departDeLaCopie(espace, module, nom),
    pris: { fonctionnalites: espace.fichiers.get(`modules/${module}/module.json`)?.features ?? [], objets: Object.keys(espace.fichiers.get(`modules/${module}/domain.json`)?.entities ?? {}) },
  };
}

/** { operations, repris, remarques, refus } ; un choix qui ne tient pas est un `refus` { message, champ }, pas une erreur. */
export async function preparerCopie(espace, demande) {
  const prefixe = `${demande.module}:`;
  const essayer = async (options) => {
    const r = dupliquerFonctionnalite(espace, { ...demande, ...options });
    const apres = { ...appliquerOperations(espace, r.operations).espace, dossier: espace.dossier };
    return { ...r, joues: await jouerLesScenarios(apres) };
  };
  let r;
  try {
    r = await essayer({});
    // Un dossier d'essai recopié en pleine attente a ses propres relances : si un scénario de l'original les compte, la
    // copie se fait sans ces dossiers.
    const copies = new Set([...r.scenarios.values()].map((id) => prefixe + id));
    const casses = [...r.joues.resultats].filter(([id, x]) => !x.ok && !copies.has(id)).map(([id]) => id);
    if (casses.length) {
      const avant = (await jouerLesScenarios(espace, { scenario: casses })).resultats;
      if (casses.some((id) => avant.get(id)?.ok)) r = await essayer({ sansAttente: true });
    }
  } catch (e) {
    if (!(e instanceof ErreurEdition)) throw e;
    return { operations: null, repris: [], remarques: [], refus: { message: e.message, champ: e.champ ?? null } };
  }
  const { operations, repris, remarques, joues } = r;
  const rouge = (o) => o.op === 'ajouterScenario' && joues.resultats.get(prefixe + o.scenario.id)?.ok === false;
  const nommer = (liste) => liste.map((o) => o.scenario.label ?? o.scenario.id);
  const rouges = operations.filter(rouge);
  const verts = operations.filter((o) => o.op === 'ajouterScenario' && !rouge(o));
  return {
    operations: operations.filter((o) => !rouges.includes(o)),
    repris: verts.length ? [...repris, { sorte: 'scénarios', noms: nommer(verts) }] : repris,
    remarques: rouges.length ? [...remarques, `Scénarios qui échouent sur la copie, non repris : ${nommer(rouges).join(' ; ')}.`] : remarques,
    refus: null,
  };
}
