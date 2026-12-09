// Déclare un parcours par scénario d'acceptation d'une application d'exemple : le scénario est joué
// à l'écran par le joueur (../joueur.ts), et le détail de ce qui a été fait et vu à l'écran est joint
// au résultat du parcours (pièce « couverture »).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from '../outils';
import { Joueur, type Scenario } from '../joueur';

const racine = fileURLToPath(new URL('../../../..', import.meta.url));

/** Modèle résolu et jeu d'essai (scénarios compris) d'une application d'exemple. */
export function resoudre(application: string): { modele: Record<string, unknown>; essai: { scenarios: Scenario[] } & Record<string, unknown> } {
  const sortie = mkdtempSync(join(tmpdir(), `defar-${application}-`));
  execFileSync('node', ['bin/resoudre.js', `examples/${application}`, '-c', 'examples/catalogue', '--sortie', sortie], { cwd: racine, stdio: 'pipe' });
  const lire = (nom: string) => JSON.parse(readFileSync(join(sortie, nom), 'utf8'));
  return { modele: lire('modele.json'), essai: lire('essai.json') };
}

export function declarerScenarios(application: string): void {
  const { modele, essai } = resoudre(application);
  for (const scenario of essai.scenarios) {
    test(`scénario ${scenario.id} — ${scenario.label}`, async ({ page, request, console: messages }, info) => {
      test.setTimeout(240_000);
      const toleres: { status: number; adresse?: string }[] = [];
      const joueur = new Joueur(page, request, modele, essai, (status, adresse) => { toleres.push({ status, adresse }); });
      await joueur.preparer(scenario);
      try {
        for (const [i, etape] of scenario.steps.entries()) {
          await test.step(`étape ${i + 1}${etape.label ? ` — ${etape.label}` : ''}`, () => joueur.jouer(etape, i + 1));
        }
      } finally {
        const couverture = { application, scenario: scenario.id, label: scenario.label, etapes: scenario.steps.length, constats: joueur.constats };
        const dossier = process.env.DEFAR_COUVERTURE;
        if (dossier) {
          mkdirSync(dossier, { recursive: true });
          writeFileSync(join(dossier, `${application}--${scenario.id.replace(':', '--')}.json`), JSON.stringify(couverture, null, 2));
        }
        await info.attach('couverture', { body: JSON.stringify(couverture, null, 2), contentType: 'application/json' });
      }
      // Les refus attendus du serveur (404 d'un enregistrement invisible, 409, 422…) sont consignés par le
      // navigateur dans sa console : eux seuls sont admis.
      const admis = (m: string) => toleres.some((t) => m.includes(`status of ${t.status}`) && (!t.adresse || m.includes(t.adresse)));
      const restants = messages.filter((m) => !admis(m));
      messages.length = 0;
      messages.push(...restants);
    });
  }
}
