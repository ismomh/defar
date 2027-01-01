// Le parcours de l'essai d'un analyste (1er janvier 2027), rejoué : chaque geste qui laissait un modèle faux ou une règle
// sans effet finit ici sur un modèle sans anomalie.
import { expect, test, verifier } from './outils';

test.use({ projet: 'epreuve-primitives', aPart: 'analyste' });

const M = 'fournitures';
const E = { module: M, entite: 'DemandeFourniture' };
const CYCLE = { fonctionnalite: 'demander-fournitures', nom: 'workflow' };
const choisir = async (page: any, zone: any, label: string | RegExp, option: string | RegExp) => { await zone.getByRole('button', { name: typeof label === 'string' ? new RegExp(`${label}( \\(obligatoire\\))?$`) : label }).first().click(); await page.getByRole('option', { name: option }).first().click(); };
const ecrire = async (studio: any, operation: unknown, element: any) => {
  const q = new URLSearchParams(element);
  const { empreinteElement } = await studio.api(element.sorte === 'besoin' ? '/api/besoin' : `/api/modele/element?${q}`);
  const r = await studio.api('/api/saisies', { empreinteElement, operation, element });
  expect(r.erreur ?? r.message).toBeUndefined();
};
const sain = (studio: any) => expect.poll(async () => (await studio.api('/api/anomalies')).erreurs).toBe(0);
const ENTITE = { sorte: 'entite', module: M, nom: E.entite };

test('une règle créée depuis un bouton du cycle s\'applique vraiment', async ({ page, studio }) => {
  const adresse = `/api/modele/element?sorte=cycle&module=${M}&fonctionnalite=${CYCLE.fonctionnalite}&nom=${CYCLE.nom}`;
  const transition = (await studio.api(adresse)).definition.transitions.find((t: any) => !t.when && !t.system);
  await studio.ouvrir(page, `#/modele/cycles/${M}/${CYCLE.fonctionnalite}/${CYCLE.nom}`);
  await page.getByRole('radio', { name: 'Liste' }).click();
  await page.getByRole('table', { name: /^Transitions/ }).getByRole('button', { name: transition.label, exact: true }).click();
  const panneau = page.getByRole('complementary', { name: 'Détail' });
  await panneau.getByRole('button', { name: /^Écrire la condition…/ }).click();
  const d = page.getByRole('dialog', { name: `Montrer « ${transition.label} » si` });
  const phrase = d.getByRole('group', { name: 'La condition, en phrase' });
  await choisir(page, phrase, 'Le champ', /Article/);
  await phrase.getByRole('textbox', { name: /Valeur/ }).fill('Ramette de papier');
  await expect(d.getByRole('region', { name: 'Sur vos données d\'essai' }).getByRole('heading', { name: /^Le bouton est montré pour \d+ .* sur \d+$/ })).toBeVisible();
  await d.getByRole('button', { name: 'Garder sous un nom' }).click();
  await d.getByRole('textbox', { name: 'Nom de la condition' }).fill('Article de papeterie');
  await d.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(d).toBeHidden();
  await expect.poll(async () => (await studio.api(adresse)).definition.transitions.find((t: any) => t.id === transition.id).when).toEqual({ rule: 'articleDePapeterie' });
  await expect(panneau.getByRole('button', { name: /Article de papeterie Condition|Condition.*Article de papeterie|Article de papeterie/ }).first()).toBeVisible();
  await sain(studio);
});

test('laisser modifier un état de plus garde l\'état de départ modifiable', async ({ page, studio }) => {
  const adresse = `/api/modele/element?sorte=cycle&module=${M}&fonctionnalite=${CYCLE.fonctionnalite}&nom=${CYCLE.nom}`;
  const avant = (await studio.api(adresse));
  const depart = avant.etats.find((e: any) => e.code === avant.definition.initial);
  await studio.ouvrir(page, `#/modele/cycles/${M}/${CYCLE.fonctionnalite}/${CYCLE.nom}`);
  await page.getByRole('radio', { name: 'Liste' }).click();
  const etats = page.getByRole('table', { name: /^États/ });
  await expect(etats.getByRole('row', { name: new RegExp(depart.label) })).toContainText('Oui');
  const autre = avant.etats.find((e: any) => e.code !== depart.code && !(avant.definition.final ?? []).includes(e.code));
  await etats.getByRole('button', { name: autre.label, exact: true }).click();
  await page.getByRole('complementary', { name: 'Détail' }).locator('.interrupteur').nth(1).click();
  await expect.poll(async () => (await studio.api(adresse)).definition.editableStates).toEqual(expect.arrayContaining([depart.code, autre.code]));
  await sain(studio);
});

test('un calcul déjà écrit se modifie sans rien casser, et ne se propose pas lui-même', async ({ page, studio }) => {
  await ecrire(studio, { op: 'ajouterAttribut', ...E, attribut: 'quantiteDeSecours', definition: { type: 'integer', label: 'Quantité de secours', computed: { description: 'Un de plus, par prudence', expr: { '+': [{ var: 'quantite' }, 1] } } } }, ENTITE);
  await studio.ouvrir(page, `#/modele/objets/${M}/${E.entite}?vue=composer&calcul=quantiteDeSecours`);
  await page.getByRole('spinbutton').first().fill('2');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  const calcul = async () => (await studio.api(`/api/modele/element?${new URLSearchParams(ENTITE)}`)).definition.attributes.quantiteDeSecours.computed;
  await expect.poll(calcul).toEqual({ description: 'Un de plus, par prudence', expr: { '+': [{ var: 'quantite' }, 2] } });
  await page.getByRole('button', { name: 'Repartir de zéro' }).click();
  await page.locator('.valeur-calculee').getByRole('button').first().click();
  const d = page.getByRole('dialog').last();
  await expect(d.getByRole('button', { name: /^Quantité/ }).first()).toBeVisible();
  await expect(d.getByRole('button', { name: /Quantité de secours/ })).toHaveCount(0);
  await sain(studio);
});

test('un rappel qui prévient un rôle, avec un champ de la demande', async ({ page, studio }) => {
  await studio.ouvrir(page, `#/modele/automatismes/@nouveau?module=${M}`);
  await page.getByRole('radio', { name: /Un traitement planifié/ }).check();
  const f = page.getByRole('form', { name: 'Nouveau traitement planifié' });
  await f.getByRole('textbox', { name: /^Nom/ }).fill('Rappeler les brouillons');
  await choisir(page, f, 'Pour chaque', 'Demande de fournitures');
  await choisir(page, f, 'Seulement si', /^Brouillons dont/);
  await choisir(page, f, 'Ce qui se passe', 'Envoyer un message');
  await choisir(page, f, 'Prévenir', 'Demandeur');
  await f.getByRole('textbox', { name: /Objet du message/ }).fill('Votre demande de {{article}} attend');
  await f.getByRole('button', { name: 'Créer le traitement' }).click();
  await expect(page).toHaveURL(/rappeler-les-brouillons$/);
  await sain(studio);
});

test('une donnée de référence d\'un objet sans clé', async ({ page, studio }) => {
  await ecrire(studio, { op: 'ajouterEntite', module: M, entite: 'Pays', definition: { label: { singular: 'Pays', plural: 'Pays' }, display: 'nom', attributes: { nom: { type: 'text', label: 'Nom' } } } }, { sorte: 'module', module: M });
  await studio.ouvrir(page, `#/modele/essai/${M}/Pays`);
  await page.getByRole('button', { name: 'Ajouter un enregistrement' }).first().click();
  const d = page.getByRole('dialog');
  await d.getByRole('textbox', { name: /^Nom/ }).fill('Sénégal');
  await choisir(page, d, 'À quoi il sert', /Donnée de référence/);
  await expect(d.getByText(/À quoi reconnaît-on « Pays »/).first()).toBeVisible();
  await verifier(page, 'donnée de référence');
  await d.getByRole('button', { name: 'Ajouter l\'enregistrement' }).click();
  await expect(d).toBeHidden();
  await expect.poll(async () => (await studio.api(`/api/modele/element?sorte=entite&module=${M}&nom=Pays`)).definition.key).toBe('nom');
  // Elle change d'usage ensuite, sans se ressaisir.
  for (const [geste, bouton, origine] of [['Garder pour l\'essai seulement', 'Garder pour l\'essai', 'À essayer'], ['Livrer avec l\'application…', 'Livrer avec l\'application', 'Donnée de référence']] as const) {
    await page.getByRole('button', { name: 'Actions sur « Sénégal »' }).click();
    await page.getByRole('menuitem', { name: geste }).click();
    await page.getByRole('dialog').getByRole('button', { name: bouton, exact: true }).click();
    await expect(page.getByRole('cell', { name: origine })).toBeVisible();
  }
  await sain(studio);
});

test('le besoin rejoue seul les scénarios qu\'un changement a périmés, et cite un circuit', async ({ page, studio }) => {
  await ecrire(studio, { op: 'ajouterExigence', identifiant: 'E90', texte: 'L\'acheteur valide la commande.' }, { sorte: 'besoin' });
  await studio.api('/api/scenarios/jouer', {});
  await ecrire(studio, { op: 'modifierAttribut', ...E, attribut: 'service', changements: { label: 'Service concerné' } }, ENTITE);
  expect((await studio.api('/api/besoin')).perimes).toBeGreaterThan(0);
  await studio.ouvrir(page, '#/besoin');
  await expect(page.getByText(/Scénarios joués le/)).toBeVisible();
  expect((await studio.api('/api/besoin')).perimes).toBe(0);
  await ecrire(studio, { op: 'lierExigence', identifiant: 'E90', element: `${M}:features.${CYCLE.fonctionnalite}.workflow.transitions.commander` }, { sorte: 'besoin' });
  await expect.poll(async () => (await studio.api('/api/besoin')).exigences.find((e: any) => e.id === 'E90')?.elements[0]?.libelle).toBe('Transition « Commander au fournisseur »');
  await sain(studio);
});
