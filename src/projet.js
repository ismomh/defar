// Chargement d'un dossier de projet (app.json, modules locaux, modules du catalogue)
// avec validation de chaque fichier contre son JSON Schema.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { creerAjv, valider } from './schemas.js';
import { pointeur } from './anomalies.js';

/**
 * Charge un projet.
 * @param {string} dossier dossier du projet (contient app.json)
 * @param {{ catalogue?: string }} options dossier du catalogue : un sous-dossier par module,
 *   contenant module.json et éventuellement domain.json
 * @returns {{ dossier, app, modules: Map<string, ModuleCharge>, catalogueFourni: boolean, anomalies: Anomalie[] }}
 *
 * ModuleCharge = { nom, origine: 'local' | 'catalogue', module, domain, fichiers: { module, domain }, valide }
 * `module` vaut null quand les métadonnées ne sont pas disponibles (catalogue non fourni ou fichier absent).
 */
export function chargerProjet(dossier, { catalogue } = {}) {
  const ajv = creerAjv();
  const anomalies = [];
  const projet = { dossier, app: null, modules: new Map(), catalogueFourni: Boolean(catalogue), anomalies };

  const lire = (chemin, schema, affiche) => {
    let document;
    try {
      document = JSON.parse(readFileSync(chemin, 'utf8'));
    } catch (e) {
      anomalies.push({ gravite: 'erreur', code: 'json-illisible', fichier: affiche, chemin: '', message: `JSON illisible : ${e.message}` });
      return { document: null, valide: false };
    }
    const { valide, erreurs } = valider(ajv, schema, document);
    for (const e of erreurs) {
      anomalies.push({ gravite: 'erreur', code: 'schema', fichier: affiche, chemin: e.instancePath, message: e.message });
    }
    return { document, valide };
  };

  const cheminApp = join(dossier, 'app.json');
  if (!existsSync(cheminApp)) {
    anomalies.push({ gravite: 'erreur', code: 'fichier-introuvable', fichier: 'app.json', chemin: '', message: 'manifeste app.json introuvable' });
    return projet;
  }
  const app = lire(cheminApp, 'app', 'app.json');
  if (!app.valide) return projet; // Sans manifeste valide, impossible d'aller plus loin.
  projet.app = app.document;

  const chargerModule = (nom, origine, dossierModule, affiche, cheminDansApp) => {
    const fichiers = { module: `${affiche}/module.json`, domain: `${affiche}/domain.json` };
    const charge = { nom, origine, module: null, domain: null, fichiers, valide: false };
    if (!projet.modules.has(nom)) projet.modules.set(nom, charge);
    if (!dossierModule) return;

    const cheminModule = join(dossierModule, 'module.json');
    if (!existsSync(cheminModule)) {
      anomalies.push({
        gravite: 'erreur',
        code: origine === 'local' ? 'module-introuvable' : 'module-catalogue-introuvable',
        fichier: 'app.json',
        chemin: cheminDansApp,
        message: `module « ${nom} » introuvable : ${fichiers.module} n'existe pas`,
      });
      return;
    }
    const module = lire(cheminModule, 'module', fichiers.module);
    const cheminDomaine = join(dossierModule, 'domain.json');
    const domain = existsSync(cheminDomaine) ? lire(cheminDomaine, 'domain', fichiers.domain) : { document: { entities: {} }, valide: true };
    charge.module = module.document;
    charge.domain = domain.document;
    charge.valide = module.valide && domain.valide;

    if (module.valide && module.document.name !== nom) {
      anomalies.push({
        gravite: 'erreur', code: 'nom-module-incoherent', fichier: fichiers.module, chemin: '/name',
        message: `le module s'appelle « ${module.document.name} » mais il est référencé sous le nom « ${nom} »`,
      });
    }
  };

  const locaux = projet.app.modules.local ?? [];
  locaux.forEach((nom, i) => {
    chargerModule(nom, 'local', join(dossier, 'modules', nom), `modules/${nom}`, pointeur('modules', 'local', i));
  });

  const dossierModules = join(dossier, 'modules');
  if (existsSync(dossierModules)) {
    for (const nom of readdirSync(dossierModules)) {
      if (statSync(join(dossierModules, nom)).isDirectory() && !locaux.includes(nom)) {
        anomalies.push({
          gravite: 'avertissement', code: 'module-non-declare', fichier: 'app.json', chemin: '/modules/local',
          message: `le dossier modules/${nom} n'est pas déclaré dans modules.local du manifeste`,
        });
      }
    }
  }

  (projet.app.modules.catalog ?? []).forEach(({ name }, i) => {
    const dossierModule = catalogue ? join(catalogue, name) : null;
    const affiche = catalogue ? relative(dossier, join(catalogue, name)) : `catalogue/${name}`;
    chargerModule(name, 'catalogue', dossierModule, affiche, pointeur('modules', 'catalog', i));
  });

  return projet;
}
