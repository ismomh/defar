#!/usr/bin/env node
// Extrait le registre des composants de la librairie de wireframes wf (ismomh/wf) depuis son
// wf-app.schema.json, pour que le validateur connaisse les composants, attributs, slots et icônes disponibles.
// Usage : node scripts/importer-wf.mjs <chemin/vers/wf-app.schema.json> <version-wf> [--depot <clone de wf>]
// Consigne aussi les empreintes sha384 (intégrité des sous-ressources) de lib/wf.js et lib/wf.css à
// l'étiquette v<version> du clone (par défaut, celui qui contient le schéma) : ce sont les fichiers que sert
// le CDN (cdn.jsdelivr.net/gh/ismomh/wf@<version>/lib/), et le studio comme les maquettes les exigent
// (attributs integrity) pour qu'un fichier modifié sur le CDN ne s'exécute pas.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values: options, positionals } = parseArgs({ allowPositionals: true, options: { depot: { type: 'string' } } });
const [source, version] = positionals;
if (!source || !version) {
  console.error('Usage : node scripts/importer-wf.mjs <wf-app.schema.json> <version-wf> [--depot <clone de wf>]');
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

// Empreintes des fichiers de l'étiquette (git show v<version>:lib/…), pas de la copie de travail.
const depot = options.depot ?? dirname(source);
const empreinte = (fichier) => {
  for (const etiquette of [`v${version}`, version]) {
    try {
      const contenu = execFileSync('git', ['-C', depot, 'show', `${etiquette}:lib/${fichier}`], { maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
      return `sha384-${createHash('sha384').update(contenu).digest('base64')}`;
    } catch { /* étiquette suivante */ }
  }
  console.error(`! lib/${fichier} introuvable à l'étiquette v${version} de ${depot} : donnez le clone de wf avec --depot`);
  process.exit(1);
};
const integrite = { 'wf.js': empreinte('wf.js'), 'wf.css': empreinte('wf.css') };

const registre = {
  $comment: 'Généré par scripts/importer-wf.mjs : ne pas modifier à la main.',
  version,
  source: 'https://github.com/ismomh/wf',
  integrite,
  attributsGlobaux,
  composants,
  icones,
};
const cible = fileURLToPath(new URL('../src/wf-registre.json', import.meta.url));
writeFileSync(cible, `${JSON.stringify(registre, null, 2)}\n`);
console.log(`${Object.keys(composants).length} composants et ${icones.length} icônes wf ${version} écrits dans src/wf-registre.json`);
