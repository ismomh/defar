// Une condition, une phrase (docs/conception-aider-l-analyste.md, section 1) : la même fenêtre près d'un bouton et d'un
// champ, son résultat sur les données d'essai, sa relecture, et le composeur qui reprend la phrase.
import { expect, test, verifier } from './outils';

test.use({ aPart: 'condition' });
const choisir = async (page: any, zone: any, label: string, option: string | RegExp) => { await zone.getByRole('button', { name: new RegExp(`${label}$`) }).first().click(); await page.getByRole('option', { name: option }).first().click(); };
const M = 'reservations';

test('un bouton : la phrase, son résultat, son nom tiré d\'elle, puis sa relecture', async ({ page, studio }) => {
  const cycle = { fonctionnalite: 'reserver-salle', nom: 'workflow' };
  const adresse = `/api/modele/element?sorte=cycle&module=${M}&fonctionnalite=${cycle.fonctionnalite}&nom=${cycle.nom}`;
  const t = (await studio.api(adresse)).definition.transitions.find((x: any) => !x.when && !x.system);
  const lire = async () => (await studio.api(adresse)).definition.transitions.find((x: any) => x.id === t.id).when;
  await studio.ouvrir(page, `#/modele/cycles/${M}/${cycle.fonctionnalite}/${cycle.nom}`);
  await page.getByRole('radio', { name: 'Liste' }).click();
  await page.getByRole('table', { name: /^Transitions/ }).getByRole('button', { name: t.label, exact: true }).click();
  const panneau = page.getByRole('complementary', { name: 'Détail' });
  await panneau.getByRole('button', { name: /^Écrire la condition…/ }).click();
  const d = page.getByRole('dialog', { name: `Montrer « ${t.label} » si` });
  const phrase = d.getByRole('group', { name: 'La condition, en phrase' });
  // Une phrase incomplète ne s'enregistre pas, et le dit.
  await choisir(page, phrase, 'Le champ', /^(Nombre de participants|Participants|Effectif)/);
  await phrase.getByRole('textbox', { name: 'Valeur' }).fill('');
  await d.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(d.getByText('Ce champ est obligatoire.')).toBeVisible();
  await phrase.getByRole('textbox', { name: 'Valeur' }).fill('5');
  const resultat = d.getByRole('region', { name: 'Sur vos données d\'essai' });
  await expect(resultat.getByRole('heading')).toContainText(/^Le bouton est montré pour \d+ .+ sur \d+$/);
  const avant = await resultat.getByRole('heading').textContent();
  await phrase.getByRole('textbox', { name: 'Valeur' }).fill('100000');
  await expect(resultat.getByRole('heading')).toContainText('pour 0 ');
  expect(avant).not.toContain('pour 0 ');
  await phrase.getByRole('button', { name: 'Ajouter « et »' }).click();
  await expect(phrase.getByRole('listitem')).toHaveCount(2);
  await verifier(page, 'phrase de deux lignes');
  await phrase.getByRole('button', { name: 'Retirer la ligne 2' }).click();
  await d.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(d).toBeHidden();
  await expect.poll(async () => Boolean((await lire())?.rule)).toBe(true);
  const regle = (await lire()).rule;
  // Le champ dit la phrase ; rouverte, elle se relit, et son nom la suit.
  await expect(panneau.getByRole('button', { name: /dépasse 100 000.* Condition$/ })).toBeVisible();
  await panneau.getByRole('button', { name: /^Modifier la condition…/ }).click();
  await expect(phrase.getByRole('textbox', { name: 'Valeur' })).toHaveValue('100000');
  await phrase.getByRole('textbox', { name: 'Valeur' }).fill('12');
  await d.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(panneau.getByRole('button', { name: /dépasse 12.* Condition$/ })).toBeVisible();
  expect((await lire()).rule).toBe(regle);
  // Le composeur reprend la phrase.
  await panneau.getByRole('button', { name: /^Modifier la condition…/ }).click();
  if (process.env.DEFAR_CAPTURES) { await expect(resultat.getByRole('heading')).toBeVisible(); await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/condition.png` }); }
  await d.getByRole('button', { name: 'Ouvrir le composeur' }).click();
  await expect(page).toHaveURL(new RegExp(`${regle}\\?vue=composer`));
  expect((await studio.api('/api/anomalies')).erreurs).toBe(0);
});

test('un champ obligatoire seulement si : la contrainte s\'écrit et se relit depuis le champ', async ({ page, studio }) => {
  const lire = async () => (await studio.api(`/api/modele/element?sorte=entite&module=${M}&nom=Salle`)).definition;
  const nom = 'localisation';
  await studio.ouvrir(page, `#/modele/objets/${M}/Salle?panneau=membre:${nom}`);
  const fiche = await studio.api(`/api/modele/element?sorte=entite&module=${M}&nom=Salle`);
  const label = fiche.attributs.find((a: any) => a.nom === nom).label;
  const panneau = page.getByRole('complementary', { name: 'Détail' });
  if (!await panneau.isVisible()) await page.getByRole('button', { name: label, exact: true }).first().click();
  await panneau.getByRole('button', { name: /^Écrire la condition…/ }).click();
  const d = page.getByRole('dialog', { name: `Rendre « ${label} » obligatoire si` });
  await expect(d.getByRole('button', { name: 'Ouvrir le composeur' })).toHaveCount(0);
  const phrase = d.getByRole('group', { name: 'La condition, en phrase' });
  await choisir(page, phrase, 'Le champ', 'Capacité');
  await phrase.getByRole('textbox', { name: 'Valeur' }).fill('50');
  await d.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(d).toBeHidden();
  await expect.poll(async () => (await lire()).constraints?.find((c: any) => c.rule === 'requiredIf' && c.field === nom)?.when?.['>']?.[1]).toBe(50);
  await expect(panneau.getByText(/est obligatoire quand .*dépasse 50/)).toBeVisible();
  expect((await studio.api('/api/anomalies')).erreurs).toBe(0);
});
