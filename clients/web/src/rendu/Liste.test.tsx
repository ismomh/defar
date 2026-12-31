// Liste d'un écran, fiche à côté et retour : sur les données de la galerie, dans un vrai routeur.
import { App as Antd } from 'antd';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { COMMANDES } from '../galerie/donnees';
import { PageDeGalerie, routeurDeGalerie } from '../galerie/Page';
import { sansSelection } from '../ecrans/PageEcran';
import { META_DE_GALERIE } from '../galerie/donnees';
import { tableauPrincipal } from '../modele/modele';
import { affichage, relireAffichage } from '../theme/affichage';
import { ordonner } from './ReglageDesColonnes';
import { normaliserEcran } from './noeuds';

const [premiere, deuxieme] = COMMANDES as [typeof COMMANDES[0], typeof COMMANDES[0]];
const largeurDOrigine = window.innerWidth;
beforeEach(() => { window.innerWidth = 1440; window.localStorage.clear(); affichage.pour('essai', 'awa'); });
afterEach(() => { window.innerWidth = largeurDOrigine; });

function ouvrir(adresse: string) {
  const appels: string[] = [];
  const routeur = routeurDeGalerie(adresse);
  render(<Antd><PageDeGalerie routeur={routeur} noter={(a) => appels.push(a)} /></Antd>);
  const lieu = () => `${routeur.state.location.pathname}${decodeURIComponent(routeur.state.location.search)}`;
  const derniereListe = () => new URL(appels.filter((a) => a.startsWith('GET /api/data/atelier/Commande?')).at(-1)!.slice(4), 'http://x').searchParams;
  return { routeur, appels, lieu, derniereListe };
}
const ligne = (nom: string) => screen.findByRole('link', { name: nom });

describe('liste et fiche à côté', () => {
  it("relit page, tri et filtres de l'adresse, et les envoie au serveur", async () => {
    const { derniereListe } = ouvrir('/e/atelier/commande-list?page=2&tri=-budget&f.statut=parmi:BROUILLON,SOUMISE&f.budget=gte:500000');
    await ligne('Tableau blanc 15');
    const p = derniereListe();
    expect(p.get('page')).toBe('2');
    expect(p.get('sort')).toBe('-budget');
    expect(JSON.parse(p.get('filter')!)).toEqual({ and: [{ in: [{ var: 'statut' }, ['BROUILLON', 'SOUMISE']] }, { '>=': [{ var: 'budget' }, 500000] }] });
    expect(screen.getByRole('group', { name: 'Filtres posés' }).textContent).toContain('est parmi');
  });

  it("n'écrit jamais une saisie libre dans l'adresse, et revient à la première page", async () => {
    const { lieu, routeur, derniereListe } = ouvrir('/e/atelier/commande-list?page=2');
    await ligne('Tableau blanc 15');
    fireEvent.change(screen.getByLabelText('Rechercher dans la liste'), { target: { value: 'zzz' } });
    await screen.findByText('Aucun résultat pour ces critères');
    expect(derniereListe().get('q')).toBe('zzz');
    expect(lieu()).toBe('/e/atelier/commande-list');
    expect((routeur.state.location.state as { recherche: string }).recherche).toBe('zzz');
    fireEvent.click(screen.getByRole('button', { name: 'Effacer la recherche et les filtres' }));
    await ligne(String(premiere._display));
  });

  it('combine des conditions par ET et par OU, les dit en clair et les garde dans l\'adresse', async () => {
    const { derniereListe, lieu } = ouvrir('/e/atelier/commande-list?fa=["et","statut=est:SOUMISE",["ou","budget=gte:500000","budget=vide"]]');
    await waitFor(() => expect(JSON.parse(derniereListe().get('filter')!)).toEqual({ and: [{ '==': [{ var: 'statut' }, 'SOUMISE'] }, { or: [{ '>=': [{ var: 'budget' }, 500000] }, { '==': [{ var: 'budget' }, null] }] }] }));
    expect((await screen.findByText(/^Affiché/)).closest('p')!.textContent).toMatch(/ où .*et \(.* ou .* est vide\)$/);
    fireEvent.click(screen.getByRole('button', { name: /^Filtre avancé/ }));
    const editeur = await screen.findByRole('dialog', { name: 'Filtre avancé' });
    // Une condition à remplir ne change rien à la liste ; retirer le groupe laisse la première condition.
    const avant = lieu();
    fireEvent.click(within(editeur).getByRole('button', { name: 'Ajouter une condition' }));
    expect(within(editeur).getAllByRole('group', { name: /^Condition sur/ })).toHaveLength(4);
    expect(lieu()).toBe(avant);
    fireEvent.click(within(editeur).getByRole('button', { name: 'Retirer ce groupe' }));
    await waitFor(() => expect(lieu()).toBe('/e/atelier/commande-list?fa=["et","statut=est:SOUMISE"]'));
    fireEvent.click(screen.getByRole('button', { name: 'Retirer le filtre avancé' }));
    await waitFor(() => expect(lieu()).toBe('/e/atelier/commande-list'));
    expect(derniereListe().get('filter')).toBeNull();
  });

  it('ouvre la ligne à côté, passe à la suivante d\'une page à l\'autre, se ferme par Échap', async () => {
    const { lieu } = ouvrir('/e/atelier/commande-list');
    fireEvent.click(await ligne(String(premiere._display)));
    const fiche = await screen.findByRole('complementary', { name: `Fiche ${String(premiere._display)}` });
    expect(lieu()).toBe(`/e/atelier/commande-list?ouvert=${premiere.id}`);
    expect(within(fiche).getByText('1 sur 24')).toBeTruthy();
    expect(within(fiche).getByRole('button', { name: 'Élément précédent' })).toHaveProperty('disabled', true);
    for (let i = 0; i < 10; i += 1) {
      fireEvent.click(within(screen.getByRole('complementary')).getByRole('button', { name: 'Élément suivant' }));
      await screen.findByText(`${i + 2} sur 24`);
    }
    expect(lieu()).toContain('page=2');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('complementary')).toBeNull());
    expect(lieu()).toBe('/e/atelier/commande-list?page=2');
  }, 20_000);

  it("nomme le lien d'une ligne sans première valeur d'après l'enregistrement, en tableau comme en lignes serrées", async () => {
    const objet = premiere.objet;
    (premiere as Record<string, unknown>).objet = null;
    try {
      const { lieu } = ouvrir('/e/atelier/commande-list');
      const lien = await ligne(String(premiere._display));
      expect(screen.queryByRole('link', { name: '—' })).toBeNull();
      fireEvent.click(lien);
      await waitFor(() => expect(lieu()).toContain(premiere.id));
      cleanup();
      window.innerWidth = 390;
      ouvrir('/e/atelier/commande-list');
      await ligne(String(premiere._display));
      expect(document.querySelector('.df-serrees')).toBeTruthy();
    } finally { (premiere as Record<string, unknown>).objet = objet; }
  });

  it('retient une saisie non enregistrée au changement de ligne', async () => {
    const { lieu } = ouvrir(`/e/atelier/commande-list?ouvert=${premiere.id}`);
    fireEvent.change(await screen.findByRole('textbox', { name: /Objet/ }), { target: { value: 'Saisie en cours' } });
    fireEvent.click(await ligne(String(deuxieme._display)));
    fireEvent.click(await screen.findByRole('button', { name: 'Rester sur la fiche' }));
    expect(lieu()).toContain(premiere.id);
    expect((screen.getByRole('textbox', { name: /Objet/ }) as HTMLInputElement).value).toBe('Saisie en cours');
    fireEvent.click(await ligne(String(deuxieme._display)));
    fireEvent.click((await screen.findAllByRole('button', { name: 'Quitter sans enregistrer' })).at(-1)!);
    await waitFor(() => expect(lieu()).toContain(deuxieme.id));
  });

  it('sur un écran étroit, ouvre en pleine page et ramène à la liste telle quelle', async () => {
    window.innerWidth = 390;
    const { lieu } = ouvrir('/e/atelier/commande-list?page=2&f.statut=est:BROUILLON');
    fireEvent.click(await ligne('Tableau blanc 15'));
    await waitFor(() => expect(lieu()).toMatch(/^\/e\/atelier\/commande-detail\//));
    fireEvent.click(await screen.findByRole('link', { name: /retour à la liste/ }));
    await waitFor(() => expect(lieu()).toBe('/e/atelier/commande-list?page=2&f.statut=est:BROUILLON'));
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Tableau blanc 15'));
  });

  it('range les actions permises de la ligne dans son menu', async () => {
    ouvrir('/e/atelier/commande-list');
    fireEvent.click(await screen.findByRole('button', { name: `Actions sur ${String(deuxieme._display)}` }));
    const noms = (await screen.findAllByRole('menuitem')).map((e) => e.textContent);
    expect(noms).toEqual(['Ouvrir', 'Ouvrir en vue partagée', 'Ouvrir au centre', 'Ouvrir en pleine page', 'Copier le lien', 'Valider', 'Refuser']);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Refuser' }));
    // Le refus exige une note : la même fenêtre que dans la fiche.
    expect((await screen.findByRole('dialog')).textContent).toContain('Note');
  });

  it("dit l'accès refusé, et propose de relire après une panne", async () => {
    ouvrir('/e/atelier/commande-refus');
    expect(await screen.findByText('Votre profil ne donne pas accès à ces commandes.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
    ouvrir('/e/atelier/commande-panne');
    expect(await screen.findByRole('button', { name: 'Réessayer' })).toBeTruthy();
  });
});

describe('vues de la liste', () => {
  const vue = (nom: RegExp) => screen.findByRole('button', { name: nom });
  const ouverte = () => within(screen.getByRole('group', { name: 'Vues de la liste' })).getAllByRole('button', { pressed: true }).map((b) => b.textContent);

  it("ajoute la règle et le tri de la vue, l'écrit dans l'adresse et garde les filtres posés", async () => {
    const { lieu, derniereListe } = ouvrir('/e/atelier/commande-vues?page=2&tri=-budget&f.statut=est:SOUMISE');
    await waitFor(() => expect(ouverte()).toEqual(['Toutes24']));
    expect(JSON.parse(derniereListe().get('filter')!)).toEqual({ '==': [{ var: 'statut' }, 'SOUMISE'] });
    fireEvent.click(await vue(/^À valider/));
    await waitFor(() => expect(lieu()).toBe('/e/atelier/commande-vues?vue=a-valider&f.statut=est:SOUMISE'));
    await waitFor(() => expect(derniereListe().get('sort')).toBe('livraison'));
    expect(JSON.parse(derniereListe().get('filter')!)).toEqual({ and: [{ rule: 'atelier:aValider' }, { '==': [{ var: 'statut' }, 'SOUMISE'] }] });
    expect(derniereListe().get('screen')).toBe('atelier:commande-vues');
    fireEvent.click(await vue(/^Toutes/));
    await waitFor(() => expect(lieu()).toBe('/e/atelier/commande-vues?f.statut=est:SOUMISE'));
  });

  it("ouvre la vue de l'adresse, et la première si elle est inconnue", async () => {
    ouvrir('/e/atelier/commande-vues?vue=closes');
    await waitFor(() => expect(ouverte()).toEqual(['Closes4']));
    document.body.innerHTML = '';
    const { derniereListe } = ouvrir('/e/atelier/commande-vues?vue=perdue');
    await waitFor(() => expect(ouverte()).toEqual(['Toutes24']));
    expect(derniereListe().get('filter')).toBeNull();
  });

  it("ouvre la fiche où l'écran le propose, jusqu'à ce que la personne choisisse", async () => {
    ouvrir('/e/atelier/commande-vues');
    fireEvent.click(await ligne(String(premiere._display)));
    const fiche = await screen.findByRole('complementary', { name: /^Fiche/ });
    expect(fiche.className).toContain('df-panneau-partage');
    expect(affichage.lire().ecrans).toEqual({});
    fireEvent.click(within(fiche).getByRole('button', { name: 'Au centre' }));
    expect(await screen.findByRole('dialog', { name: /^Fiche/ })).toBeTruthy();
    expect(affichage.lire().ecrans['atelier:commande-vues']?.conteneur).toBe('centre');
  });
});

describe('conteneurs de la fiche', () => {
  const objet = (dans: HTMLElement = document.body) => within(dans).getByRole('textbox', { name: /Objet/ }) as HTMLInputElement;
  const nom = `Fiche ${String(premiere._display)}`;

  it('passe du côté au centre sans perdre la saisie, et le retient pour cet écran', async () => {
    const { lieu } = ouvrir(`/e/atelier/commande-list?ouvert=${premiere.id}`);
    const cote = await screen.findByRole('complementary', { name: nom });
    fireEvent.change(await within(cote).findByRole('textbox', { name: /Objet/ }), { target: { value: 'Saisie en cours' } });
    fireEvent.click(within(cote).getByRole('button', { name: 'Au centre' }));
    const centre = await screen.findByRole('dialog', { name: nom });
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(objet(centre).value).toBe('Saisie en cours');
    expect(lieu()).toContain(premiere.id);
    expect(affichage.lire().ecrans['atelier:commande-list']?.conteneur).toBe('centre');
    fireEvent.click(within(centre).getByRole('button', { name: 'À côté de la liste' }));
    expect(objet(await screen.findByRole('complementary', { name: nom })).value).toBe('Saisie en cours');
  });

  it("emporte la saisie en pleine page et la ramène au centre, sans demander à la quitter", async () => {
    const { lieu } = ouvrir(`/e/atelier/commande-list?page=1&tri=-budget&ouvert=${premiere.id}`);
    fireEvent.change(await screen.findByRole('textbox', { name: /Objet/ }), { target: { value: 'Saisie en cours' } });
    fireEvent.click(screen.getByRole('link', { name: 'Ouvrir en pleine page' }));
    await waitFor(() => expect(lieu()).toBe(`/e/atelier/commande-detail/${premiere.id}`));
    expect((await screen.findByRole('textbox', { name: /Objet/ }) as HTMLInputElement).value).toBe('Saisie en cours');
    fireEvent.click(screen.getByRole('button', { name: 'Au centre' }));
    expect(objet(await screen.findByRole('dialog', { name: nom })).value).toBe('Saisie en cours');
    expect(lieu()).toContain('tri=-budget');
    expect(screen.queryByText('Quitter sans enregistrer ?')).toBeNull();
  });

  it('retient encore la saisie quand on quitte la pleine page pour la liste seule', async () => {
    const { lieu } = ouvrir(`/e/atelier/commande-detail/${premiere.id}`);
    fireEvent.change(await screen.findByRole('textbox', { name: /Objet/ }), { target: { value: 'Saisie en cours' } });
    fireEvent.click(screen.getByRole('link', { name: /retour à la liste/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Rester sur la page' }));
    expect(lieu()).toContain('commande-detail');
  });

  it('règle la largeur du panneau au clavier, dans ses bornes, et la garde', async () => {
    ouvrir(`/e/atelier/commande-list?ouvert=${premiere.id}`);
    const bord = await screen.findByRole('separator', { name: 'Largeur de la fiche' });
    const avant = Number(bord.getAttribute('aria-valuenow'));
    fireEvent.keyDown(bord, { key: 'ArrowLeft' });
    expect(Number(bord.getAttribute('aria-valuenow'))).toBe(avant + 24);
    fireEvent.keyDown(bord, { key: 'End' });
    fireEvent.keyDown(bord, { key: 'ArrowRight' });
    expect(bord.getAttribute('aria-valuenow')).toBe('400');
    expect(affichage.lire().largeurDuPanneau).toBe(400);
  });

  it('ignore des préférences illisibles ou inconnues', () => {
    expect(relireAffichage('{')).toEqual({ largeurDuPanneau: null, largeurPartagee: null, ecrans: {} });
    expect(relireAffichage('{"largeurDuPanneau":12,"ecrans":{"a:b":{"conteneur":"lune"},"a:c":{"conteneur":"centre"}}}')).toEqual({ largeurDuPanneau: null, largeurPartagee: null, ecrans: { 'a:c': { conteneur: 'centre' } } });
  });
});

describe('colonnes réglées', () => {
  const titres = () => screen.getAllByRole('columnheader').map((t) => t.getAttribute('aria-label') ?? '').filter(Boolean);
  const reglages = () => affichage.lire().ecrans['atelier:commande-list']?.colonnes;

  it("ordonne sans toucher la première, ignore un chemin disparu et place à la suite une colonne nouvelle", () => {
    const c = (chemin: string) => ({ chemin, libelle: chemin });
    const ecran = [c('a'), c('b'), c('c'), c('nouvelle')];
    expect(ordonner(ecran, ['c', 'disparue', 'a', 'b']).map((x) => x.chemin)).toEqual(['a', 'c', 'b', 'nouvelle']);
    expect(ordonner([], ['a'])).toEqual([]);
  });

  it('masque, déplace et rétablit les colonnes, et le retient pour cet écran', async () => {
    ouvrir('/e/atelier/commande-list');
    await screen.findAllByRole('columnheader');
    const depart = titres();
    fireEvent.click(screen.getByRole('button', { name: 'Affichage' }));
    const menu = within(await screen.findByRole('group', { name: 'Colonnes' }));
    expect(menu.queryByRole('checkbox', { name: depart[0] })).toBeNull();
    fireEvent.click(menu.getByRole('button', { name: `Reculer ${depart[1]}` }));
    expect(titres()).toEqual([depart[0], depart[2], depart[1], ...depart.slice(3)]);
    fireEvent.click(menu.getByRole('checkbox', { name: depart[2] }));
    expect(titres()).toEqual([depart[0], depart[1], ...depart.slice(3)]);
    expect(reglages()?.masquees).toHaveLength(1);
    fireEvent.click(menu.getByRole('button', { name: 'Rétablir les colonnes' }));
    expect(titres()).toEqual(depart);
    expect(reglages()).toBeUndefined();
  });

  it('règle une largeur au clavier sans trier la colonne', async () => {
    const { lieu } = ouvrir('/e/atelier/commande-list');
    await screen.findAllByRole('columnheader');
    const bord = screen.getByRole('separator', { name: `Largeur de la colonne ${titres()[0]}` });
    fireEvent.keyDown(bord, { key: 'ArrowRight' });
    fireEvent.click(bord);
    expect(Object.values(reglages()?.largeurs ?? {})).toEqual([72]);
    fireEvent.keyDown(bord, { key: 'ArrowRight' });
    expect(Object.values(reglages()?.largeurs ?? {})).toEqual([96]);
    expect(lieu()).not.toContain('tri=');
    fireEvent.doubleClick(bord);
    expect(reglages()?.largeurs).toEqual({});
  });

  it('relit des colonnes gardées et écarte ce qui est mal formé', () => {
    const lu = relireAffichage('{"ecrans":{"a:b":{"colonnes":{"ordre":["x",3,"x"],"masquees":"y","largeurs":{"x":120,"y":4}}}}}');
    expect(lu.ecrans['a:b']).toEqual({ colonnes: { ordre: ['x'], masquees: [], largeurs: { x: 120 } } });
  });
});

describe('maître-détail', () => {
  it('sans ligne choisie, remplace la fiche par une invite et garde le tableau', () => {
    const ecran = META_DE_GALERIE.screens['atelier:commande-validation']!;
    const contenu = normaliserEcran(ecran.content);
    const tableau = tableauPrincipal(ecran, 'atelier:Commande', contenu)!;
    const vu = JSON.stringify(sansSelection(contenu, tableau));
    expect(vu).toContain('Aucun élément choisi');
    expect(vu).not.toContain('budget');
    const colonnes = sansSelection(contenu, tableau)[1] as { contenu: unknown[] };
    expect(colonnes.contenu[0]).toBe(tableau);
  });
});
