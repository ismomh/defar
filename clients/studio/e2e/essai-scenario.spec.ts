// « En faire un scénario » : ce qu'on a fait dans l'application à l'essai devient un scénario, vert dès le premier passage.
import { expect, test, verifier } from './outils';

test.use({ projet: 'gestion-salles', aPart: 'essai-scenario' });

const DATA = '/api/data/reservations/Reservation';
const agir = async (url: string, qui: string, methode: string, chemin: string, corps?: unknown) => {
  const r = await fetch(`${url}${chemin}`, { method: methode, headers: { authorization: `Basic ${btoa(`${qui}:x`)}`, 'content-type': 'application/json' }, ...(corps ? { body: JSON.stringify(corps) } : {}) });
  return r.status === 204 ? null : r.json();
};

test('les gestes d\'un essai deviennent un scénario : écarter une erreur, confirmer ce qui doit rester vrai', async ({ page, studio }) => {
  await studio.ouvrir(page, '#/modele/scenarios?nouveau=reservations/reserver-salle&essai=1');
  await expect(page.getByText('Aucun geste à reprendre')).toBeVisible();

  const { url } = await studio.api('/api/essayer', {});
  const salle = (await agir(url, 'awa', 'GET', '/api/data/reservations/Salle')).items.find((s: any) => s.nom === 'Baobab').id;
  const valeurs = { objet: 'Point d\'équipe', salle, debut: '2027-01-11T09:00:00Z', fin: '2027-01-11T10:00:00Z', participants: 4 };
  await agir(url, 'awa', 'POST', DATA, { ...valeurs, salle: null });
  const { id } = await agir(url, 'awa', 'POST', DATA, valeurs);
  await agir(url, 'awa', 'POST', `${DATA}/${id}/transitions/soumettre`, {});
  await agir(url, 'awa', 'POST', `${DATA}/${id}/transitions/valider`, {});

  await studio.ouvrir(page, '#/modele/scenarios');
  await page.reload();
  await expect(page.getByText('Votre dernier essai compte 4 gestes')).toBeVisible();
  await page.getByRole('link', { name: 'En faire un scénario' }).click();
  const f = page.getByRole('form', { name: 'Nouveau scénario' });
  await expect(f.getByRole('listitem', { name: /^Geste/ })).toHaveCount(4);
  await verifier(page, 'scénario depuis l\'essai');
  if (process.env.DEFAR_CAPTURES) for (const [nom, width, sombre] of [['1360-clair', 1360, false], ['1360-sombre', 1360, true], ['1024-clair', 1024, false], ['390-sombre', 390, true]] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: sombre ? 'dark' : 'light' });
    await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/essai-scenario-${nom}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1360, height: 900 });

  // Écarter la création écarte ce qui en dépend ; la reprendre le ramène.
  const geste = (n: number) => f.getByRole('listitem', { name: new RegExp(`^Geste ${n}`) });
  await geste(2).getByRole('checkbox').first().press('Space');
  await expect(geste(3)).toContainText('Écarté avec le geste 2');
  await geste(2).getByRole('checkbox').first().press('Space');
  await expect(geste(3)).not.toContainText('Écarté');
  await geste(1).getByRole('checkbox').first().press('Space');
  await expect(f.getByRole('listitem', { name: 'Geste 1, écarté' })).toBeVisible();
  await expect(f.getByRole('region', { name: 'Vos gestes' })).toHaveAttribute('aria-busy', 'false');

  await expect(geste(3).getByRole('checkbox', { name: /Statut/ })).toBeChecked();
  await f.getByRole('button', { name: 'Créer le scénario' }).click();
  await expect(f.getByText('Ce champ est obligatoire.').first()).toBeVisible();
  await f.getByRole('textbox', { name: /^Ce que montre le scénario/ }).fill('Awa ne valide pas sa propre demande');
  await f.getByRole('button', { name: 'Créer le scénario' }).click();
  await expect(page.getByRole('textbox', { name: 'Ce que montre le scénario' })).toHaveValue('Awa ne valide pas sa propre demande');
  await page.getByRole('button', { name: 'Jouer', exact: true }).click();
  await expect(page.getByRole('listitem', { name: 'Étape 3, verte' })).toBeVisible();
  const d = await studio.api('/api/modele/element?sorte=scenario&module=reservations&fonctionnalite=reserver-salle&nom=awa-ne-valide-pas-sa-propre-demande');
  expect(d.definition.steps).toMatchObject([
    { as: 'awa', create: 'Reservation', with: { salle: 'Baobab', debut: '2027-01-11T09:00', participants: 4 } },
    { transition: 'soumettre', expect: { values: { statut: 'SOUMISE' } } },
    { transition: 'valider', expect: { refused: 'transition-forbidden' } },
  ]);
});
