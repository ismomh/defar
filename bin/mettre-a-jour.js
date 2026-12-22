#!/usr/bin/env node
// Versions livrées d'une application en service (docs/conception-mise-a-jour.md) :
//   npm run mettre-a-jour -- <projet>                              ce qui est en service, ce qui est préparé
//   npm run mettre-a-jour -- <projet> --preparer [--catalogue …]   archive la version que porte app.json et dit
//                                                                  ce que devient l'application en service (--json : le plan)
//   npm run mettre-a-jour -- <projet> --en-service <version>       la déclare en service : elle ne bouge plus
import { parseArgs } from 'node:util';
import { formaterAnomalies } from '../src/anomalies.js';
import { declarerEnService, ErreurMiseAJour, preparerVersion, versionsArchivees } from '../src/mise-a-jour/versions.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { catalogue: { type: 'string', short: 'c' }, preparer: { type: 'boolean' }, 'en-service': { type: 'string' }, json: { type: 'boolean' } },
});
if (positionals.length !== 1 || (values.preparer && values['en-service'])) {
  console.error('Usage : npm run mettre-a-jour -- <dossier-du-projet> [--preparer [--catalogue <dossier>] [--json] | --en-service <version>]');
  process.exit(2);
}
const [dossier] = positionals;
const TITRES = { decision: 'À décider', loss: 'Valeurs perdues', automatic: 'Automatique', none: 'Sans effet sur les données' };
function direLePlan({ lines }) {
  if (!lines.length) console.log('\nLe modèle n\'a pas changé.');
  for (const [effet, titre] of Object.entries(TITRES)) {
    const siennes = lines.filter((l) => l.effect === effet);
    if (siennes.length) console.log(`\n${titre} (${siennes.length})\n${siennes.map((l) => `  - ${l.text}${l.module ? ` [${l.module}]` : ''}`).join('\n')}`);
  }
}
const jour = (instant) => instant.slice(0, 10);
try {
  if (values.preparer) {
    const { fiche, remplacees, plan } = await preparerVersion(dossier, { catalogue: values.catalogue });
    if (values.json) {
      console.log(JSON.stringify(plan, null, 2));
      process.exit(0);
    }
    console.log(`Version ${fiche.version} préparée dans releases/${fiche.version}/ (${fiche.from ? `depuis la ${fiche.from} en service` : 'première version'}).`);
    if (remplacees.length) console.log(`Elle remplace la version préparée ${remplacees.join(', ')}, jamais mise en service.`);
    if (plan) direLePlan(plan);
  } else if (values['en-service']) {
    const fiche = declarerEnService(dossier, values['en-service']);
    console.log(`Version ${fiche.version} en service depuis le ${jour(fiche.inServiceAt)} : son archive ne bouge plus.`);
  } else {
    const versions = versionsArchivees(dossier);
    if (!versions.length) console.log('Aucune version livrée.');
    for (const v of versions) console.log(`${v.version} : ${v.status === 'inService' ? `en service depuis le ${jour(v.inServiceAt)}` : `préparée le ${jour(v.preparedAt)}`}`);
  }
} catch (e) {
  if (!(e instanceof ErreurMiseAJour)) throw e;
  console.error(`${e.message[0].toUpperCase()}${e.message.slice(1)}.`);
  if (e.anomalies) console.error(formaterAnomalies(e.anomalies));
  process.exit(1);
}
