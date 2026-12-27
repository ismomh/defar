// Le cadre dans le Studio Web : qui a la main, une saisie jamais perdue (main reprise, panne, session expirée), les
// projets et la déconnexion. Personnes et projets fictifs.
import type { Browser, Page } from '@playwright/test';
import * as bancWeb from '../../../tests/studio-web/banc.js';
import * as comptes from '../../../src/studio-web/comptes.js';
import { expect, test, verifier } from './outils';

const PHRASE = 'trois baobabs au bord';
const NOMS: Record<string, string> = { awa: 'Awa Exemple', moussa: 'Moussa Exemple', khady: 'Khady Exemple' };
const FICHE = '/p/gestion-salles/#/modele/objets/reservations/Salle';
const champ = (p: Page) => p.getByRole('textbox', { name: /^Description/ }).first();
const contexte = (p: Page) => p.locator('.barre-contexte');
const avis = (p: Page, titre: string) => p.locator('.avis .alerte-titre', { hasText: titre });
const enregistre = (p: Page) => p.waitForResponse((r) => r.url().endsWith('/api/saisies') && r.ok());

async function installer(membres: Record<string, string>) {
  const banc = await (bancWeb.ouvrirBanc as any)({ comptes: true, limites: { patience: 0 } });
  for (const n of Object.keys(membres)) banc.registre.admettre({ identifiant: `${n}@exemple.test`, nom: NOMS[n] });
  await banc.installer('gestion-salles', membres);
  return banc;
}
async function entrer(browser: Browser, banc: any, nom: string) {
  const page = await (await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] })).newPage();
  await page.goto(`${banc.config.adresse}/invitation?jeton=${(comptes.creerComptes as any)(banc.config).inviter(banc.idDe(nom)).secret}`);
  for (const libelle of ['Mot de passe', 'Le même, une deuxième fois']) await page.getByLabel(libelle, { exact: true }).fill(PHRASE);
  await page.getByRole('button', { name: 'Enregistrer et entrer' }).click();
  await page.waitForURL(`${banc.config.adresse}/`);
  await page.goto(banc.config.adresse + FICHE);
  await expect(contexte(page)).toBeVisible();
  await expect(page.getByText('Salle', { exact: true }).first()).toBeVisible();
  await expect(page.locator('.barre-etat')).toHaveCount(0);
  return page;
}

test('la main : vue, reprise pendant une saisie, rendue ; un lecteur lit', async ({ browser }) => {
  test.setTimeout(90_000);
  const banc = await installer({ awa: 'concepteur', moussa: 'responsable', khady: 'lecteur' });
  try {
    const [a, m, k] = await Promise.all(['awa', 'moussa', 'khady'].map((n) => entrer(browser, banc, n))) as [Page, Page, Page];
    // Un lecteur : rien ne s'écrit, et la raison est dite.
    await expect(champ(k)).not.toBeEditable();
    await expect(k.getByRole('button', { name: 'Ajouter un attribut…' })).toHaveCount(0);
    await contexte(k).click();
    await expect(k.getByText('Votre droit sur ce projet est Lecteur : vous lisez et vous essayez.')).toBeVisible();
    await expect(k.getByRole('button', { name: 'Prendre la main' })).toHaveCount(0);

    // La première saisie d'Awa prend la main ; les autres pages le montrent sans recharger.
    await champ(a).fill('Salle du siège.');
    await Promise.all([enregistre(a), champ(a).press('Control+Enter')]);
    await expect(contexte(a)).toContainText('Vous modifiez');
    await expect(contexte(m)).toContainText('Awa modifie');
    await expect(champ(m)).not.toBeEditable();

    // Moussa reprend la main pendant qu'Awa écrit : confirmé d'abord, et rien n'est perdu.
    await champ(a).fill('Salle du siège, avec écran.');
    await contexte(m).click();
    await m.getByRole('button', { name: 'Reprendre la main…' }).click();
    await expect(m.getByText(/Son travail est gardé/)).toBeVisible();
    await m.getByRole('button', { name: 'Reprendre la main', exact: true }).click();
    await expect(contexte(m)).toContainText('Vous modifiez');
    await expect(avis(a, 'Moussa Exemple a repris la main')).toBeVisible();
    const extrait = a.locator('.avis .extrait');
    await expect(extrait).toContainText('Salle du siège, avec écran.');
    await a.getByRole('button', { name: 'Copier le texte' }).click();
    expect(await a.evaluate(() => navigator.clipboard.readText())).toBe('Salle du siège, avec écran.');
    await verifier(a, 'main reprise');

    // Gardée après un rechargement, puis remise dès que la main se libère, même si elle se libère pendant que la page
    // relit qui l'a : la réponse, partie avant, porte l'état d'avant.
    const lectures: Promise<void>[] = [];
    await a.route('**/studio/projets/gestion-salles', async (r) => {
      const reponse = await r.fetch();
      const lue = new Promise<void>((ok) => { setTimeout(ok, 1500); });
      lectures.push(lue);
      await lue;
      await r.fulfill({ response: reponse });
    });
    await a.reload();
    await expect(extrait).toContainText('Salle du siège, avec écran.');
    await expect.poll(() => lectures.length).toBeGreaterThan(1);
    await contexte(m).click();
    await m.getByRole('button', { name: 'Rendre la main' }).click();
    await expect(avis(a, 'La main est libre')).toBeVisible();
    await Promise.all(lectures);
    await a.unroute('**/studio/projets/gestion-salles');
    await expect(avis(a, 'La main est libre')).toBeVisible();
    await Promise.all([enregistre(a), a.getByRole('button', { name: 'Prendre la main et remettre ma saisie' }).click()]);
    await expect(champ(a)).toHaveValue('Salle du siège, avec écran.');
    await expect(extrait).toBeHidden();
    await contexte(a).click();
    await a.getByRole('button', { name: 'Rendre la main' }).click();
    await expect(avis(m, 'Awa Exemple a rendu la main')).toBeVisible();
    await m.locator('.avis').getByRole('button', { name: 'Prendre la main' }).click();
    await expect(contexte(m)).toContainText('Vous modifiez');

    // Retirée du projet : la page le dit et se ferme à la modification.
    banc.passerelle.registre.retirerMembre('gestion-salles', banc.idDe('awa'), banc.registre.personne(banc.idDe('moussa')));
    await expect(avis(a, 'Vous n\'êtes plus membre de ce projet')).toBeVisible({ timeout: 20_000 });
    await expect(champ(a)).not.toBeEditable();
  } finally { await banc.fermer(); }
});

test('une panne puis une session expirée gardent la saisie ; ses projets, son compte, sortir', async ({ browser }) => {
  test.setTimeout(90_000);
  const banc = await installer({ awa: 'responsable' });
  try {
    await banc.installer('conges', { awa: 'responsable' }, 'Gestion des congés');
    const page = await entrer(browser, banc, 'awa');
    await expect(champ(page)).toBeVisible();
    // Coupure : la saisie attend à l'écran, puis part d'elle-même.
    await page.context().setOffline(true);
    await champ(page).fill('Écrite pendant la coupure.');
    await champ(page).press('Control+Enter');
    await expect(avis(page, 'Le studio ne répond plus')).toBeVisible({ timeout: 20_000 });
    await verifier(page, 'panne');
    await expect(champ(page)).toHaveValue('Écrite pendant la coupure.');
    await page.context().setOffline(false);
    await Promise.all([enregistre(page), page.getByRole('button', { name: 'Réessayer maintenant' }).click()]);
    await expect(avis(page, 'Le studio répond de nouveau')).toBeVisible();

    // Le studio relancé a oublié les sessions : le mot de passe se redonne sur place, et la saisie part.
    await banc.couper();
    await champ(page).fill('Écrite pendant la relance.');
    await champ(page).press('Control+Enter');
    await expect(avis(page, 'Le studio ne répond plus')).toBeVisible({ timeout: 20_000 });
    await banc.relancer();
    await expect(avis(page, 'Votre session a expiré')).toBeVisible({ timeout: 25_000 });
    const mdp = page.getByLabel('Mot de passe de awa@exemple.test');
    await mdp.fill('pas le bon du tout');
    await page.getByRole('button', { name: 'Se reconnecter' }).click();
    await expect(page.getByText('Mot de passe incorrect.')).toBeVisible();
    await verifier(page, 'session expirée');
    await mdp.fill(PHRASE);
    await Promise.all([enregistre(page), page.getByRole('button', { name: 'Se reconnecter' }).click()]);
    await expect(avis(page, 'Vous êtes reconnecté')).toBeVisible();
    await expect(champ(page)).toHaveValue('Écrite pendant la relance.');

    // Un autre projet, au clavier, puis la sortie.
    await page.getByRole('button', { name: /^Projet / }).press('Enter');
    await expect(page.getByRole('menuitem', { name: /Gestion des congés/ })).toHaveAttribute('href', '/p/gestion-des-conges/');
    await expect(page.getByRole('menuitem', { name: 'Tous mes projets' })).toHaveAttribute('href', '/');
    await page.keyboard.press('Escape');
    const fond = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const clair = await fond();
    const compte = page.getByRole('button', { name: 'Compte de Awa Exemple' });
    await compte.click();
    await page.getByRole('menuitem', { name: 'Passer au thème sombre' }).click();
    await page.reload();
    await expect(compte).toBeVisible();
    expect(await fond()).not.toBe(clair);
    await compte.click();
    await page.getByRole('menuitem', { name: 'Se déconnecter' }).click();
    await page.waitForURL(/\/connexion|\/$|deconnect/);
    await page.goto(banc.config.adresse + FICHE);
    await expect(contexte(page)).toHaveCount(0);
    await expect(page).toHaveURL(/connexion/);
  } finally { await banc.fermer(); }
});
