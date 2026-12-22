// Liste d'un écran, fiche à côté et retour : sur les données de la galerie, dans un vrai routeur.
import { App as Antd } from 'antd';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { COMMANDES } from '../galerie/donnees';
import { PageDeGalerie, routeurDeGalerie } from '../galerie/Page';
import { sansSelection } from '../ecrans/PageEcran';
import { META_DE_GALERIE } from '../galerie/donnees';
import { tableauPrincipal } from '../modele/modele';
import { normaliserEcran } from './noeuds';

const [premiere, deuxieme] = COMMANDES as [typeof COMMANDES[0], typeof COMMANDES[0]];
const largeurDOrigine = window.innerWidth;
beforeEach(() => { window.innerWidth = 1440; });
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
    expect(noms).toEqual(['Ouvrir', 'Ouvrir en pleine page', 'Copier le lien', 'Valider', 'Refuser']);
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
