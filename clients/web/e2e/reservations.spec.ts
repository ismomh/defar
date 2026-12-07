// Parcours des réservations : connexion, création, contrôles de saisie, soumission, approbation, rejet.
import { champ, changerDePersona, choisirLien, connecter, expect, lignes, menu, message, saisirDateHeure, test } from './outils';

test('connexion par persona : l\'application se présente avec son nom, son menu et son utilisateur', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Gestion des salles' })).toBeVisible();
  await expect(page.locator('[data-persona]')).toHaveCount(5);
  await page.locator('[data-persona="awa"]').click();
  // Page d'accueil : la première entrée du menu.
  await expect(page).toHaveURL(/\/e\/reservations\/reservation-list$/);
  await expect(page.getByRole('heading', { name: 'Mes réservations', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Compte de Awa Diop' })).toBeVisible();
  await expect(page).toHaveTitle('Mes réservations — Gestion des salles');
  // La session tient au rechargement de la page (sessionStorage).
  await page.reload();
  await expect(page.getByRole('button', { name: 'Compte de Awa Diop' })).toBeVisible();
  // Déconnexion : retour au choix du persona.
  await page.getByRole('button', { name: 'Compte de Awa Diop' }).click();
  await page.getByRole('menuitem', { name: 'Se déconnecter' }).click();
  await expect(page.locator('[data-persona="awa"]')).toBeVisible();
});

test('awa voit « Mes réservations » mais aucune entrée d\'administration', async ({ page }) => {
  await connecter(page, 'awa');
  await expect(menu(page, 'Mes réservations')).toBeVisible();
  const navigation = page.getByRole('navigation', { name: 'Menu principal' });
  await expect(navigation.getByText('Administration')).toHaveCount(0);
  await expect(navigation.getByText('Salles')).toHaveCount(0);
  await expect(navigation.getByText('Types de salle')).toHaveCount(0);
  // Ses réservations seulement, les plus récentes d'abord (filtre et tri du modèle, appliqués par le serveur).
  await expect(lignes(page)).toHaveCount(2);
  await expect(lignes(page).nth(0)).toContainText('Atelier budget');
  await expect(lignes(page).nth(1)).toContainText('Point projet SI');
  // Un écran d'administration demandé par son adresse : page d'erreur propre.
  await page.goto('/e/reservations/salle-list');
  await expect(page.getByText('Page introuvable')).toBeVisible();
  await page.getByRole('button', { name: 'Revenir à l\'accueil' }).click();
  await expect(page.getByRole('heading', { name: 'Mes réservations', level: 1 })).toBeVisible();
});

test('awa crée une réservation, l\'enregistre et la soumet', async ({ page }) => {
  await connecter(page, 'awa');
  await page.getByRole('button', { name: 'Nouvelle réservation' }).click();
  await expect(page).toHaveURL(/\/reservation-detail\/nouveau$/);
  // Valeurs par défaut du serveur : état initial et demandeur.
  await expect(page.locator('.df-champ-titre')).toHaveText('Brouillon');
  await expect(champ(page, 'demandeur')).toContainText('Awa Diop');
  // La transition qui part de l'état initial s'offre dès la création (GET …/defaults, _allowed).
  await expect(page.getByRole('button', { name: 'Soumettre' })).toBeVisible();

  await champ(page, 'objet').locator('input').fill('Réunion d\'équipe');
  await choisirLien(page, 'salle', 'bao', 'Baobab');
  await saisirDateHeure(page, 'debut', '11/01/2027 09:00');
  await saisirDateHeure(page, 'fin', '11/01/2027 10:30');
  await page.getByRole('tab', { name: 'Participants' }).click();
  await expect(champ(page, 'participants')).toContainText('Ne doit pas dépasser la capacité de la salle');
  await champ(page, 'participants').locator('input').fill('8');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(message(page, 'création enregistrée')).toBeVisible();
  await expect(page).toHaveURL(/\/reservation-detail\/[0-9a-f-]{36}$/);

  // L'attribut calculé revient du serveur ; les instants sont affichés dans le fuseau de l'application.
  await page.getByRole('tab', { name: 'Général' }).click();
  await expect(champ(page, 'duree')).toContainText('1,5');
  await expect(champ(page, 'debut').locator('input')).toHaveValue('11/01/2027 09:00');
  const id = page.url().split('/').pop()!;
  const enregistre = await (await page.request.get(`/api/data/reservations/Reservation/${id}`, { headers: { authorization: `Basic ${btoa('awa:x')}` } })).json();
  expect(enregistre.debut).toBe('2027-01-11T09:00:00Z');
  expect(enregistre.fin).toBe('2027-01-11T10:30:00Z');

  // Modification partielle, puis soumission.
  await champ(page, 'objet').locator('input').fill('Réunion d\'équipe élargie');
  const modification = page.waitForRequest((r) => r.method() === 'PATCH');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  expect((await modification).postDataJSON()).toEqual({ objet: 'Réunion d\'équipe élargie', _version: 1 });
  await expect(message(page, 'Modifications enregistrées')).toBeVisible();

  await page.getByRole('button', { name: 'Soumettre' }).click();
  await expect(page.locator('.df-champ-titre')).toHaveText('Soumise');
  // Le circuit d'approbation en cours : étapes, approbateur attendu.
  const circuit = page.locator('.df-approbation');
  await expect(circuit).toContainText('Validation d\'une réservation');
  await expect(circuit).toContainText('Chef de service');
  await expect(circuit).toContainText('En attente de Moussa Fall');
  await expect(circuit).toContainText('Gestionnaire des salles');
  // Une réservation soumise ne se modifie plus : champs en lecture, boutons d'écriture absents.
  await expect(champ(page, 'objet').locator('input')).toHaveCount(0);
  await expect(champ(page, 'objet')).toContainText('Réunion d\'équipe élargie');
  await expect(page.getByRole('button', { name: 'Enregistrer' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Supprimer' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Annuler la réservation' })).toBeVisible();

  // Elle figure dans la liste, en tête (tri décroissant sur le début).
  await menu(page, 'Mes réservations').click();
  await expect(lignes(page)).toHaveCount(3);
  await expect(lignes(page).nth(0)).toContainText('Réunion d\'équipe élargie');
  await expect(lignes(page).nth(0)).toContainText('Soumise');
});

test('contrôles de saisie : erreurs sur les champs, refus pour chevauchement en tête', async ({ page }) => {
  await connecter(page, 'awa');
  await page.getByRole('button', { name: 'Nouvelle réservation' }).click();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  // Erreurs de validation sur les champs (errors[].path), et pastille sur l'onglet concerné.
  await expect(champ(page, 'objet')).toContainText('« Objet » est obligatoire');
  await expect(champ(page, 'salle')).toContainText('« Salle » est obligatoire');
  await expect(champ(page, 'debut')).toContainText('est obligatoire');
  await expect(message(page, '4 erreurs à corriger')).toBeVisible();

  // Une erreur tombe dès que le champ est corrigé.
  await champ(page, 'objet').locator('input').fill('Point hebdomadaire');
  await expect(champ(page, 'objet')).not.toContainText('est obligatoire');

  // La fin doit être après le début ; au moins un participant (erreur dans l'autre onglet).
  await choisirLien(page, 'salle', 'ter', 'Teranga');
  await saisirDateHeure(page, 'debut', '06/01/2027 11:00');
  await saisirDateHeure(page, 'fin', '06/01/2027 10:00');
  await page.getByRole('tab', { name: 'Participants' }).click();
  await champ(page, 'participants').locator('input').fill('0');
  await page.getByRole('tab', { name: 'Général' }).click();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(champ(page, 'fin')).toContainText('La fin doit être après le début');
  await expect(page.getByRole('tab', { name: 'Participants' }).locator('.ant-badge-status-error, .ant-badge-dot')).toBeVisible();
  await page.getByRole('tab', { name: 'Participants' }).click();
  await expect(champ(page, 'participants')).toContainText('doit être au moins 1');
  await champ(page, 'participants').locator('input').fill('10');
  await page.getByRole('tab', { name: 'Général' }).click();

  // Chevauchement avec le comité de direction (Teranga, 6 janvier, 9 h – 12 h) : message de la règle, en tête.
  await saisirDateHeure(page, 'fin', '06/01/2027 12:30');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.locator('.df-alerte-de-tete')).toContainText('La salle est déjà réservée sur ce créneau');
  await expect(page).toHaveURL(/\/nouveau$/);

  // Deux créneaux qui se suivent ne se chevauchent pas.
  await saisirDateHeure(page, 'debut', '06/01/2027 12:00');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(message(page, 'création enregistrée')).toBeVisible();
  await expect(page.locator('.df-alerte-de-tete')).toHaveCount(0);
});

test('garde contre la perte d\'une saisie non enregistrée', async ({ page }) => {
  await connecter(page, 'awa');
  await page.getByRole('button', { name: 'Nouvelle réservation' }).click();
  await champ(page, 'objet').locator('input').fill('Brouillon à ne pas perdre');
  await menu(page, 'Mes réservations').click();
  const garde = page.getByRole('dialog').filter({ hasText: 'Quitter sans enregistrer ?' });
  await expect(garde).toBeVisible();
  await garde.getByRole('button', { name: 'Rester sur la page' }).click();
  await expect(champ(page, 'objet').locator('input')).toHaveValue('Brouillon à ne pas perdre');
  await menu(page, 'Mes réservations').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Quitter sans enregistrer' }).click();
  await expect(page.getByRole('heading', { name: 'Mes réservations', level: 1 })).toBeVisible();
});

test('moussa voit la tâche, ouvre la réservation et valide ; le gestionnaire termine le circuit ; awa est prévenue', async ({ page }) => {
  await connecter(page, 'moussa');
  // Compteur des tâches dans la barre du haut, puis la page « Mes tâches ».
  const boutonTaches = page.getByRole('button', { name: /Mes tâches : 1 en attente/ });
  await expect(boutonTaches).toBeVisible();
  await boutonTaches.click();
  await expect(page).toHaveURL(/\/taches$/);
  const tache = page.locator('tbody tr.ant-table-row').filter({ hasText: 'Point projet SI' });
  await expect(tache).toContainText('Chef de service');
  await expect(tache).toContainText('Valider');
  await tache.getByRole('link', { name: 'Point projet SI' }).click();

  // L'enregistrement s'ouvre dans l'écran indiqué par la tâche ; l'approbateur ne le modifie pas.
  await expect(page).toHaveURL(/\/e\/reservations\/reservation-detail\/[0-9a-f-]{36}$/);
  await expect(page.locator('.df-approbation')).toContainText('Votre décision est attendue');
  await expect(champ(page, 'objet').locator('input')).toHaveCount(0);
  await page.getByRole('button', { name: 'Valider' }).click();
  await expect(message(page, 'votre accord est enregistré')).toBeVisible();
  // L'état ne change qu'à la dernière étape : la réservation reste soumise, l'étape suivante s'ouvre.
  await expect(page.locator('.df-champ-titre')).toHaveText('Soumise');
  await expect(page.locator('.df-approbation')).toContainText('Approuvée par Moussa Fall');
  await expect(page.locator('.df-approbation')).toContainText('En attente de Fatou Ndiaye');
  await expect(page.getByRole('button', { name: 'Valider' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Mes tâches : 0 en attente/ })).toBeVisible();

  // Le gestionnaire des salles traite depuis l'écran maître-détail « Réservations à valider ».
  await changerDePersona(page, 'Fatou Ndiaye');
  await menu(page, 'Réservations à valider').click();
  await expect(lignes(page)).toHaveCount(1);
  // La première ligne est choisie d'office : elle devient l'enregistrement courant des champs.
  await expect(page).toHaveURL(/\/reservation-validation\/[0-9a-f-]{36}$/);
  await expect(champ(page, 'objet')).toContainText('Point projet SI');
  await expect(lignes(page).nth(0)).toContainText('Baobab');
  await expect(lignes(page).nth(0)).toContainText('Awa Diop');
  await page.getByRole('button', { name: 'Valider' }).click();
  await expect(message(page, 'action enregistrée')).toBeVisible();
  await expect(page.getByText('Aucune réservation à valider')).toBeVisible();

  // Awa est prévenue : cloche avec compteur, liste, ouverture de l'enregistrement, marquage comme lue.
  await changerDePersona(page, 'Awa Diop');
  const cloche = page.getByRole('button', { name: /Notifications : 1 non lue/ });
  await expect(cloche).toBeVisible();
  await cloche.click();
  const apercu = page.locator('.df-cloche');
  await expect(apercu.locator('.df-notification')).toHaveCount(1);
  await apercu.getByRole('link', { name: 'Toutes les notifications' }).click();
  await expect(page).toHaveURL(/\/notifications$/);
  const notification = page.locator('.df-notifications-page .df-notification').first();
  await expect(notification).toContainText('Point projet SI');
  await notification.getByRole('button', { name: /Marquer comme lue/ }).click();
  await expect(page.getByRole('button', { name: /Notifications : 0 non lue/ })).toBeVisible();
  await expect(notification.getByRole('button', { name: /Marquer comme lue/ })).toHaveCount(0);
  await notification.locator('button.df-lien').click();
  await expect(page).toHaveURL(/\/e\/reservations\/reservation-detail\/[0-9a-f-]{36}$/);
  await expect(page.locator('.df-champ-titre')).toHaveText('Validée');
});

test('rejet : le commentaire exigé par la transition est demandé avant l\'envoi', async ({ page }) => {
  await connecter(page, 'moussa', '/taches');
  await page.getByRole('button', { name: 'Traiter : Point projet SI' }).click();
  await page.getByRole('button', { name: 'Rejeter' }).click();
  const fenetre = page.getByRole('dialog').filter({ hasText: 'Commentaire' });
  await expect(fenetre).toBeVisible();
  // Sans commentaire : rien n'est envoyé, l'erreur s'affiche sur le champ.
  let transitions = 0;
  page.on('request', (r) => { if (r.url().includes('/transitions/')) transitions += 1; });
  await fenetre.getByRole('button', { name: 'Rejeter' }).click();
  await expect(fenetre).toContainText('« Commentaire » est obligatoire');
  expect(transitions).toBe(0);

  await fenetre.getByLabel('Commentaire').fill('Salle indisponible ce jour-là');
  const envoi = page.waitForRequest((r) => r.url().includes('/transitions/rejeter'));
  await fenetre.getByRole('button', { name: 'Rejeter' }).click();
  expect((await envoi).postDataJSON()).toEqual({ values: { commentaire: 'Salle indisponible ce jour-là' }, _version: 1 });
  await expect(fenetre).toHaveCount(0);
  await expect(page.locator('.df-champ-titre')).toHaveText('Rejetée');
  await expect(page.locator('.df-approbation')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Participants' }).click();
  await expect(champ(page, 'commentaire')).toContainText('Salle indisponible ce jour-là');
  await expect(page.getByRole('button', { name: /Mes tâches : 0 en attente/ })).toBeVisible();
});
