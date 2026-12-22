// Processus à part pour ouvrir une archive reçue (docs/studio-web.md) : une archive faite pour coûter cher n'arrête que
// lui. Lancé par passerelle.js : argument { archive, dossier, catalogue, taille (octets) } ; rend un objet JSON sur sa sortie.
import { readFileSync } from 'node:fs';
import { extraireArchive } from '../archive.js';

const { archive, dossier, catalogue, taille } = JSON.parse(process.argv[2]);
try {
  process.stdout.write(JSON.stringify({ rendu: await extraireArchive(readFileSync(archive), dossier, { catalogue, taille, decompressee: taille }) }));
} catch (e) {
  if (e?.name !== 'ErreurArchive') { console.error(e); process.exitCode = 1; } else process.stdout.write(JSON.stringify({ refus: { message: e.message, details: e.refus } }));
}
