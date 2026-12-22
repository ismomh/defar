#!/usr/bin/env node
// Versions livrées d'une application en service (docs/conception-mise-a-jour.md) :
//   npm run mettre-a-jour -- <projet>                              ce qui est en service, ce qui est préparé
//   npm run mettre-a-jour -- <projet> --preparer [--catalogue …]   archive la version que porte app.json et dit
//                                                                  ce que devient l'application en service (--json : le plan)
//   npm run mettre-a-jour -- <projet> --plan [--json]             le plan de la version préparée, ses questions numérotées
//   npm run mettre-a-jour -- <projet> --decider <n>=<choix>[=<valeur>] --par "<nom>" [--perte-confirmee]
//                                                                  répond à la question n du plan
//   npm run mettre-a-jour -- <projet> --en-service <version>       la déclare en service : elle ne bouge plus
import { parseArgs } from 'node:util';
import { formaterAnomalies } from '../src/anomalies.js';
import { ErreurDecision } from '../src/mise-a-jour/decisions.js';
import { deciderMiseAJour, declarerEnService, ErreurMiseAJour, planPrepare, preparerVersion, versionsArchivees } from '../src/mise-a-jour/versions.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    catalogue: { type: 'string', short: 'c' }, preparer: { type: 'boolean' }, plan: { type: 'boolean' }, decider: { type: 'string' }, par: { type: 'string' },
    'perte-confirmee': { type: 'boolean' }, 'en-service': { type: 'string' }, json: { type: 'boolean' },
  },
});
if (positionals.length !== 1 || ['preparer', 'plan', 'decider', 'en-service'].filter((o) => values[o] !== undefined).length > 1) {
  console.error('Usage : npm run mettre-a-jour -- <dossier-du-projet> [--preparer [--catalogue <dossier>] [--json] | --plan [--json] | --decider <n>=<choix>[=<valeur>] --par "<nom>" [--perte-confirmee] | --en-service <version>]');
  process.exit(2);
}
const [dossier] = positionals;
const TITRES = { automatic: 'Automatique', none: 'Sans effet sur les données' };
/** Questions du plan, répondues ou non : leur rang, que les réponses ne changent pas, sert à répondre. */
const questionsDe = (plan) => plan.lines.filter((l) => l.question);
function direLePlan(plan) {
  const { lines } = plan;
  if (!lines.length) console.log('\nLe modèle n\'a pas changé.');
  const questions = questionsDe(plan);
  if (questions.length) console.log(`\nÀ décider (${plan.pending} sans réponse sur ${questions.length})`);
  questions.forEach((l, i) => {
    console.log(`  ${i + 1}. ${l.text}${l.module ? ` [${l.module}]` : ''}`);
    const { decision: d } = l;
    if (d) console.log(`     Décidé : ${l.choices.find((c) => c.choice === d.choice).label}${d.value === undefined ? '' : ` (${d.value})`}, par ${d.by}`);
    else for (const c of l.choices) console.log(`     ${c.choice}${c.value ? '=<valeur>' : ''} : ${c.label}${c.proposed ? ' (proposé)' : ''}${c.loss ? ' (perte)' : ''}`);
  });
  for (const [effet, titre] of Object.entries(TITRES)) {
    const siennes = lines.filter((l) => l.effect === effet && !l.question);
    if (siennes.length) console.log(`\n${titre} (${siennes.length})\n${siennes.map((l) => `  - ${l.text}${l.module ? ` [${l.module}]` : ''}`).join('\n')}`);
  }
}
/** Valeur donnée en ligne de commande : nombre ou oui/non quand elle s'écrit ainsi et que le champ n'est pas un texte. */
function valeurLue(texte, element, modele) {
  const i = element.lastIndexOf('.');
  const type = modele.entities[element.slice(0, i)]?.members[element.slice(i + 1)]?.type;
  if (['integer', 'decimal', 'amount'].includes(type) && texte.trim() !== '' && Number.isFinite(Number(texte))) return Number(texte);
  return type === 'boolean' && ['true', 'false'].includes(texte) ? texte === 'true' : texte;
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
  } else if (values.plan || values.decider !== undefined) {
    const prepare = planPrepare(dossier);
    if (!prepare) throw new ErreurMiseAJour('aucune mise à jour n\'est préparée : lancez d\'abord --preparer', 'version-inconnue');
    let { plan } = prepare;
    if (values.decider !== undefined) {
      const [, numero, choix, valeur] = /^(\d+)=([A-Za-z]+)(?:=(.*))?$/s.exec(values.decider) ?? [];
      const ligne = questionsDe(plan)[Number(numero) - 1];
      if (!ligne) throw new ErreurMiseAJour('--decider attend le numéro d\'une question du plan et un choix, par exemple 1=keep', 'question-inconnue');
      ({ plan } = deciderMiseAJour(dossier, {
        question: ligne.question, choix, par: values.par, confirmePerte: values['perte-confirmee'] ?? false,
        ...(valeur === undefined ? {} : { valeur: valeurLue(valeur, ligne.element, prepare.modeles.apres) }),
      }));
    }
    if (values.json) console.log(JSON.stringify(plan, null, 2));
    else direLePlan(plan);
  } else if (values['en-service']) {
    const fiche = declarerEnService(dossier, values['en-service']);
    console.log(`Version ${fiche.version} en service depuis le ${jour(fiche.inServiceAt)} : son archive ne bouge plus.`);
  } else {
    const versions = versionsArchivees(dossier);
    if (!versions.length) console.log('Aucune version livrée.');
    for (const v of versions) console.log(`${v.version} : ${v.status === 'inService' ? `en service depuis le ${jour(v.inServiceAt)}` : `préparée le ${jour(v.preparedAt)}`}`);
  }
} catch (e) {
  if (!(e instanceof ErreurMiseAJour) && !(e instanceof ErreurDecision)) throw e;
  console.error(`${e.message[0].toUpperCase()}${e.message.slice(1)}.`);
  if (e.anomalies) console.error(formaterAnomalies(e.anomalies));
  process.exit(1);
}
