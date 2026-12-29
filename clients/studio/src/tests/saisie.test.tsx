import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { clientRequetes, CLES, requeteFiche, useFiche } from '../api/requetes';
import { saisir, saisirABlanc, statut } from '../api/saisies';
import { confirmer, Confirmation, ContexteElement, EtatSaisie, Propriete } from '../atelier/saisie';

const element = { sorte: 'entite', module: 'achats', nom: 'Demande' };
const fiche = (label: string, empreinteElement: string) => ({ sorte: 'entite', label, empreinteElement });
let envois: any[];
/** Fiche que tient le serveur : celle de sa dernière réponse. */
let tenue: any;
let reponse: (corps: any) => [unknown, number?];
beforeEach(() => {
  envois = [];
  tenue = fiche('Demande', 'e1');
  statut.poser(null);
  clientRequetes.clear();
  clientRequetes.setQueryData(CLES.fiche(element), fiche('Demande', 'e1'));
  clientRequetes.setQueryData(CLES.conversation, { conversation: null });
  reponse = (c) => [{ ecrit: true, fiche: fiche(c.operation.label, `e${envois.length + 1}`), touches: { modules: [] }, projet: {} }];
  vi.stubGlobal('fetch', vi.fn(async (adresse: string, o: any) => {
    if (!String(adresse).endsWith('/api/saisies') || o?.method !== 'POST') return new Response(JSON.stringify(String(adresse).includes('/api/modele/element') ? tenue : {}), { headers: { 'content-type': 'application/json' } });
    const corps = JSON.parse(o.body);
    envois.push(corps);
    const [r, status = 200] = reponse(corps);
    tenue = (r as any).fiche ?? tenue;
    return new Response(JSON.stringify(r), { status, headers: { 'content-type': 'application/json' } });
  }));
});
const Lue = () => <p>{useFiche(element).data?.label}</p>;
const op = (label: string) => ({ op: 'modifierEntite', label });
const monter = (contenu: ReactNode) => render(<QueryClientProvider client={clientRequetes}><ContexteElement.Provider value={element}>{contenu}<EtatSaisie /><Confirmation /></ContexteElement.Provider></QueryClientProvider>);

it('un champ s\'enregistre à sa sortie, avec l\'empreinte de la fiche', async () => {
  const u = userEvent.setup();
  monter(<Propriete label="Libellé" valeur="Demande" op={op} />);
  const champ = screen.getByRole('textbox', { name: 'Libellé' });
  await u.clear(champ);
  await u.type(champ, 'Demande d\'achat{Enter}');
  await screen.findByText(/Enregistré dans le brouillon/);
  expect(envois).toEqual([{ element, empreinteElement: 'e1', operation: { op: 'modifierEntite', label: 'Demande d\'achat' } }]);
  expect(screen.getByRole('button', { name: 'Annuler' })).toBeTruthy();
});
it('Échap rend la valeur d\'avant sans rien envoyer ; un champ quitté inchangé n\'envoie rien', async () => {
  const u = userEvent.setup();
  monter(<Propriete label="Libellé" valeur="Demande" op={op} />);
  const champ = screen.getByRole<HTMLInputElement>('textbox', { name: 'Libellé' });
  await u.type(champ, ' bis{Escape}');
  expect(champ.value).toBe('Demande');
  await u.click(champ);
  await u.tab();
  expect(envois).toEqual([]);
});
it('un refus se dit sous le champ et garde ce qui est tapé', async () => {
  const u = userEvent.setup();
  reponse = () => [{ erreur: 'ce libellé est pris', code: 'x' }, 400];
  monter(<Propriete label="Libellé" valeur="Demande" op={op} />);
  const champ = screen.getByRole<HTMLInputElement>('textbox', { name: 'Libellé' });
  await u.clear(champ);
  await u.type(champ, 'Autre{Enter}');
  expect((await screen.findByRole('alert')).textContent).toBe('Ce libellé est pris');
  expect(champ.value).toBe('Autre');
  expect(champ.getAttribute('aria-invalid')).toBe('true');
});
it('élément changé entre-temps : fiche à jour, saisie gardée, puis réappliquée par une nouvelle validation', async () => {
  const u = userEvent.setup();
  reponse = () => [{ erreur: 'l\'élément a changé', code: 'element-change', fiche: fiche('Demande interne', 'e7') }, 409];
  monter(<Propriete label="Libellé" valeur="Demande" op={op} />);
  const champ = screen.getByRole<HTMLInputElement>('textbox', { name: 'Libellé' });
  await u.clear(champ);
  await u.type(champ, 'Autre{Enter}');
  await screen.findByText(/a changé entre-temps/);
  expect(champ.value).toBe('Autre');
  reponse = () => [{ ecrit: true, fiche: fiche('Autre', 'e8'), touches: { modules: [] }, projet: {} }];
  await u.click(champ);
  await u.keyboard('{Enter}');
  await waitFor(() => expect(envois).toHaveLength(2));
  expect(envois[1].empreinteElement).toBe('e7');
});
it('un champ qui se ferme pendant qu\'on y écrit envoie ce qu\'il contient', async () => {
  const u = userEvent.setup();
  reponse = () => [{ erreur: 'l\'assistant prépare des changements', code: 'conversation-en-cours' }, 409];
  monter(<Propriete label="Libellé" valeur="Demande" op={op} />);
  const champ = screen.getByRole('textbox', { name: 'Libellé' });
  await u.type(champ, ' neuve');
  clientRequetes.setQueryData(CLES.conversation, { conversation: { statut: 'en cours', mode: 'proposer' } });
  await waitFor(() => expect(envois[0]?.operation.label).toBe('Demande neuve'));
  expect((champ as HTMLInputElement).value).toBe('Demande neuve');
});
it('une fiche lue avant une écriture, et qui n\'est plus à l\'écran, est relue avant de servir d\'empreinte', async () => {
  await clientRequetes.invalidateQueries({ queryKey: CLES.fiche(element) });
  tenue = fiche('Demande', 'e4');
  await saisir(element, op('Autre'));
  expect(envois[0].empreinteElement).toBe('e4');
});
it('une fiche à l\'écran, que notre propre saisie fait relire, est attendue avant de servir d\'empreinte', async () => {
  monter(<Lue />);
  await screen.findByText('Demande');
  const module = { sorte: 'module', module: 'achats' };
  clientRequetes.setQueryData(CLES.fiche(module), { sorte: 'module', empreinteElement: 'm1' });
  reponse = () => { tenue = fiche('Convention', 'e2'); return [{ ecrit: true, touches: { modules: [] }, projet: {} }]; };
  await saisir(module, op('Convention')); // l'objet a changé, la page ne l'a pas encore relu
  await saisirABlanc(element, { op: 'supprimerEntite' });
  expect(envois[1]).toMatchObject({ aBlanc: true, empreinteElement: 'e2' });
});
it('une lecture d\'avance partie avant une écriture, et revenue après, ne passe pas pour la fiche à jour', async () => {
  const droits = { sorte: 'droitsApplication' };
  clientRequetes.setQueryData(CLES.fiche(droits), { sorte: 'droitsApplication', empreinteElement: 'd1' });
  await clientRequetes.invalidateQueries({ queryKey: CLES.fiche(droits) });
  const vrai = globalThis.fetch;
  let rendre = () => {};
  let tard = true;
  vi.stubGlobal('fetch', vi.fn(async (adresse: string, o: any) => {
    if (!String(adresse).includes('sorte=droitsApplication')) return vrai(adresse, o);
    const avant = tard ? 'd1' : 'd2';
    if (tard) { tard = false; await new Promise<void>((r) => { rendre = r; }); }
    return new Response(JSON.stringify({ sorte: 'droitsApplication', empreinteElement: avant }), { headers: { 'content-type': 'application/json' } });
  }));
  const lecture = clientRequetes.prefetchQuery(requeteFiche(droits)); // survol d'un lien
  await waitFor(() => expect(tard).toBe(false));
  await saisir(element, op('Autre'));
  rendre();
  await lecture;
  await saisir(droits, { op: 'ajouterRoleApplication' });
  expect(envois[1].empreinteElement).toBe('d2');
});
it('deux saisies partent l\'une après l\'autre, la seconde avec l\'empreinte rendue par la première', async () => {
  const u = userEvent.setup();
  monter(<><Propriete label="Un" type="bascule" valeur={false} op={() => op('a')} /><Propriete label="Deux" type="bascule" valeur={false} op={() => op('b')} /></>);
  await u.click(screen.getByRole('switch', { name: 'Un' }));
  await u.click(screen.getByRole('switch', { name: 'Deux' }));
  await waitFor(() => expect(envois).toHaveLength(2));
  expect(envois.map((e) => e.empreinteElement)).toEqual(['e1', 'e2']);
});
it('une suppression est jouée à blanc, dite en chiffres, puis confirmée', async () => {
  const u = userEvent.setup();
  monter(<p>page</p>);
  reponse = (c) => [c.aBlanc ? { utilisePar: { texte: 'Utilisé par 4 écrans' }, introduites: [{ gravite: 'erreur', message: 'm' }] } : { ecrit: true, touches: { modules: [] }, projet: {} }];
  await confirmer({ titre: 'Supprimer « Demande » ?', element, op: { op: 'supprimerEntite' } });
  const f = await screen.findByRole('alertdialog');
  expect(f.textContent).toContain('Utilisé par 4 écrans');
  expect(f.textContent).toContain('1 référence restera à corriger');
  await u.click(screen.getByRole('button', { name: 'Supprimer' }));
  await waitFor(() => expect(envois.map((e) => Boolean(e.aBlanc))).toEqual([true, false]));
});
