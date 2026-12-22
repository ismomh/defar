// Scénarios de mise à jour (docs/conception-mise-a-jour.md, M11) : releases/scenarios.json. Chacun joue des étapes sur la
// version en service, met la base à jour par les vraies migrations, puis continue sur la nouvelle version. Les étapes
// d'avant s'écrivent avec les noms de la version en service, celles d'après avec ceux du projet : un renommage tracé ne
// touche donc pas ce fichier, et un état retiré peut encore y être cité.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DOSSIER_VERSIONS } from '../espace.js';
import { jouerScenarios } from '../execution/scenarios.js';
import { qualifier } from '../primitives.js';
import { resoudreEtape } from '../resolution.js';
import { ajvPartage, valider } from '../schemas.js';
import { departDeLaMiseAJour, ErreurMiseAJour, FICHIER_SCENARIOS, miseAJourAVenir, planPrepare } from './versions.js';

const FICHIER = `${DOSSIER_VERSIONS}/${FICHIER_SCENARIOS}`;

/**
 * Scénarios de la mise à jour préparée, références qualifiées ; aucun sans fichier.
 * @returns {{ id: string, label: string, covers: string[], steps: object[] }[]} l'étape { update: true } sépare les deux versions
 */
export function scenariosDeMiseAJour(dossierProjet) {
  const chemin = join(dossierProjet, DOSSIER_VERSIONS, FICHIER_SCENARIOS);
  if (!existsSync(chemin)) return [];
  const refuser = (raison) => { throw new ErreurMiseAJour(`${FICHIER} : ${raison}`, 'scenarios-de-mise-a-jour-invalides'); };
  let document;
  try { document = JSON.parse(readFileSync(chemin, 'utf8')); } catch { refuser('le fichier n\'est pas du JSON lisible'); }
  const { valide, erreurs } = valider(ajvPartage(), 'update-scenarios', document);
  if (!valide) refuser(erreurs.map((e) => `${e.instancePath || '/'} ${e.message}`).join(' ; '));
  const prepare = planPrepare(dossierProjet);
  if (!prepare) refuser('aucune mise à jour n\'est préparée');
  if (document.from !== prepare.fiche.from) refuser(`ces scénarios partent de la version ${document.from}, la version en service est la ${prepare.fiche.from}`);
  const changements = new Set(prepare.plan.lines.map((l) => l.element));
  const vus = new Set();
  return document.scenarios.map(({ before, after, given, module: M, covers = [], ...s }) => {
    if (vus.has(s.id)) refuser(`deux scénarios s'appellent « ${s.id} »`);
    vus.add(s.id);
    const inconnu = covers.find((c) => !changements.has(c));
    if (inconnu) refuser(`« ${s.id} » dit éprouver « ${inconnu} », que cette mise à jour ne change pas`);
    const etape = (e) => resoudreEtape(M, e, {
      qualifierRegle: qualifier,
      citerFichierDImport: () => refuser(`« ${s.id} » : une reprise de données ne se joue pas dans un scénario de mise à jour`),
    });
    return {
      ...s, module: M, covers,
      ...(given ? { given: given.map((g) => ({ entity: qualifier(M, g.entity), rows: g.rows })) } : {}),
      steps: [...before.map(etape), { update: true }, ...after.map(etape)],
    };
  });
}

/**
 * Joue ces scénarios sur l'application d'une cible, l'un après l'autre, chacun sur une base neuve.
 * @param {{ cible: object, dossierProjet: string, catalogue?: string, sortie: string, modele: object, essai: object, ressources: Map, transport: Function }} options
 *   modele, essai, ressources : ceux du projet ; transport : adresse → transport de jouerScenarios
 * @returns {Promise<{ resultats: object[], raison?: string }>} raison : pourquoi ils n'ont pas pu être joués
 */
export async function jouerMiseAJour({ cible, dossierProjet, catalogue, sortie, modele, essai, ressources, transport }) {
  const scenarios = scenariosDeMiseAJour(dossierProjet);
  if (!scenarios.length) return { resultats: [] };
  if (!cible.essaiDeMiseAJour) return { resultats: [], raison: `la cible « ${cible.nom} » ne sait pas mettre une base à jour à l'essai` };
  if (!miseAJourAVenir(dossierProjet, { modele, catalogue }).aJour) return { resultats: [], raison: 'la version n\'est pas préparée sur ce modèle' };
  const depart = departDeLaMiseAJour(dossierProjet);
  if (!depart.essai) return { resultats: [], raison: 'la version en service a été archivée sans son jeu d\'essai' };
  const applications = await cible.essaiDeMiseAJour({ dossierProjet, catalogue, sortie, depart: { ...depart, ressources } });
  const resultats = [];
  for (const scenario of scenarios) {
    let application;
    try {
      application = await applications.avant();
      const bilan = await jouerScenarios({
        modele: depart.modele, essai: depart.essai, transport: transport(application.url), scenarios: [scenario], historique: cible.historique === true, courriels: cible.courriels === true, ressources,
        mettreAJour: async (instant) => {
          await application.arreter();
          application = null;
          application = await applications.apres(instant);
          return { modele, essai, transport: transport(application.url), entiteDe: depart.entiteDe };
        },
      });
      resultats.push(...bilan.resultats);
    } finally {
      await application?.arreter();
    }
  }
  return { resultats };
}
