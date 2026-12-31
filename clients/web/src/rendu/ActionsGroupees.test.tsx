// Agir sur plusieurs dossiers d'une liste (docs/conception-actions-groupees.md), sur les données de la galerie :
// « Valider » et « Refuser » sont permises sur plusieurs dossiers, et possibles dans l'état « Soumise » seulement.
import { App as Antd } from 'antd';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { COMMANDES, META_DE_GALERIE } from '../galerie/donnees';
import { PageDeGalerie, routeurDeGalerie } from '../galerie/Page';
import { affichage } from '../theme/affichage';

const LISTE = '/e/atelier/commande-list';
const soumises = COMMANDES.slice(0, 20).filter((c) => c.statut === 'SOUMISE');
const [s1, s2, s3] = soumises as [typeof COMMANDES[0], typeof COMMANDES[0], typeof COMMANDES[0]];
const autre = COMMANDES.find((c) => c.statut === 'VALIDEE')!;
const largeurDOrigine = window.innerWidth;
beforeEach(() => { window.innerWidth = 1440; window.localStorage.clear(); affichage.pour('essai', 'awa'); });
afterEach(() => { window.innerWidth = largeurDOrigine; });

const probleme = (status: number, corps: unknown) => Promise.resolve(new Response(JSON.stringify(corps), { status, headers: { 'content-type': 'application/problem+json' } }));

function ouvrir(repondre: (appel: string, corps?: unknown) => Promise<Response> | void = () => undefined, adresse = `${LISTE}?taille=20`) {
  const envois: { id: string; transition: string; corps: unknown }[] = [];
  const appels: string[] = [];
  const routeur = routeurDeGalerie(adresse);
  render(<Antd><PageDeGalerie routeur={routeur} noter={(appel, corps) => {
    appels.push(appel);
    const [, id, transition] = /^POST .*\/([^/]+)\/transitions\/([^/]+)$/.exec(appel) ?? [];
    if (id && transition) envois.push({ id, transition, corps });
    return repondre(appel, corps);
  }} /></Antd>);
  return { routeur, envois, appels };
}
const cocher = async (...l: { _display?: string }[]) => { for (const x of l) fireEvent.click(await screen.findByRole('checkbox', { name: `Sélectionner ${x._display}` })); };
const barre = () => screen.getByRole('toolbar', { name: 'Actions sur la sélection' });
const action = (nom: RegExp) => within(barre()).getByRole('button', { name: nom });
const confirmer = async (nom: string) => fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: nom }));

describe('sélection', () => {
  it('compte ce que chaque action peut traiter et nomme ce qui sera laissé', async () => {
    const { envois } = ouvrir();
    await cocher(s1, s2, autre);
    expect(within(barre()).getByRole('status').textContent).toBe('Sélection : 3');
    fireEvent.click(action(/^Valider · 2$/));
    const fenetre = await screen.findByRole('dialog');
    expect(fenetre.textContent).toContain('Valider 2 commandes ?');
    expect(fenetre.textContent).toContain(`${s1._display}, ${s2._display}. Chaque dossier est traité séparément`);
    expect(fenetre.textContent).toMatch(new RegExp(`Sera laissé de côté : 1${autre._display}`));
    fireEvent.click(within(fenetre).getByRole('button', { name: 'Valider' }));
    await screen.findByText('Valider : enregistré pour 2 commandes');
    // Une requête par dossier, avec la version lue ; le dossier laissé reste coché.
    expect(envois).toEqual([s1, s2].map((c) => ({ id: c.id, transition: 'valider', corps: expect.objectContaining({ _version: 1 }) as unknown })));
    await waitFor(() => expect(within(barre()).getByText('1')).toBeTruthy());
    expect(action(/^Valider$/)).toHaveProperty('disabled', true);
  });

  it("dit ce qui attend maintenant un accord, quand l'action envoie des demandes", async () => {
    // La même liste, avec une transition groupée hors de tout circuit : elle en ouvre un, sauf pour un dossier sur trois.
    const transition = META_DE_GALERIE.workflows.flatMap((w) => w.transitions).find((t) => t.id === 'valider')!;
    const avant = transition.approval;
    delete transition.approval;
    try {
      ouvrir((appel) => {
        const id = /([^/]+)\/transitions\//.exec(appel)?.[1];
        return id ? Promise.resolve(new Response(JSON.stringify({ id, _approval: id === s3.id ? null : { transition: 'accorder', steps: [], canDecide: false } }), { status: 200, headers: { 'content-type': 'application/json' } })) : undefined;
      });
      const envoyer = async (...l: typeof soumises) => {
        await cocher(...l);
        fireEvent.click(action(/^Valider/));
        await confirmer('Valider');
      };
      await envoyer(s1, s2);
      await screen.findByText("Valider : enregistré pour 2 commandes, en attente d'approbation");
      await waitFor(() => expect(screen.queryByRole('toolbar', { name: 'Actions sur la sélection' })).toBeNull());
      await envoyer(s1, s2, s3);
      await screen.findByText("Valider : enregistré pour 3 commandes, dont 2 en attente d'approbation");
    } finally {
      transition.approval = avant;
    }
  });

  it('se vide quand un critère change, et suit la personne d\'une page à l\'autre', async () => {
    const { routeur } = ouvrir(undefined, `${LISTE}?taille=10`);
    await cocher(s1);
    fireEvent.click(within(screen.getByTitle('2')).getByText('2'));
    await screen.findByRole('checkbox', { name: `Sélectionner ${COMMANDES[10]!._display}` });
    await cocher(COMMANDES[10]!);
    expect(within(barre()).getByRole('status').textContent).toBe('Sélection : 2');
    await act(() => routeur.navigate(`${LISTE}?taille=10&f.statut=est:SOUMISE`));
    await waitFor(() => expect(screen.queryByRole('toolbar', { name: 'Actions sur la sélection' })).toBeNull());
  });

  it('coche une plage, la page, puis toute la vue ; la barre d\'espace coche la ligne qui a le focus', async () => {
    ouvrir(undefined, `${LISTE}?taille=10`);
    await cocher(COMMANDES[1]!);
    fireEvent.click(screen.getByRole('checkbox', { name: `Sélectionner ${COMMANDES[4]!._display}` }), { shiftKey: true });
    expect(within(barre()).getByRole('status').textContent).toBe('Sélection : 4');
    fireEvent.keyDown(screen.getByRole('link', { name: String(COMMANDES[4]!._display) }), { key: ' ' });
    expect(within(barre()).getByRole('status').textContent).toBe('Sélection : 3');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sélectionner les lignes affichées' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sélectionner les 24 lignes de la vue' }));
    await screen.findByText('Toute la vue est sélectionnée : 24 lignes.');
    expect(within(barre()).getByRole('status').textContent).toBe('Sélection : 24');
    fireEvent.click(within(barre()).getByRole('button', { name: 'Tout désélectionner' }));
    expect(screen.queryByRole('toolbar', { name: 'Actions sur la sélection' })).toBeNull();
  });

  it('ouvrir une fiche ne coche rien, cocher n\'ouvre rien', async () => {
    const { routeur } = ouvrir();
    await cocher(s1);
    expect(routeur.state.location.search).not.toContain('ouvert');
    fireEvent.click(screen.getByRole('link', { name: String(s2._display) }));
    await screen.findByRole('complementary');
    expect(within(barre()).getByRole('status').textContent).toBe('Sélection : 1');
  });
});

describe('traitement', () => {
  it('demande une fois les champs exigés, vides, et les envoie à chaque dossier', async () => {
    const { envois } = ouvrir();
    await cocher(s1, s2);
    fireEvent.click(action(/^Refuser…$/));
    await confirmer('Refuser');
    expect(await screen.findByText('« Note » est obligatoire')).toBeTruthy();
    expect(envois).toEqual([]);
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Budget épuisé' } });
    await confirmer('Refuser');
    await screen.findByText('Refuser : enregistré pour 2 commandes');
    expect(envois.map((e) => e.corps)).toEqual([1, 2].map(() => ({ values: { note: 'Budget épuisé' }, _version: 1 })));
  });

  it('un champ refusé par le serveur se corrige avant qu\'un seul dossier parte', async () => {
    const { envois } = ouvrir((appel) => (appel.endsWith('/validate') ? probleme(200, { valid: false, errors: [{ path: 'note', message: 'Motif trop court' }] }) : undefined));
    await cocher(s1, s2);
    fireEvent.click(action(/^Refuser…$/));
    fireEvent.change(await screen.findByLabelText('Note'), { target: { value: 'x' } });
    await confirmer('Refuser');
    expect(await screen.findByText('Motif trop court')).toBeTruthy();
    expect(envois).toEqual([]);
  });

  it('un refus n\'arrête pas les autres ; le compte rendu en donne le motif et le dossier reste coché', async () => {
    const { envois } = ouvrir((appel) => (appel.includes(`${s2.id}/transitions/`) ? probleme(409, { code: 'conflict', detail: 'Enregistrement modifié entre-temps.' }) : undefined));
    await cocher(s1, s2, s3);
    fireEvent.click(action(/^Valider$/));
    await confirmer('Valider');
    const rendu = await screen.findByText('Valider : enregistré pour 2 sur 3 commandes');
    expect(rendu.closest('[role=dialog]')!.textContent).toContain(`${s2._display} : Enregistrement modifié entre-temps.`);
    expect(envois.map((e) => e.id)).toEqual([s1.id, s2.id, s3.id]);
    fireEvent.click(screen.getByRole('button', { name: 'Compris' }));
    expect(within(barre()).getByRole('status').textContent).toBe('Sélection : 1');
  });

  it('« Arrêter » laisse finir le dossier en cours ; les suivants ne partent pas', async () => {
    let finir: (r: Response) => void = () => undefined;
    const { envois } = ouvrir((appel) => (/\/transitions\/valider$/.test(appel) ? new Promise((ok) => { finir = ok; }) : undefined));
    await cocher(s1, s2, s3);
    fireEvent.click(action(/^Valider$/));
    await confirmer('Valider');
    await waitFor(() => expect(within(barre()).getByRole('status').textContent).toBe('Valider : 0 sur 3'));
    expect(screen.getByRole('checkbox', { name: `Sélectionner ${s1._display}` })).toHaveProperty('disabled', true);
    fireEvent.click(action(/^Arrêter$/));
    await act(() => { finir(new Response('{"id":"x"}', { status: 200 })); return Promise.resolve(); });
    const rendu = await screen.findByText('Valider : enregistré pour 1 sur 3 commandes');
    expect(rendu.closest('[role=dialog]')!.textContent).toContain('vous avez arrêté');
    expect(envois.map((e) => e.id)).toEqual([s1.id]);
  });

  it('réseau coupé, réponse perdue : rien n\'est renvoyé, et l\'on vérifie avant de continuer', async () => {
    let coupe = false;
    const { envois } = ouvrir((appel) => {
      if (appel.includes(`${s2.id}/transitions/`)) coupe = true;
      return coupe ? Promise.reject(new TypeError('réseau')) : undefined;
    });
    await cocher(s1, s2, s3);
    fireEvent.click(action(/^Valider$/));
    await confirmer('Valider');
    const rendu = (await screen.findByText("La connexion s'est interrompue")).closest('[role=dialog]')!;
    expect(rendu.textContent).toContain(`${s2._display} : la demande est partie, la réponse n'est pas revenue.`);
    expect(rendu.textContent).toContain(String(s3._display));
    coupe = false;
    fireEvent.click(screen.getByRole('button', { name: 'Vérifier et relire la liste' }));
    // Même version qu'à l'envoi : la demande n'avait rien enregistré.
    await screen.findByText(`Valider : rien n'avait été enregistré pour « ${s2._display} »`);
    expect(envois.map((e) => e.id)).toEqual([s1.id, s2.id]);
    await waitFor(() => expect(within(barre()).getByRole('status').textContent).toBe('Sélection : 2'));
  });

  it('quitter la page pendant un traitement se confirme, puis arrête après le dossier en cours', async () => {
    let finir: (r: Response) => void = () => undefined;
    const { envois, routeur } = ouvrir((appel) => (/\/transitions\/valider$/.test(appel) ? new Promise((ok) => { finir = ok; }) : undefined));
    await cocher(s1, s2);
    fireEvent.click(action(/^Valider$/));
    await confirmer('Valider');
    await waitFor(() => expect(envois).toHaveLength(1));
    act(() => { void routeur.navigate('/e/atelier/commande-vide'); });
    fireEvent.click(await screen.findByRole('button', { name: 'Arrêter et quitter' }));
    await waitFor(() => expect(routeur.state.location.pathname).toBe('/e/atelier/commande-vide'));
    await act(() => { finir(new Response('{"id":"x"}', { status: 200 })); return Promise.resolve(); });
    await screen.findByText('Valider : enregistré pour 1 commande sur 2');
    expect(envois).toHaveLength(1);
  });
});

describe('écran étroit et lecture à la suite', () => {
  it('sur téléphone, un bouton montre les cases', async () => {
    window.innerWidth = 390;
    ouvrir();
    await screen.findByRole('link', { name: String(s1._display) });
    expect(screen.queryAllByRole('checkbox')).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Sélectionner' }));
    await cocher(s1);
    expect(barre()).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Terminer' }));
    expect(screen.queryAllByRole('checkbox')).toEqual([]);
  });

  it('« Traiter à la suite » ouvre la vue partagée sur le premier dossier où agir', async () => {
    const { routeur } = ouvrir();
    fireEvent.click(await screen.findByRole('button', { name: 'Traiter à la suite' }));
    const premier = COMMANDES.find((c) => c._allowed!.transitions.length)!;
    await waitFor(() => expect(routeur.state.location.search).toContain(`ouvert=${premier.id}`));
    expect(affichage.lire().ecrans['atelier:commande-list']?.conteneur).toBe('partage');
    expect(screen.queryByRole('button', { name: 'Traiter à la suite' })).toBeNull();
  });
});
