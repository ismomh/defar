// Exemples de référence dont une réaction codée à la main est remplacée par une action en phrases
// (docs/conception-actions-metier.md, section 5) : copies temporaires, les exemples du dépôt ne changent qu'à
// l'étape 5. cibles/spring-react/outils/modeles-actions.mjs en tire aussi les modèles de test du socle Java.
// - suivi-achats : engager le budget d'une demande approuvée, en même temps que l'approbation si bloquant ;
// - gestion-salles : libérer les salles d'un agent parti, après coup.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CATALOGUE = fileURLToPath(new URL('../../examples/catalogue', import.meta.url));
const EXEMPLES = fileURLToPath(new URL('../../examples', import.meta.url));

const v = (nom) => ({ var: nom });
const self = (nom) => ({ self: nom });
const egal = (a, b) => ({ '==': [a, b] });

export const ENGAGER = {
  label: 'Engager le budget',
  entity: 'achats:DemandeAchat',
  steps: [
    { check: { exists: 'Engagement', where: egal(v('demande'), self('id')), then: 'stop' } },
    { find: {
      entity: 'LigneBudgetaire',
      as: 'ligne',
      where: { and: [
        egal(v('exercice.ouvert'), true),
        { '<=': [v('exercice.debut'), { today: [] }] },
        { '>=': [v('exercice.fin'), { today: [] }] },
        egal(v('categorie'), self('categorie')),
      ] },
      upward: { field: 'structure', from: 'demandeur.structure' },
      orElse: { refuse: 'Aucune ligne budgétaire ouverte pour cette catégorie' },
    } },
    { create: { entity: 'Engagement', set: { objet: self('objet'), montant: self('total'), ligne: { found: 'ligne' }, demande: self('id') } } },
  ],
};

export const LIBERER = {
  label: 'Libérer les salles',
  entity: 'rh-socle:Agent',
  steps: [
    { delete: { entity: 'Reservation', where: { and: [egal(v('demandeur'), self('id')), egal(v('statut'), 'BROUILLON')] } } },
    { advance: {
      entity: 'Reservation',
      where: { and: [egal(v('demandeur'), self('id')), { in: [v('statut'), ['SOUMISE', 'VALIDEE']] }, { '>': [v('debut'), { now: [] }] }] },
      transition: 'annuler',
    } },
  ],
};

const lire = (f) => JSON.parse(readFileSync(f, 'utf8'));
const ecrire = (f, x) => writeFileSync(f, `${JSON.stringify(x, null, 2)}\n`);

/** Copie temporaire d'un exemple : { dossier, lire, ecrire, effacer }. */
export function copie(exemple) {
  const racine = mkdtempSync(join(tmpdir(), 'defar-actions-'));
  const dossier = join(racine, exemple);
  cpSync(join(EXEMPLES, exemple), dossier, { recursive: true });
  return {
    dossier,
    lire: (f) => lire(join(dossier, f)),
    ecrire: (f, x) => ecrire(join(dossier, f), x),
    changer: (f, fn) => { const x = lire(join(dossier, f)); fn(x); ecrire(join(dossier, f), x); },
    effacer: () => rmSync(racine, { recursive: true, force: true }),
  };
}

const declarer = (p, chemin, nom, def) => p.ecrire(`${chemin}/actions.json`, { $schema: 'https://fabrique.local/schemas/actions/v1.json', actions: { [nom]: def } });

/** suivi-achats, budget engagé par une action ; bloquant : en même temps que l'approbation, avec l'accord d'achats. */
export function achatsAvecAction({ bloquant = true, action = ENGAGER } = {}) {
  const p = copie('suivi-achats');
  const f = 'modules/budget/features/suivre-budget';
  declarer(p, f, 'engager-budget', action);
  p.changer(`${f}/subscriptions.json`, (d) => {
    Object.assign(d.subscriptions[0], { reaction: { run: 'engager-budget' }, ...(bloquant ? { blocking: true } : {}) });
  });
  // Un événement simulé qui lance une action nomme sa fiche (on) : ceux qui n'en nomment aucune, et ce qui les suit, sont retirés.
  p.changer(`${f}/scenarios.json`, (d) => {
    for (const s of d.scenarios) {
      const rang = s.steps.findIndex((x) => x.emit === 'achats:DemandeApprouvee' && !x.on);
      if (rang >= 0) s.steps.splice(rang);
    }
  });
  p.changer('app.json', (d) => { (d.activations ??= {}).organization = true; });
  if (bloquant) p.changer('modules/achats/module.json', (d) => { d.exports.blockingEvents = ['DemandeApprouvee']; });
  return p;
}

/** gestion-salles, salles d'un agent parti libérées par une action. */
export function sallesAvecAction() {
  const p = copie('gestion-salles');
  const f = 'modules/reservations/features/reserver-salle';
  p.changer(`${f}/subscriptions.json`, (d) => { d.subscriptions.find((x) => x.id === 'liberer-salles-agent-parti').reaction = { run: 'liberer-salles' }; });
  p.changer(`${f}/scenarios.json`, (d) => {
    for (const s of d.scenarios) for (const e of s.steps) if (e.emit === 'rh-socle:AgentParti') e.on = { entity: 'rh-socle:Agent', key: e.with.matricule };
  });
  declarer(p, f, 'liberer-salles', LIBERER);
  return p;
}
