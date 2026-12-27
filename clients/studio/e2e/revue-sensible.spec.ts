// Changements sensibles : l'avant et l'après, l'effet sur le jeu d'essai, les scénarios qui cassent et leur cause.
// Et le parcours 4 mesuré avant la refonte (docs/design/refonte-studio/mesures-depart.md) : 6 clics au plus.
import { expect, test, verifier } from './outils';

test.use({ projet: 'epreuve-cloisonnement', aPart: 'revue-sensible' });
test.describe.configure({ mode: 'serial' });

const M = { module: 'acces' };
const URGENTE = { op: 'ajouterAttribut', ...M, entite: 'DemandeAcces', attribut: 'urgente', definition: { type: 'boolean', label: 'Urgente', default: false }, pourquoi: 'Demandes urgentes.' };
const PORTEE = { op: 'definirPortee', ...M, role: 'responsable-materiel', portee: 'all', pourquoi: 'Suivre tous les sites.' };
const DROITS = { op: 'modifierDroits', ...M, role: 'responsable-materiel', entite: 'Equipement', acces: 'write', pourquoi: 'Suivre les équipements.' };
const REGLE = { op: 'modifierRegle', ...M, regle: 'prevenanceRespectee', changements: { expr: { or: [{ var: 'urgente' }, { '>=': [{ daysBetween: [{ today: [] }, { var: 'dateAcces' }] }, { setting: 'delaiPrevenance' }] }] } }, pourquoi: 'Partir le lendemain.' };
const proposition = (operations: unknown[]) => ({ demande: 'Une demande urgente doit pouvoir partir pour le lendemain.', perimetre: [M], operations });

test('un scénario qui casse mène au choix qui en est la cause', async ({ page, studio }) => {
  const { id } = await studio.api('/api/propositions', proposition([URGENTE, PORTEE, REGLE, DROITS]));
  await studio.ouvrir(page, `#/propositions/${id}`);
  const portee = page.locator('#ligne-1');
  await expect(portee).toContainText(/Avant.*Sa structure.*Après.*Toutes les structures.*Pourquoi c'est signalé/s);
  await expect(portee).toContainText('Inès Robert de 4 à 6');
  await page.getByRole('button', { name: 'Tout garder' }).click();
  await expect(page.getByText('Il reste 3 choix à faire')).toBeVisible();
  const effet = page.getByRole('region', { name: 'Effet' });
  await effet.getByRole('radio', { name: /^Scénarios/ }).click();
  await expect(effet.getByRole('heading', { name: 'Ne passent plus' })).toBeVisible();
  await verifier(page, 'revue sensible');
  await effet.getByRole('button', { name: /^À cause de/ }).first().click();
  await expect(portee).toBeFocused();
  for (const i of [1, 2, 3]) await page.locator(`#ligne-${i}`).getByRole('radio', { name: 'Garder' }).click();
  // Un scénario rouge n'empêche pas le brouillon, et la page dit ce qu'il en coûtera.
  await expect(page.locator('.decision-barre')).toContainText('Le bon de livraison restera non conforme');
  await expect(page.getByRole('button', { name: 'Ajouter au brouillon' })).not.toHaveAttribute('aria-disabled', 'true');
  await portee.getByRole('radio', { name: 'Écarter' }).click();
  await expect(effet.getByText(/^(\d+) réussis sur \1$/)).toBeVisible();
  await expect(page.locator('.decision-barre')).toContainText('3 lignes gardées sur 4');
});

for (const largeur of [1360, 390]) test(`parcours 4 : la proposition d'un agent, acceptée en partie (${largeur} px)`, async ({ page, studio }) => {
  const { id } = await studio.api('/api/propositions', proposition([URGENTE, PORTEE, DROITS].map((o) => ('attribut' in o ? { ...o, attribut: `urgente${largeur}` } : o))));
  await page.setViewportSize({ width: largeur, height: 860 });
  let clics = 0;
  const clic = async (l: any) => { await l.click(); clics += 1; };
  await studio.ouvrir(page, '#/modele/objets');
  if (largeur < 720) await clic(page.getByRole('button', { name: /menu/i }).first());
  await clic(page.getByRole('link', { name: /^Changements/ }));
  await clic(page.locator(`main a[href="#/propositions/${id}"]`));
  for (const [i, choix] of [[0, 'Garder'], [1, 'Écarter'], [2, 'Garder']] as const) await clic(page.locator(`#ligne-${i}`).getByRole('radio', { name: choix }));
  await clic(page.getByRole('button', { name: 'Ajouter au brouillon' }));
  await expect(page.getByText(/^Acceptée le/)).toBeVisible();
  console.log(`parcours 4, ${largeur} px : ${clics} clics`);
  expect(clics).toBeLessThanOrEqual(largeur < 720 ? 7 : 6);
});
