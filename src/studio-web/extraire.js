// Processus à part pour ouvrir une archive reçue (docs/studio-web.md) : une archive faite pour coûter cher n'arrête que
// lui. Lancé par passerelle.js : argument { archive, dossier, catalogue, taille (octets) } ; rend un objet JSON sur sa sortie.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { extraireArchive } from '../archive.js';
import { ouvrirEspace } from '../espace.js';
import { compteursParModule, elementsDuModele } from '../studio/index-modele.js';

const { archive, dossier, catalogue, taille } = JSON.parse(process.argv[2]);
/** Ce que la personne lit avant d'accepter : le nom, la version, ce que le projet contient et ce sur quoi il s'appuie. */
function decrire(version) {
  const { label, modules } = JSON.parse(readFileSync(join(dossier, 'app.json'), 'utf8'));
  const total = { entites: 0, cycles: 0, ecrans: 0, roles: 0 };
  for (const m of compteursParModule(elementsDuModele(ouvrirEspace(dossier, { catalogue, tolerant: true })))) if ((modules?.local ?? []).includes(m.module)) for (const k of Object.keys(total)) total[k] += m[k];
  const partages = (modules?.catalog ?? []).map(({ name }) => JSON.parse(readFileSync(join(catalogue, name, 'module.json'), 'utf8')).label ?? name);
  return { libelle: label, version, ...total, partages };
}

try {
  const { version, ...rendu } = await extraireArchive(readFileSync(archive), dossier, { catalogue, taille, decompressee: taille });
  process.stdout.write(JSON.stringify({ rendu: { ...rendu, contenu: decrire(version) } }));
} catch (e) {
  if (e?.name !== 'ErreurArchive') { console.error(e); process.exitCode = 1; } else process.stdout.write(JSON.stringify({ refus: { message: e.message, code: e.code, details: e.refus } }));
}
