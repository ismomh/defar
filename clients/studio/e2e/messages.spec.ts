// Prévenir la personne concernée, par son nom, après une action ou un délai (docs/conception-delais-et-destinataires.md).
import { expect, test, verifier } from './outils';

test.use({ projet: 'conges', aPart: 'messages' });

const M = 'conges';
const CYCLE = { sorte: 'cycle', module: M, fonctionnalite: 'saisir-demandes', nom: 'workflow' };
const choisir = async (page: any, zone: any, label: string, option: string | RegExp) => { await zone.getByRole('button', { name: new RegExp(`${label}( \\(obligatoire\\))?$`) }).first().click(); await page.getByRole('option', { name: option }).first().click(); };
const sain = (studio: any) => expect.poll(async () => (await studio.api('/api/anomalies')).erreurs).toBe(0);
const lire = (studio: any, e: any) => studio.api(`/api/modele/element?${new URLSearchParams(e)}`);

test('après une action : prévenir l\'agent, changer le message, puis ne plus prévenir', async ({ page, studio }) => {
  const transition = async () => (await lire(studio, CYCLE)).definition.transitions.find((t: any) => t.id === 'soumettre');
  const avant = (await transition()).onComplete ?? null;
  await studio.ouvrir(page, `#/modele/automatismes/@nouveau?module=${M}`);
  await choisir(page, page, 'Après quelle action', /^Soumettre/);
  const f = page.getByRole('form', { name: 'Nouveau message' });
  await choisir(page, f, 'Prévenir', /^Agent/);
  await f.getByRole('textbox', { name: /Objet du message/ }).fill('Congé du ');
  await choisir(page, f, 'Insérer un champ', /^Du$|^Début|^Date de début|^Premier jour/);
  await expect(f.getByRole('textbox', { name: /Objet du message/ })).toHaveValue(/^Congé du \{\{.+\}\}$/);
  await f.getByRole('textbox', { name: /Texte du message/ }).fill('{{Champ inventé}}');
  await f.getByRole('button', { name: 'Prévenir', exact: true }).last().click();
  await expect(f.getByText(/« Champ inventé » n'est pas un champ/)).toBeVisible();
  await f.getByRole('textbox', { name: /Texte du message/ }).fill('Votre responsable va la lire.');
  await verifier(page, 'prévenir après une action');
  await f.getByRole('button', { name: 'Prévenir', exact: true }).last().click();
  const panneau = page.getByRole('complementary').filter({ hasText: 'Qui est prévenu' });
  await expect(panneau.getByText('Agent', { exact: true }).first()).toBeVisible();
  const suite = (await transition()).onComplete.at(-1).notify;
  expect(suite.to).toEqual({ var: 'agent' });
  await sain(studio);
  await panneau.getByRole('button', { name: 'Modifier le message à « Agent »' }).last().click();
  const d = page.getByRole('dialog', { name: 'Prévenir quelqu\'un' });
  await d.getByRole('textbox', { name: /Objet du message/ }).fill('Demande reçue');
  await d.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(panneau.getByText('Demande reçue')).toBeVisible();
  await panneau.getByRole('button', { name: 'Ne plus prévenir « Agent »' }).last().click();
  await expect.poll(async () => (await transition()).onComplete ?? null).toEqual(avant);
  expect((await lire(studio, CYCLE)).messagesPris).not.toContain(suite.template);
  await sain(studio);
});

test('quinze jours après une date : la condition se crée sur place, et l\'agent est prévenu', async ({ page, studio }) => {
  await studio.ouvrir(page, `#/modele/automatismes/@nouveau?module=${M}`);
  await page.getByRole('radio', { name: /Un traitement planifié/ }).check();
  const f = page.getByRole('form', { name: 'Nouveau traitement planifié' });
  await f.getByRole('textbox', { name: /^Nom/ }).fill('Demander le justificatif');
  await choisir(page, f, 'Pour chaque', /^Demande de congé/);
  await f.getByRole('button', { name: /^Écrire la condition…/ }).click();
  const d = page.getByRole('dialog', { name: 'Agir sur les fiches dont' });
  await choisir(page, d, 'Le champ', /soumi/i);
  await choisir(page, d, 'Comparaison', 'est au moins … jours avant');
  await d.getByRole('textbox', { name: 'Nombre de jours' }).fill('15');
  await choisir(page, d, 'Autre date', 'aujourd\'hui');
  await d.getByRole('button', { name: 'Garder sous un nom' }).click();
  await d.getByRole('textbox', { name: 'Nom de la condition' }).fill('Soumise depuis quinze jours');
  await d.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(d).toBeHidden();
  await expect(f.getByRole('button', { name: /Seulement si/ })).toContainText('Soumise depuis quinze jours');
  await expect(f.getByRole('textbox', { name: /^Nom/ })).toHaveValue('Demander le justificatif');
  await choisir(page, f, 'Prévenir', /^Agent/);
  await f.getByRole('textbox', { name: /Objet du message/ }).fill('Votre justificatif est attendu');
  await verifier(page, 'un traitement et sa condition');
  await f.getByRole('button', { name: 'Créer le traitement' }).click();
  await expect(page).toHaveURL(/demander-le-justificatif$/);
  await expect(page.getByText(/qui remplit « Soumise depuis quinze jours »/).first()).toBeVisible();
  // L'essai nomme les fiches retenues, même quand leur nom est calculé.
  await expect(page.getByText(/concernés? : « .+ du /).first()).toBeVisible();
  await page.getByRole('link', { name: 'Demander le justificatif' }).last().click();
  await expect(page.getByRole('button', { name: /^Agent/ }).first()).toBeVisible();
  await sain(studio);
});
