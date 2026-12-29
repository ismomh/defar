// Copies des applications d'exemple dont sept parties à implémenter sont dites par une expression, avec les huit mots
// de la capacité expressions/2 (docs/conception-regles-avancees.md, section 6). Les exemples eux-mêmes gardent leurs
// parties : elles éprouvent l'atelier et les cibles. Chaque copie doit passer tous les scénarios de l'original.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const EXEMPLES = fileURLToPath(new URL('../../examples/', import.meta.url));
export const CATALOGUE = join(EXEMPLES, 'catalogue');

const v = (x) => ({ var: x });
const soi = (x) => ({ self: x });
const eg = (a, b) => ({ '==': [a, b] });
const CLOSES = ['REJETEE', 'ANNULEE'];

/** Partie à implémenter → expression. Clé : fichier du module, puis chemin de l'objet qui porte toImplement. */
export const PARTIES = {
  'gestion-salles': [
    ['modules/reservations/features/reserver-salle/rules.json', ['rules', 'pasDeChevauchement'], {
      or: [
        { in: [v('statut'), CLOSES] },
        eg({ measure: ['count', 'Reservation', { and: [
          { '!=': [v('id'), soi('id')] },
          eg(v('salle'), soi('salle')),
          { '!': [{ in: [v('statut'), CLOSES] }] },
          { '<': [v('debut'), soi('fin')] },
          { '>': [v('fin'), soi('debut')] },
        ] }] }, 0),
      ],
    }],
  ],
  conges: [
    ['modules/conges/features/saisir-demandes/rules.json', ['rules', 'soldeSuffisant'], {
      or: [
        { '!=': [v('type'), 'ANNUEL'] },
        { in: [v('statut'), ['REFUSEE', 'ANNULEE']] },
        eg(v('joursOuvres'), null),
        { '<=': [
          { '+': [v('joursOuvres'), { measure: ['sum:joursOuvres', 'DemandeConge', { and: [
            { '!=': [v('id'), soi('id')] },
            eg(v('agent'), soi('agent')),
            eg(v('type'), 'ANNUEL'),
            { in: [v('statut'), ['SOUMISE', 'VALIDEE']] },
            { '>=': [v('dateDebut'), { startOf: ['year', soi('dateDebut')] }] },
            { '<=': [v('dateDebut'), { endOf: ['year', soi('dateDebut')] }] },
          ] }] }] },
          { measure: ['sum:droits', 'SoldeConge', { and: [eg(v('agent'), soi('agent')), eg(v('annee'), { datePart: ['year', soi('dateDebut')] })] }] },
        ] },
      ],
    }],
    ['modules/conges/features/tableau-de-bord/rules.json', ['rules', 'absencesDuMois'], {
      and: [
        eg(v('statut'), 'VALIDEE'),
        { '<=': [v('dateDebut'), { endOf: ['month', { today: [] }] }] },
        { '>=': [v('dateFin'), { startOf: ['month', { today: [] }] }] },
      ],
    }],
    ['modules/conges/domain.json', ['entities', 'SoldeConge', 'attributes', 'joursPris', 'computed'], {
      measure: ['sum:joursOuvres', 'DemandeConge', { and: [
        eg(v('agent'), soi('agent')), eg(v('type'), 'ANNUEL'), eg(v('statut'), 'VALIDEE'), eg({ datePart: ['year', v('dateDebut')] }, soi('annee')),
      ] }],
    }],
    ['modules/conges/domain.json', ['entities', 'DemandeConge', 'attributes', 'joursOuvres', 'computed'], {
      workingDays: [v('dateDebut'), v('dateFin'), { measure: ['list:date', 'JourFerie'] }],
    }],
  ],
  'suivi-achats': [
    ['modules/achats/features/demander-achat/rules.json', ['rules', 'lignesSansDoublon'], {
      unique: [{ map: [v('lignes'), { normalize: [v('designation')] }] }],
    }],
    ['modules/achats/domain.json', ['entities', 'DemandeAchat', 'attributes', 'joursOuvresAvantBesoin', 'computed'], {
      if: [
        eg(v('dateBesoin'), null), null,
        { '<=': [v('dateBesoin'), { today: [] }] }, 0,
        { '-': [{ workingDays: [{ today: [] }, v('dateBesoin')] }, { workingDays: [{ today: [] }, { today: [] }] }] },
      ],
    }],
  ],
};

/** Copie temporaire d'un exemple, parties réécrites. Rend { dossier, retirer }. */
export function sansCode(exemple) {
  const racine = mkdtempSync(join(tmpdir(), 'defar-sans-code-'));
  const dossier = join(racine, exemple);
  cpSync(join(EXEMPLES, exemple), dossier, { recursive: true });
  for (const [fichier, chemin, expr] of PARTIES[exemple]) {
    const document = JSON.parse(readFileSync(join(dossier, fichier), 'utf8'));
    const porteur = chemin.reduce((o, cle) => o[cle], document);
    delete porteur.toImplement;
    delete porteur.source; // ce que lit une partie à implémenter : sans objet pour une expression
    porteur.expr = expr;
    writeFileSync(join(dossier, fichier), `${JSON.stringify(document, null, 2)}\n`);
  }
  if (exemple === 'suivi-achats') {
    // Une règle à implémenter ne se juge qu'à la dernière étape d'un assistant ; dite par une expression, on sait
    // qu'elle ne lit que les lignes, et elle se juge à leur étape.
    const fichier = join(dossier, 'modules/achats/features/demander-achat/scenarios.json');
    const document = JSON.parse(readFileSync(fichier, 'utf8'));
    for (const etape of document.scenarios.find((s) => s.id === 'assistant-doublon-a-la-fin').steps) {
      etape.expect = { errors: [{ rule: 'lignesSansDoublon', step: 2 }] };
    }
    writeFileSync(fichier, `${JSON.stringify(document, null, 2)}\n`);
  }
  return { dossier, retirer: () => rmSync(racine, { recursive: true, force: true }) };
}
