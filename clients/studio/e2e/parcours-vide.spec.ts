// Parcours 1, mesuré avant la refonte (docs/design/refonte-studio/mesures-depart.md : 117 clics) : d'un projet vide à une
// demande avec un circuit d'approbation et un scénario vert, sans jamais taper une adresse.
import { expect, test, verifier } from './outils';

test.use({ projet: 'vide', aPart: 'parcours-vide' });

test('parcours 1 : projet vide, demande avec un circuit, scénario vert', async ({ page, studio }) => {
  test.setTimeout(120_000);
  const compte = { clics: 0, saisies: 0, pages: 0 };
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) compte.pages += 1; });
  const clic = async (l: any) => { await l.click(); compte.clics += 1; };
  const bouton = (zone: any, name: string | RegExp) => clic(zone.getByRole('button', { name, ...(typeof name === 'string' ? { exact: true } : {}) }).first());
  const saisir = async (zone: any, nom: RegExp, valeur: string) => { await zone.getByRole('textbox', { name: nom }).first().fill(valeur); compte.saisies += 1; };
  /** Ouvrir une liste et y choisir : un seul clic compté, comme avant. */
  const choisir = async (zone: any, label: RegExp, option: string | RegExp) => {
    await zone.getByRole('button', { name: label }).or(zone.getByRole('combobox', { name: label })).first().click();
    await page.getByRole('option', { name: option }).first().click();
    compte.clics += 1;
  };
  const fenetre = (name: string | RegExp) => page.getByRole('dialog', { name });
  const enregistrer = async (d: any, verbe: string | RegExp) => {
    await bouton(d, verbe);
    // Restée ouverte, une fenêtre dit pourquoi : son texte entre dans l'échec.
    await expect(d).toBeHidden().catch(async (e: Error) => { throw new Error(`${e.message}\nLa fenêtre dit : ${await d.innerText().catch(() => '(fermée depuis)')}`); });
  };
  const menu = async (libelle: string) => {
    const lien = page.getByRole('navigation', { name: 'Studio' }).getByRole('link', { name: libelle, exact: true });
    if (!(await lien.isVisible())) await bouton(page, 'Plus');
    await clic(lien);
    await expect(lien).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('main').getByRole('heading').first()).toBeVisible();
  };

  // L'accueil dit par où commencer.
  await studio.ouvrir(page, '#/');
  const prochaine = page.getByRole('region', { name: 'Prochaine étape' });
  await expect(prochaine.getByRole('heading')).toHaveText('Créer un module');
  await expect(page.getByRole('region', { name: 'Par où commencer' }).getByRole('listitem')).toHaveCount(9);
  await verifier(page, 'accueil d\'un projet vide');
  if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/s9-accueil-vide.png` });
  compte.pages = 0;

  await clic(prochaine.getByRole('link', { name: 'Créer un module' }));
  await bouton(page, 'Créer un module');
  await saisir(fenetre('Créer un module'), /^Nom/, 'Prêts');
  await enregistrer(fenetre('Créer un module'), 'Créer le module');
  await bouton(page, 'Utiliser un module du catalogue…');
  await enregistrer(fenetre('Utiliser un module du catalogue'), 'Utiliser');
  await clic(page.getByRole('link', { name: 'Connexion et courriels' }));
  await bouton(page.getByRole('region', { name: /^Qui se connecte/ }), /^(Changer|Choisir|Régler|Dire)/);
  await enregistrer(fenetre('Qui se connecte'), 'Enregistrer');

  await menu('Objets gérés');
  await bouton(page, /^Créer un objet/);
  let d = page.getByRole('dialog');
  await saisir(d, /^Nom/, 'Demande de prêt');
  await saisir(d, /^Premier attribut/, 'Matériel');
  await enregistrer(d, /^Créer/);

  await menu('Cycles de vie');
  await bouton(page, /^Créer un cycle de vie/);
  d = page.getByRole('dialog');
  await saisir(d, /^États, un par ligne/, 'Brouillon\nEn validation\nValidée\nRefusée');
  await saisir(d, /^Premier bouton/, 'Soumettre');
  await saisir(d, /^Nom de la fonctionnalité/, 'Demander un prêt');
  await enregistrer(d, 'Créer le cycle');
  // Les rôles, avec la fonctionnalité qu'ils ouvrent et l'objet qu'ils voient ; puis ceux de l'application, qui les réunissent.
  for (const role of ['Demandeur', 'Approbateur']) {
    await menu('Droits');
    await bouton(page, 'Créer un rôle');
    d = page.getByRole('dialog');
    await saisir(d, /^Nom/, role);
    await choisir(d, /Ouvre d'abord/, 'Demander un prêt');
    await enregistrer(d, 'Créer le rôle');
    await bouton(page, 'Donner accès à un objet');
    d = page.getByRole('dialog');
    await choisir(d, /Accès$/, /odifi/);
    await enregistrer(d, 'Donner l\'accès');
    if (await page.locator('.panneau').isVisible()) await bouton(page.locator('.panneau'), /^Fermer/);
    await bouton(page, 'Créer un rôle de l\'application');
    await enregistrer(page.getByRole('dialog'), 'Créer le rôle');
  }
  // Le reste du cycle : un lien tiré d'un état à l'autre ; puis l'approbation que demande « Valider ».
  await menu('Cycles de vie');
  const bloc = (t: string) => page.locator('.react-flow__node', { has: page.locator('.bloc-titre', { hasText: new RegExp(`^${t}$`) }) });
  const panneau = page.locator('.panneau');
  for (const [nom, vers] of [['Refuser', 'Refusée'], ['Valider', 'Validée']] as const) {
    if (await panneau.isVisible()) await bouton(panneau, /^Fermer/);
    await expect(bloc(vers)).toBeVisible();
    await page.waitForTimeout(500);
    const [a, b] = [await bloc('En validation').locator('.react-flow__handle.source').boundingBox(), await bloc(vers).locator('.react-flow__handle.target').boundingBox()];
    await page.mouse.move(a!.x + a!.width / 2, a!.y + a!.height / 2);
    await page.mouse.down();
    await page.mouse.move(b!.x + b!.width / 2, b!.y + b!.height / 2, { steps: 12 });
    await page.mouse.up();
    compte.clics += 1;
    d = page.getByRole('dialog', { name: 'Relier deux états' });
    await saisir(d, /^Nom du bouton/, nom);
    await enregistrer(d, 'Ajouter la transition');
  }
  await bouton(panneau, /^Actions/);
  await clic(page.getByRole('menuitem', { name: 'Demander une approbation…' }));
  d = page.getByRole('dialog');
  await saisir(d, /^Nom du circuit/, 'Validation');
  await choisir(d, /qui approuve/, /^Approbateur|Rôle.*Approbateur/);
  await enregistrer(d, 'Créer le circuit');

  // Deux personnes de l'annuaire d'essai, puis ce qu'elles portent.
  const GENS = [['Z901', 'Awa Fictive', 'Demandeur'], ['Z902', 'Omar Fictif', 'Approbateur']] as const;
  await menu('Scénarios');
  await clic(page.getByRole('navigation', { name: 'Studio' }).getByRole('link', { name: 'Jeu d\'essai' }));
  await clic(page.getByRole('link', { name: 'Ajoutez son enregistrement' }));
  await bouton(page, 'Ajouter un enregistrement');
  d = page.getByRole('dialog');
  for (const [i, [matricule, nom]] of GENS.entries()) {
    await saisir(d, /^Matricule/, matricule);
    await saisir(d, /^Nom complet/, nom);
    await choisir(d, /Structure \(obligatoire\)$/, /./);
    if (i === 0) { await bouton(d, 'Ajouter et continuer'); await expect(d.getByRole('textbox', { name: /^Matricule/ })).toHaveValue(''); } else await enregistrer(d, 'Ajouter l\'enregistrement');
  }
  await clic(page.getByRole('link', { name: /^Personnes et date/ }));
  for (const [, nom, role] of GENS) {
    await bouton(page, /^Ajouter une personne/);
    d = page.getByRole('dialog');
    await choisir(d, /Personne qui se connecte/, new RegExp(nom));
    await choisir(d, /^Ajouter un rôle|Rôles/, role);
    await enregistrer(d, 'Ajouter la personne');
  }

  // L'écran, tel qu'il est proposé.
  await menu('Écrans');
  await bouton(page, /^Créer un écran/);
  await bouton(page, /^Créer (la liste|le formulaire|l'écran)/);
  await expect(page.getByRole('textbox', { name: 'Titre de l\'écran' })).toBeVisible();

  // Le scénario : la demande se crée et part dans le même geste, puis elle est validée.
  await menu('Scénarios');
  await clic(page.getByRole('link', { name: /^Écrire un scénario/ }).first());
  const f = page.getByRole('form', { name: 'Nouveau scénario' });
  await saisir(f, /^Ce que montre le scénario/, 'Un prêt est validé');
  await saisir(f, /^Matériel/, 'Vidéoprojecteur');
  await choisir(f, /Puis, dans le même geste/, /Soumettre/);
  await bouton(f, 'Créer le scénario');
  await bouton(page, 'Ajouter une étape…');
  d = page.getByRole('dialog', { name: /étape/i });
  await choisir(d, /Qui agit/, /^Omar Fictif/);
  await choisir(d, /Transition|Action|Ce qu'elle fait|Bouton/, /Valider/);
  await enregistrer(d, 'Ajouter l\'étape');
  await bouton(page, 'Jouer');
  await expect(page.getByRole('listitem', { name: /^Étape 2, verte/ })).toBeVisible();
  if (process.env.DEFAR_CAPTURES) await page.screenshot({ path: `${process.env.DEFAR_CAPTURES}/s9-parcours-1.png` });

  // L'accueil le dit : plus rien ne manque, il reste à publier.
  await menu('Accueil');
  await expect(page.getByRole('region', { name: 'Prochaine étape' }).getByRole('heading')).toHaveText('Relire et publier le brouillon');
  await expect(page.getByRole('region', { name: 'Par où commencer' })).toBeHidden();
  console.log(`parcours 1 : ${JSON.stringify(compte)}`);
  expect(compte.clics).toBeLessThan(117);

  // La première relecture dit d'abord l'application, puis ses changements, sans un mot de l'atelier.
  await page.goto(page.url().replace(/#.*$/, '#/brouillon/revue'));
  const bref = page.getByRole('region', { name: 'L\'application en bref' });
  await expect(bref).toContainText('Circuits d\'approbation');
  await expect(page.getByText(/manifeste|rôle applicatif/)).toHaveCount(0);
  await bref.getByRole('link', { name: 'Lire le dossier complet' }).click();
  await expect(page.getByText(/^Travail en cours, non publié\./)).toBeVisible();
});
