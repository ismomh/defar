#!/usr/bin/env node
// Mesure l'assistant du studio sur dix demandes fictives. PAYANT : chaque essai appelle l'API d'Anthropic.
//   npm run evaluer-assistant -- --cout-max <USD> [--essais 3] [--cas <id>]… [--modele <m>] [--effort <e>]
//     [--operations a-la-demande] [--depot <autre version extraite>] [--sortie <fichier.json>]
//   npm run evaluer-assistant -- --lister
//   npm run evaluer-assistant -- --comparer <mesure.json> <mesure.json>…      (ces deux formes ne coûtent rien)
// La clé est lue dans ANTHROPIC_API_KEY. Mode d'emploi : evaluations/assistant/README.md.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chargerPlateforme, mesurer, RACINE } from '../evaluations/assistant/banc.js';
import { creerBudget } from '../evaluations/assistant/budget.js';
import { CAS } from '../evaluations/assistant/cas.js';
import { manques, rapport } from '../evaluations/assistant/rapport.js';
import { MODELE_PAR_DEFAUT, TARIFS } from '../src/assistant/moteurs/api.js';

const USAGE = 'Usage : npm run evaluer-assistant -- --cout-max <USD> [--essais <n>] [--cas <id>]… [--modele <modèle>] [--effort <effort>] [--operations a-la-demande] [--depot <dossier>] [--sortie <fichier.json>] | --lister | --comparer <mesure.json>…';
const refuser = (message) => { console.error(`${message}\n${USAGE}`); process.exit(2); };

let lus;
try {
  lus = parseArgs({
    allowPositionals: true,
    options: {
      'cout-max': { type: 'string' }, essais: { type: 'string', default: '3' }, cas: { type: 'string', multiple: true }, modele: { type: 'string', default: MODELE_PAR_DEFAUT },
      effort: { type: 'string', default: 'high' }, operations: { type: 'string', default: 'completes' }, depot: { type: 'string' }, sortie: { type: 'string' },
      lister: { type: 'boolean' }, comparer: { type: 'boolean' },
    },
  });
} catch (e) { refuser(e.message); }
const { values, positionals } = lus;

if (values.lister) {
  for (const c of CAS) console.log(`${c.id.padEnd(26)} ${c.titre} (${c.projet})`);
  process.exit(0);
}
if (values.comparer) {
  if (!positionals.length) refuser('Aucune mesure à comparer.');
  console.log(rapport(positionals.map((f) => JSON.parse(readFileSync(f, 'utf8')))));
  process.exit(0);
}
if (positionals.length) refuser(`Argument inattendu : ${positionals[0]}`);
const coutMax = Number(values['cout-max']);
if (!(coutMax > 0)) refuser('--cout-max est obligatoire : la dépense totale à ne pas dépasser, en USD.');
const essais = Number(values.essais);
if (!Number.isInteger(essais) || essais < 1) refuser('--essais attend un entier positif.');
if (!TARIFS[values.modele]) refuser(`Le modèle « ${values.modele} » n'a pas de tarif connu : le plafond ne pourrait pas être tenu (${Object.keys(TARIFS).join(', ')}).`);
if (!['completes', 'a-la-demande'].includes(values.operations)) refuser('--operations attend « completes » ou « a-la-demande ».');
if (values.depot && values.operations !== 'completes') refuser('--operations a-la-demande ne se mesure que sur ce dépôt : une version d\'avant l\'ignorerait.');
const inconnus = (values.cas ?? []).filter((id) => !CAS.some((c) => c.id === id));
if (inconnus.length) refuser(`Cas inconnu : ${inconnus.join(', ')} (--lister donne la liste).`);
if (!process.env.ANTHROPIC_API_KEY) refuser('ANTHROPIC_API_KEY n\'est pas définie.');

const depot = resolve(values.depot ?? RACINE);
let version = 'version inconnue';
try { version = execFileSync('git', ['-C', depot, 'describe', '--always', '--dirty'], { encoding: 'utf8' }).trim(); } catch { /* dossier sans Git */ }
const condition = { version, modele: values.modele, effort: values.effort, operations: values.operations };
const sortie = resolve(values.sortie ?? join(RACINE, 'evaluations/assistant/resultats', `${new Date().toISOString().replace(/[:.]/g, '-')}.json`));
mkdirSync(dirname(sortie), { recursive: true });
const ecrire = (mesure) => writeFileSync(sortie, `${JSON.stringify(mesure, null, 2)}\n`);

const plateforme = await chargerPlateforme(depot);
const moteur = plateforme.creerMoteurIA('api', { modele: values.modele, effort: values.effort, operations: values.operations, base: 'https://api.anthropic.com' });
const budget = creerBudget({ coutMax });
const remettre = budget.installer();
try {
  const mesure = await mesurer({
    cas: CAS.filter((c) => !values.cas || values.cas.includes(c.id)), essais, budget, condition, plateforme, moteur,
    // Écrite après chaque essai : une mesure interrompue garde ce qu'elle a payé.
    suivre: ({ mesure: m, cas, essai, resultat: r }) => {
      ecrire(m);
      console.error(`${r.reussi ? 'réussi    ' : 'non réussi'} ${cas.titre}, essai ${essai} : ${r.tours} tours, ${r.duree} s, ${r.cout.toFixed(2)} USD (${budget.depense.toFixed(2)} sur ${coutMax})${r.reussi ? '' : ` : ${manques(r)}`}`);
    },
  });
  ecrire(mesure);
  console.log(`${rapport([mesure])}\n\nMesure écrite dans ${sortie}`);
  process.exitCode = mesure.interrompue ? 1 : 0;
} finally {
  remettre();
}
