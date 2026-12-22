#!/usr/bin/env node
// Versions livrées d'une application en service (docs/conception-mise-a-jour.md) :
//   npm run mettre-a-jour -- <projet>                              ce qui est en service, ce qui est préparé
//   npm run mettre-a-jour -- <projet> --preparer [--catalogue …]   archive la version que porte app.json
//   npm run mettre-a-jour -- <projet> --en-service <version>       la déclare en service : elle ne bouge plus
import { parseArgs } from 'node:util';
import { formaterAnomalies } from '../src/anomalies.js';
import { declarerEnService, ErreurMiseAJour, preparerVersion, versionsArchivees } from '../src/mise-a-jour/versions.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { catalogue: { type: 'string', short: 'c' }, preparer: { type: 'boolean' }, 'en-service': { type: 'string' } },
});
if (positionals.length !== 1 || (values.preparer && values['en-service'])) {
  console.error('Usage : npm run mettre-a-jour -- <dossier-du-projet> [--preparer [--catalogue <dossier>] | --en-service <version>]');
  process.exit(2);
}
const [dossier] = positionals;
const jour = (instant) => instant.slice(0, 10);
try {
  if (values.preparer) {
    const { fiche, remplacees } = await preparerVersion(dossier, { catalogue: values.catalogue });
    console.log(`Version ${fiche.version} préparée dans releases/${fiche.version}/ (${fiche.from ? `depuis la ${fiche.from} en service` : 'première version'}).`);
    if (remplacees.length) console.log(`Elle remplace la version préparée ${remplacees.join(', ')}, jamais mise en service.`);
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
