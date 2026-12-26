// Fabrication d'essai (src/studio-web/fabrique-travailleur.js) : mêmes échanges, sans Java ni Maven. Le bon vient de
// l'exécution de référence, dit de la cible de production. Le dossier « consignes » de la fabrique règle la suite :
// lent (attend d'être tué), panne (s'arrête sans résultat), scenario (la première attente du premier scénario devient fausse).
import { cpSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fabriquer } from '../../src/fabrication/chaine.js';

const { demande, travail, sortie } = JSON.parse(process.argv[2]);
const consigne = (nom) => existsSync(join(travail, '..', 'consignes', nom));
mkdirSync(join(sortie, 'migrations'), { recursive: true });
if (consigne('panne')) process.exit(1);
const suivre = (l) => process.send({ rang: l.rang, statut: l.statut, resume: l.resume ?? null });
if (consigne('scenario')) {
  const f = join(demande, 'projet/modules/reservations/features/reserver-salle/scenarios.json');
  const doc = JSON.parse(readFileSync(f, 'utf8'));
  doc.scenarios[0].steps[0].expect.values.statut = 'VALIDEE';
  writeFileSync(f, JSON.stringify(doc));
}
const bon = await fabriquer({ dossierProjet: join(demande, 'projet'), catalogue: join(import.meta.dirname, '../../examples/catalogue'), suivre });
while (consigne('lent')) await new Promise((ok) => { setTimeout(ok, 100); });
bon.cible.nom = 'spring-react';
writeFileSync(join(sortie, 'bon.json'), JSON.stringify(bon));
const { name, version } = JSON.parse(readFileSync(join(demande, 'projet/app.json'), 'utf8'));
const rendre = (r) => { writeFileSync(join(sortie, 'resultat.json'), JSON.stringify(r)); process.disconnect(); };
if (!/^conforme/.test(bon.verdict)) rendre({ etat: 'echec', message: null });
else {
  const avant = existsSync(join(demande, 'migrations'));
  if (avant) cpSync(join(demande, 'migrations'), join(sortie, 'migrations'), { recursive: true });
  const n = avant ? 2 : 1;
  writeFileSync(join(sortie, `migrations/V${n}__${avant ? 'version' : 'initiale'}.sql`), `-- ${version}\n`);
  writeFileSync(join(sortie, `migrations/V${n}.modele.json`), '{}');
  const nom = `${name}-${version}.zip`;
  writeFileSync(join(sortie, nom), `application ${version}`);
  rendre({ etat: 'prete', nom, taille: statSync(join(sortie, nom)).size, empreinte: 'a'.repeat(64), image: 'sha256:0' });
}
