#!/usr/bin/env node
// Extrait le registre des composants de la librairie de wireframes wf (ismomh/wf) depuis son
// wf-app.schema.json, pour que le validateur connaisse les composants, attributs, slots et icônes disponibles.
// Usage : node scripts/importer-wf.mjs <chemin/vers/wf-app.schema.json> <version-wf>
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const [source, version] = process.argv.slice(2);
if (!source || !version) {
  console.error('Usage : node scripts/importer-wf.mjs <wf-app.schema.json> <version-wf>');
  process.exit(2);
}
const schema = JSON.parse(readFileSync(source, 'utf8'));
// Composants du cœur (définition et inclusion de composites) : sans objet dans un écran de defar.
const COEUR = new Set(['wf-define', 'wf-import', 'wf-include']);

const composants = {};
let attributsGlobaux = null;
for (const [nom, def] of Object.entries(schema.$defs)) {
  if (!nom.startsWith('wf-') || COEUR.has(nom)) continue;
  const corps = def.anyOf.find((b) => b.type === 'object');
  const propres = Object.keys(corps.properties).filter((k) => k !== 'content' && k !== 'slots');
  const noms = corps.propertyNames.anyOf.find((x) => x.enum).enum;
  const globaux = noms.filter((k) => !Object.hasOwn(corps.properties, k));
  attributsGlobaux ??= globaux;
  const slots = corps.properties.slots?.properties ? Object.keys(corps.properties.slots.properties) : [];
  composants[nom] = { description: def.description, attributs: propres, slots };
}

// Icônes connues de la bibliothèque ($defs.icons, branche principale de wf après la 0.7.1) : contrôle des attributs icon.
const icones = schema.$defs.icons?.enum ? [...schema.$defs.icons.enum].sort() : [];
if (!icones.length) console.warn('! wf-app.schema.json ne déclare pas la liste des icônes ($defs.icons) : registre sans icônes');

const registre = {
  $comment: 'Généré par scripts/importer-wf.mjs : ne pas modifier à la main.',
  version,
  source: 'https://github.com/ismomh/wf',
  attributsGlobaux,
  composants,
  icones,
};
const cible = fileURLToPath(new URL('../src/wf-registre.json', import.meta.url));
writeFileSync(cible, `${JSON.stringify(registre, null, 2)}\n`);
console.log(`${Object.keys(composants).length} composants et ${icones.length} icônes wf ${version} écrits dans src/wf-registre.json`);
