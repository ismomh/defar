import { mkdirSync } from 'node:fs';
import { expect, test, verifier } from './outils';

test.use({ projet: 'conges', aPart: 'besoin-outils' });
test.describe.configure({ mode: 'serial' });

const besoin = (studio: any) => studio.api('/api/besoin');
/** La liste, quelle que soit la présentation d'accueil. */
const enListe = async (page: any, studio: any) => { await studio.ouvrir(page, '#/besoin'); await page.getByRole('radio', { name: 'Liste' }).click(); };
const exigence = (page: any, id: string) => page.getByRole('listitem', { name: `Exigence ${id}`, exact: true });
const surExigence = async (page: any, id: string, geste: string | RegExp) => { await page.getByRole('button', { name: new RegExp(`^Actions sur « Exigence ${id} »`) }).click(); await page.getByRole('menuitem', { name: geste }).click(); };
const surHypothese = async (page: any, id: string, geste: string | RegExp) => { await page.getByRole('button', { name: new RegExp(`^Actions sur « Hypothèse ${id} »`) }).click(); await page.getByRole('menuitem', { name: geste }).click(); };
const reglage = async (page: any, label: string, option: string | RegExp) => { await page.getByRole('button', { name: new RegExp(`${label}$`) }).first().click(); await page.getByRole('option', { name: option }).click(); };
const capturer = async (page: any, nom: string) => { const d = process.env.DEFAR_CAPTURES; if (d) { mkdirSync(d, { recursive: true }); await page.screenshot({ path: `${d}/${nom}.png` }); } };

test('chercher, filtrer et ranger un long besoin', async ({ page, studio }) => {
  await enListe(page, studio);
  const lignes = page.locator('[data-exigence]');
  const n = (await besoin(studio)).exigences.length;
  await expect(lignes).toHaveCount(n);
  await page.getByRole('textbox', { name: 'Chercher' }).fill('negatif');
  await expect(exigence(page, 'E5')).toBeVisible();
  await expect(page.getByText(new RegExp(`^\\d+ sur ${n}\\.`))).toBeVisible();
  await page.getByRole('button', { name: 'Tout montrer' }).click();
  await expect(lignes).toHaveCount(n);
  await reglage(page, 'Ordre', 'Par module');
  await expect(page.getByRole('region', { name: 'Congés' }).locator('[data-exigence]').first()).toBeVisible();
  await verifier(page, 'besoin par module');
  await page.getByRole('button', { name: 'Lire tout le texte' }).click();
  await expect(page.getByRole('button', { name: 'Réduire' })).toBeVisible();
});

test('ranger, puis supprimer une exigence en sachant ce qui la cite', async ({ page, studio }) => {
  await enListe(page, studio);
  await reglage(page, 'Ordre', 'Ordre du besoin');
  const ordre = async () => (await besoin(studio)).exigences.map((e: any) => e.id).slice(0, 3);
  await surExigence(page, 'E2', 'Monter');
  await expect.poll(ordre).toEqual(['E2', 'E1', 'E3']);
  await expect(page.locator('[data-exigence]').first()).toHaveAttribute('data-exigence', 'E2');
  await surExigence(page, 'E1', 'Supprimer…');
  const f = page.getByRole('alertdialog');
  await expect(f).toContainText('seul le lien avec le besoin disparaît');
  await f.getByRole('button', { name: 'Supprimer' }).click();
  await expect(exigence(page, 'E1')).toHaveCount(0);
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(exigence(page, 'E1')).toBeVisible();
});

test('une exigence sans lien : le studio suggère, l\'analyste retient, puis écrit son scénario', async ({ page, studio }) => {
  await enListe(page, studio);
  await page.getByRole('button', { name: 'Ajouter une exigence' }).first().click();
  const f = page.getByRole('dialog');
  await f.getByRole('textbox', { name: /^Exigence/ }).fill('Le demandeur annule sa demande de congé');
  await f.getByRole('button', { name: 'Ajouter l\'exigence' }).click();
  const lire = async () => (await besoin(studio)).exigences.find((e: any) => e.texte.startsWith('Le demandeur annule'));
  await expect.poll(async () => Boolean(await lire())).toBe(true);
  const { id } = await lire();
  await surExigence(page, id, 'Relier…');
  const r = page.getByRole('dialog', { name: `Relier l'exigence ${id}` });
  const idees = r.getByRole('region', { name: 'Suggestions d\'éléments' });
  await expect(idees).toContainText('son nom est dans la phrase');
  await verifier(page, 'suggestions');
  await capturer(page, 'besoin-relier');
  await idees.getByRole('button', { name: 'Relier Objet « Demande de congé »' }).click();
  await expect.poll(async () => (await lire()).elements.length).toBe(1);
  // Un champ d'un objet se cherche et se relie aussi.
  await r.getByRole('textbox').fill('jours ouvrés');
  await r.getByRole('region', { name: 'Éléments du modèle' }).getByRole('button', { name: /^Relier/ }).first().click();
  await expect.poll(async () => (await lire()).elements.length).toBe(2);
  await r.getByRole('button', { name: 'Terminé' }).click();
  await surExigence(page, id, 'Écrire un scénario…');
  await page.getByRole('dialog').getByRole('button', { name: /Dans quelle fonctionnalité/ }).click();
  await page.getByRole('option').first().click();
  await expect(page.getByText(`Il vérifiera ${id}`)).toBeVisible();
  await expect(page.getByRole('textbox', { name: /^Ce que montre le scénario/ })).toHaveValue('Le demandeur annule sa demande de congé');
  await verifier(page, 'scénario d\'une exigence');
  await reglage(page, 'Geste( \\(obligatoire\\))?', 'Consulter une liste');
  await capturer(page, 'besoin-scenario');
  await page.getByRole('button', { name: 'Créer le scénario' }).click();
  // Écrit et relié d'un seul geste.
  await expect.poll(async () => (await lire()).scenarios.map((s: any) => s.label)).toEqual(['Le demandeur annule sa demande de congé']);
  await expect(page.getByRole('link', { name: id, exact: true })).toHaveAttribute('href', `#/besoin?exigence=${id}`);
});

test('découper un texte : relire, corriger, ajouter d\'un coup', async ({ page, studio }) => {
  await enListe(page, studio);
  const avant = (await besoin(studio)).compteurs;
  await page.getByRole('button', { name: /^Actions/ }).first().click();
  await page.getByRole('menuitem', { name: 'Découper un texte en exigences…' }).click();
  const f = page.getByRole('dialog');
  await f.getByRole('textbox').fill('Réunion du 3 :\n- un agent imprime sa demande\n- la DRH exporte les soldes en fin d\'année\n- faut-il prévenir le remplaçant ?\n- merci');
  await verifier(page, 'texte à découper');
  await f.getByRole('button', { name: 'Découper' }).click();
  await expect(page.getByRole('textbox', { name: 'Phrase 1' })).toHaveValue('Un agent imprime sa demande.');
  await expect(page.getByRole('switch', { name: /Hypothèse/ }).nth(2)).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Garder la phrase 4' })).not.toBeChecked();
  await verifier(page, 'relire le découpage');
  await capturer(page, 'besoin-decouper');
  await page.getByRole('button', { name: 'Ajouter 3 phrases au besoin' }).click();
  await expect.poll(async () => { const c = (await besoin(studio)).compteurs; return [c.exigences - avant.exigences, c.hypotheses - avant.hypotheses]; }).toEqual([2, 1]);
  // Un seul geste s'annule d'un coup.
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect.poll(async () => (await besoin(studio)).compteurs.exigences).toBe(avant.exigences);
});

test('modifier une hypothèse, la rejeter, puis retirer ce qui l\'appliquait', async ({ page, studio }) => {
  await enListe(page, studio);
  const b = await besoin(studio);
  const h = b.hypotheses.find((x: any) => x.elements.length && !x.confirmee && !x.rejetee);
  const lire = async () => (await besoin(studio)).hypotheses.find((x: any) => x.id === h.id);
  await surHypothese(page, h.id, 'Modifier…');
  await page.getByRole('dialog').getByRole('textbox', { name: /^Hypothèse/ }).fill('Texte précisé');
  await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
  await expect.poll(async () => (await lire()).texte).toBe('Texte précisé');
  await page.getByRole('button', { name: `Rejeter… ${h.id}`, exact: true }).click();
  await page.getByRole('button', { name: 'Rejeter', exact: true }).click();
  await expect(page.getByText('l\'application l\'applique encore')).toBeVisible();
  await verifier(page, 'hypothèse rejetée');
  await page.getByRole('button', { name: `C'est corrigé : retirer les liens de ${h.id}`, exact: true }).click();
  await expect.poll(async () => { const x = await lire(); return x.elements.length + x.scenarios.length; }).toBe(0);
});

test('ce dont le besoin ne parle pas se rattache ; un lien mène droit à l\'exigence', async ({ page, studio }) => {
  await enListe(page, studio);
  const z = page.getByRole('region', { name: /^Ce que le besoin ne dit pas/ });
  await z.getByRole('button', { name: /^Rattacher…/ }).first().click();
  const f = page.getByRole('dialog');
  await f.getByRole('textbox', { name: 'Exigence qui manque' }).fill('Chacun ne voit que ce qui le concerne');
  await verifier(page, 'rattacher');
  await f.getByRole('button', { name: 'Ajouter l\'exigence et relier' }).click();
  const lire = async () => (await besoin(studio)).exigences.find((e: any) => e.texte === 'Chacun ne voit que ce qui le concerne');
  await expect.poll(async () => { const e = await lire(); return e ? e.elements.length + e.scenarios.length : 0; }).toBe(1);
  await studio.ouvrir(page, '#/besoin?exigence=E9');
  await expect(exigence(page, 'E9')).toBeInViewport();
  await expect(exigence(page, 'E9').locator('details')).toHaveAttribute('open', '');
  await page.getByRole('radio', { name: 'Texte' }).click();
  await expect(page.getByRole('region', { name: 'Exigence E9', exact: true })).toBeInViewport();
});

test('sur téléphone, rien ne déborde', async ({ page, studio }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enListe(page, studio);
  await expect(exigence(page, 'E2')).toBeVisible();
  await verifier(page, 'besoin sur téléphone');
  await capturer(page, 'besoin-telephone');
});
