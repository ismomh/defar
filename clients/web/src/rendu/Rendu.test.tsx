import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Enregistrement } from '../api/types';
import { dessiner } from '../tests/banc';
import { META, espaces } from '../tests/modele';
import { composantsConnus } from './index';
import { assainir } from './html';
import { enregistrer } from './Rendu';

const COMMANDE: Enregistrement = {
  id: 'c1', _display: 'Papier', _version: 2, objet: 'Papier', note: null, quantite: 3, total: 229500, urgent: false, priorite: 'BASSE', statut: 'VALIDEE',
  livraison: '2027-01-20', client: { id: 'k1', _display: 'Teranga Conseil', ville: 'Dakar' }, etiquettes: [], lignes: [],
  _allowed: { update: true, delete: false, transitions: ['clore'] },
};
const texteDe = (element: Element | null) => espaces(element?.textContent ?? '');

describe('vocabulaire wf', () => {
  it('a un dessin pour chaque composant du registre wf, et pour les ajouts de la plateforme', () => {
    const registre = JSON.parse(readFileSync(resolve(process.cwd(), '../../src/wf-registre.json'), 'utf8')) as { composants: Record<string, unknown> };
    const attendus = Object.keys(registre.composants).map((nom) => nom.replace(/^wf-/, ''));
    expect(attendus.length).toBeGreaterThan(30);
    expect(attendus.filter((nom) => !composantsConnus().includes(nom))).toEqual([]);
    expect(composantsConnus()).toContain('field');
  });
});

describe('texte et repli', () => {
  it('assainit le HTML des écrans', () => {
    expect(assainir('<b>gras</b><script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">x</a>')).toBe('<b>gras</b><a>x</a>');
    expect(assainir('<a href="https://exemple.org" target="_blank">lien</a>')).toContain('rel="noopener noreferrer"');
    const { container } = dessiner(['Bonjour <strong>Awa</strong><script>window.pirate = true</script>']);
    expect(container.querySelector('strong')?.textContent).toBe('Awa');
    expect(container.querySelector('script')).toBeNull();
  });

  it("dessine un repli discret pour un composant inconnu, avec son contenu", () => {
    const { container } = dessiner([{ 'app-agenda': { vue: 'semaine', content: [{ badge: 'Contenu gardé' }] } }, { heading: { title: 'La suite' } }]);
    const repli = container.querySelector('.df-repli');
    expect(repli?.getAttribute('data-composant')).toBe('app-agenda');
    expect(repli?.textContent).toContain('Composant « app-agenda » non pris en charge');
    expect(repli?.textContent).toContain('Contenu gardé');
    expect(screen.getByRole('heading', { name: 'La suite' })).toBeTruthy();
  });

  it("ne casse que le composant dont le dessin échoue", () => {
    const muet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    enregistrer({ 'test-casse': () => { throw new Error('dessin impossible'); } });
    const { container } = dessiner([{ 'test-casse': {} }, { alert: { title: 'Toujours là' } }]);
    expect(container.textContent).toContain("Le composant « test-casse » n'a pas pu être affiché");
    expect(screen.getByText('Toujours là')).toBeTruthy();
    muet.mockRestore();
  });

  it('respecte hidden et les conditions when', () => {
    const contenu = [{ alert: { title: 'Masquée', hidden: true } }, { alert: { title: 'Sous condition', when: 'atelier:estChef' } }, { alert: { title: 'Autre condition', when: 'atelier:estGrande' } }];
    const inconnues = dessiner(contenu, { conditions: null });
    expect(inconnues.container.textContent).toBe('');
    inconnues.unmount();
    dessiner(contenu, { conditions: { 'atelier:estChef': true, 'atelier:estGrande': false } });
    expect(screen.getByText('Sous condition')).toBeTruthy();
    expect(screen.queryByText('Autre condition')).toBeNull();
    expect(screen.queryByText('Masquée')).toBeNull();
  });
});

describe('composants statiques', () => {
  it('dessine titre, alerte, pastille, note, étapes et indicateur écrits dans l’écran', () => {
    const { container } = dessiner([
      { heading: { title: 'Pilotage', subtitle: 'Vue du mois' } },
      { alert: { variant: 'warning', title: 'Attention', content: 'Budget presque atteint' } },
      { badge: { variant: 'success', content: 'Actif' } },
      { note: { label: 'Rappel', content: 'À revoir' } },
      { stepper: { steps: ['Saisie', 'Contrôle', 'Fin'], current: 2 } },
      { kpi: { label: 'Commandes', value: '12', trend: '+3' } },
      { progress: { value: 40, label: 'Avancement' } },
      { empty: { title: 'Rien ici' } },
    ]);
    expect(screen.getByRole('heading', { name: 'Pilotage' })).toBeTruthy();
    expect(screen.getByText('Vue du mois')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Budget presque atteint');
    expect(screen.getByText('Actif')).toBeTruthy();
    expect(container.querySelector('.df-note')?.textContent).toBe('RappelÀ revoir');
    expect([...container.querySelectorAll('.ant-steps-item-title')].map((e) => e.textContent)).toEqual(['Saisie', 'Contrôle', 'Fin']);
    expect(container.querySelector('.ant-steps-item-process')?.textContent).toContain('Contrôle');
    expect(container.querySelector('.df-indicateur')?.textContent).toContain('Commandes');
    expect(container.querySelector('.df-indicateur')?.textContent).toContain('12');
    expect(container.querySelector('.df-progression [role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('40');
    expect(screen.getByText('Rien ici')).toBeTruthy();
  });

  it("dessine une date de maquette avec le sélecteur de l'application (jj/mm/aaaa), pas celui du navigateur", () => {
    const { container } = dessiner([{ input: { label: 'Date', type: 'date' } }, { input: { label: 'Heure', type: 'time' } }]);
    expect(container.querySelector('input[type="date"], input[type="time"]')).toBeNull();
    expect(container.querySelectorAll('.ant-picker')).toHaveLength(2);
    expect((container.querySelector('.ant-picker input') as HTMLInputElement).placeholder).toBe('jj/mm/aaaa');
  });

  it('dessine une liste écrite dans l’écran : contenu, ou rows écrites dans une chaîne ou une liste', () => {
    const ecrites = (n: unknown) => [...dessiner([n]).container.querySelectorAll('.df-liste-titre')].map((e) => e.textContent);
    expect(ecrites({ list: 'Awa | Comité\nKoffi | Revue' })).toEqual(['Awa', 'Koffi']);
    expect(ecrites({ list: { rows: 'Simple|Liste' } })).toEqual(['Simple', 'Liste']);
    expect(ecrites({ list: { rows: ['Awa | Comité', 'Koffi'] } })).toEqual(['Awa', 'Koffi']);
    // rows numérique : lignes fictives de la maquette, rien à montrer dans une application.
    expect(ecrites({ list: { rows: 3 } })).toEqual([]);
  });

  it('dessine un tableau écrit dans l’écran et des onglets', () => {
    const { container } = dessiner([
      { table: { columns: 'Salle|Capacité', content: [['Baobab', 12], 'Fromager | 8'] } },
      { tabs: { content: [{ tab: { label: 'Un', active: true, content: ['Premier volet'] } }, { tab: { label: 'Deux', content: ['Second volet'] } }] } },
    ]);
    expect([...container.querySelectorAll('th')].map((e) => e.textContent)).toEqual(['Salle', 'Capacité']);
    expect([...container.querySelectorAll('tbody tr.ant-table-row')].map((r) => [...r.querySelectorAll('td')].map((d) => d.textContent))).toEqual([['Baobab', '12'], ['Fromager', '8']]);
    expect(screen.getAllByRole('tab').map((o) => o.textContent)).toEqual(['Un', 'Deux']);
    expect(screen.getByText('Premier volet')).toBeTruthy();
  });

  it('dessine un contrôle segmenté de wf, libre ou lié à une énumération, sans choix par défaut', () => {
    const { container } = dessiner([{ segmented: { label: 'Vue', items: ['Liste', 'Carte'] } }]);
    const boutons = within(container).getAllByRole('radio') as HTMLInputElement[];
    expect(boutons.map((b) => [b.value, b.checked])).toEqual([['Liste', false], ['Carte', false]]);
    const marque = dessiner([{ segmented: { items: ['Liste', '*Carte'] } }]).container;
    expect((within(marque).getAllByRole('radio') as HTMLInputElement[]).map((b) => b.checked)).toEqual([false, true]);
    const lie = dessiner([{ segmented: { bind: 'priorite' } }], { enregistrement: COMMANDE });
    const radios = within(lie.container.querySelector('[data-champ="priorite"]') as HTMLElement).getAllByRole('radio') as HTMLInputElement[];
    expect(radios.map((r) => [r.value, r.checked])).toEqual([['BASSE', true], ['HAUTE', false]]);
    fireEvent.click(radios[1]!);
    expect(lie.formulaire!.definir).toHaveBeenCalledWith('priorite', 'HAUTE');
  });

  it("fait suivre aux étapes l'état de l'enregistrement quand elles reprennent les états du workflow", () => {
    const etapes = { stepper: { steps: ['Brouillon', 'Validée', 'Close'], current: 1 } };
    const validee = dessiner([etapes], { enregistrement: COMMANDE });
    expect(validee.container.querySelector('.ant-steps-item-process')?.textContent).toContain('Validée');
    validee.unmount();
    const ailleurs = dessiner([etapes], { enregistrement: { ...COMMANDE, statut: 'REFUSEE' } });
    expect(ailleurs.container.querySelector('.ant-steps-item-process')).toBeNull();
  });
});

describe('ajouts de la plateforme', () => {
  it('dessine un champ saisissable avec le libellé, l’aide et l’obligation du modèle', () => {
    const { container, formulaire } = dessiner([{ field: { bind: 'objet' } }], { enregistrement: COMMANDE });
    const champ = container.querySelector('[data-champ="objet"]')!;
    const saisie = within(champ as HTMLElement).getByLabelText(/Objet/) as HTMLInputElement;
    expect(saisie.value).toBe('Papier');
    expect(saisie.maxLength).toBe(80);
    expect(champ.querySelector('.ant-form-item-required')).not.toBeNull();
    expect(champ.textContent).toContain('Ce qui est commandé');
    fireEvent.change(saisie, { target: { value: 'Papier A3' } });
    expect(formulaire!.definir).toHaveBeenCalledWith('objet', 'Papier A3');
  });

  it("dépose un spécimen de signature sans jamais le montrer : ni aperçu, ni téléchargement (décision 8 amendée)", () => {
    const membres = META.entities['atelier:Commande']!.members;
    membres.visa = { kind: 'attribute', type: 'image', name: 'visa', label: 'Visa', access: 'write', accept: ['image/png'], renderOnly: { holder: 'client' } };
    try {
      const visa = { name: 'visa.png', size: 2048, contentType: 'image/png' };
      const { container, appels, unmount } = dessiner([{ field: { bind: 'visa' } }], { enregistrement: { ...COMMANDE, visa } });
      const champ = container.querySelector('[data-champ="visa"]')!;
      expect(champ.querySelector('.df-depot-seul')).not.toBeNull();
      expect(champ.textContent).toContain('visa.png');
      expect(champ.textContent).toContain('Jamais affichée');
      expect(champ.querySelector('img')).toBeNull();
      expect(within(champ as HTMLElement).queryByRole('button', { name: /visa\.png/ })).toBeNull();
      expect(within(champ as HTMLElement).getByRole('button', { name: /Remplacer/ })).toBeTruthy();
      expect(within(champ as HTMLElement).queryByRole('button', { name: /Retirer/ })).toBeNull();
      expect(appels.filter((a) => a.includes('/api/files'))).toEqual([]);
      unmount();
      // En lecture (enregistrement figé), le nom et la taille seulement.
      const lu = dessiner([{ field: { bind: 'visa' } }], { enregistrement: { ...COMMANDE, visa, _allowed: { update: false, delete: false, transitions: [] } } });
      const enLecture = lu.container.querySelector('[data-champ="visa"]')!;
      expect(enLecture.querySelector('.df-fichier-seul')?.textContent).toContain('visa.png');
      expect(enLecture.querySelector('img, button')).toBeNull();
      expect(lu.appels.filter((a) => a.includes('/api/files'))).toEqual([]);
    } finally {
      delete membres.visa;
    }
  });

  it("affiche en lecture ce qui ne se saisit pas : calculé, état, chemin, enregistrement figé", () => {
    const { container } = dessiner([{ field: { bind: 'total' } }, { field: { bind: 'statut' } }, { field: { bind: 'client.ville' } }, { field: { bind: 'livraison' } }, { field: { bind: 'note' } }], {
      enregistrement: { ...COMMANDE, _allowed: { update: false, delete: false, transitions: [] } },
    });
    expect(container.querySelectorAll('input, textarea')).toHaveLength(0);
    expect(texteDe(container.querySelector('[data-champ="total"] .df-valeur'))).toBe('229 500 F CFA');
    expect(container.querySelector('[data-champ="statut"] .df-etat')?.textContent).toBe('Validée');
    expect(texteDe(container.querySelector('[data-champ="client.ville"]'))).toBe('Client – VilleDakar');
    expect(container.querySelector('[data-champ="livraison"] .df-valeur')?.textContent).toBe('20/01/2027');
    expect(container.querySelector('[data-champ="note"] .df-valeur')?.textContent).toBe('—');
  });

  it("fait disparaître ce que l'utilisateur n'a pas le droit de lire, au lieu de l'afficher vide", () => {
    const ecran = [{ field: { bind: 'objet' } }, { field: { bind: 'salaire' } }, { field: { bind: 'client.chiffre' } }, { field: { bind: 'client.nom' } }, { field: { bind: 'note' } }, { stat: { label: 'Salaire', bind: 'salaire' } }];
    const champs = (c: HTMLElement) => [...c.querySelectorAll('[data-champ]')].map((e) => e.getAttribute('data-champ'));
    const { container, unmount } = dessiner(ecran, { enregistrement: COMMANDE });
    expect(champs(container)).toEqual(['objet', 'client.nom', 'note']);
    expect(container.textContent).not.toContain('Salaire');
    unmount();
    // Un approbateur désigné reçoit l'enregistrement entier : ce qui est servi se montre, même vide.
    const approbateur = dessiner(ecran, { enregistrement: { ...COMMANDE, salaire: null } });
    expect(champs(approbateur.container)).toEqual(['objet', 'salaire', 'client.nom', 'note']);
  });

  it("retire d'un tableau la colonne que l'utilisateur ne peut pas lire, en gardant les titres des autres", async () => {
    const { container } = dessiner([{ table: { bind: ['objet', 'salaire', 'client.chiffre', 'total'], columns: ['Demande', 'Paie', 'CA', 'Coût'] } }], {
      reponses: { 'GET /api/data/atelier/Commande': { items: [COMMANDE], page: 1, size: 50, total: 1 } },
    });
    await waitFor(() => expect(container.querySelectorAll('tbody tr.ant-table-row')).toHaveLength(1));
    expect([...container.querySelectorAll('th')].map((e) => e.textContent)).toEqual(['Demande', 'Coût', 'Actions']);
  });

  it("écrit un décimal sans zéros imposés et arrondit la saisie à l'échelle du modèle", () => {
    const { container, formulaire } = dessiner([{ field: { bind: 'taux' } }], { enregistrement: { ...COMMANDE, taux: 50 } });
    const saisie = container.querySelector('[data-champ="taux"] input') as HTMLInputElement;
    // « 50,00 » se lirait mal ; « 50,000 » passerait pour cinquante mille.
    expect(saisie.value).toBe('50');
    fireEvent.change(saisie, { target: { value: '1,2345' } });
    expect(formulaire!.definir).toHaveBeenLastCalledWith('taux', 1.23);
  });

  it("accroche à chaque champ les erreurs rendues par le serveur", () => {
    const { container } = dessiner([{ field: { bind: 'objet' } }, { field: { bind: 'quantite' } }], {
      enregistrement: COMMANDE, formulaire: { erreurs: { quantite: ['doit être au moins 1'] } },
    });
    expect(container.querySelector('[data-champ="quantite"] .ant-form-item-explain-error')?.textContent).toBe('doit être au moins 1');
    expect(container.querySelector('[data-champ="objet"] .ant-form-item-explain-error')).toBeNull();
  });

  it('relie au modèle un composant de saisie wf qui porte un bind', () => {
    const { container, formulaire } = dessiner([{ radio: { bind: 'priorite', inline: true } }, { input: { bind: 'note', label: 'Commentaire' } }, { input: { label: 'Libre', value: 'maquette' } }], { enregistrement: COMMANDE });
    const radios = within(container.querySelector('[data-champ="priorite"]') as HTMLElement).getAllByRole('radio') as HTMLInputElement[];
    expect(radios.map((r) => [r.value, r.checked])).toEqual([['BASSE', true], ['HAUTE', false]]);
    expect(container.querySelector('[data-champ="priorite"]')?.textContent).toContain('BasseHaute');
    fireEvent.click(radios[1]!);
    expect(formulaire!.definir).toHaveBeenCalledWith('priorite', 'HAUTE');
    expect(container.querySelector('[data-champ="note"] label')?.textContent).toBe('Commentaire');
    expect(container.querySelector('[data-champ="note"] textarea')).not.toBeNull();
    expect((screen.getByLabelText('Libre') as HTMLInputElement).value).toBe('maquette');
  });

  it("ne dessine pas un message flottant sans condition : il annoncerait un acte non fait", () => {
    dessiner([{ toast: { title: 'Commande passée', floating: true } }, { toast: { title: 'À savoir' } }]);
    expect(screen.queryByText('Commande passée')).toBeNull();
    expect(screen.getByText('À savoir')).toBeTruthy();
  });

  it("ne montre un bouton que si son action est permise maintenant", () => {
    dessiner([
      { button: { content: 'Enregistrer', operation: 'save' } },
      { button: { content: 'Supprimer', operation: 'delete' } },
      { button: { content: 'Clore', transition: 'clore' } },
      { button: { content: 'Refuser', transition: 'refuser' } },
      { button: { content: 'Simple' } },
    ], { enregistrement: COMMANDE });
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Enregistrer', 'Clore', 'Simple']);
  });

  it("montre désactivée, avec son motif, une transition dont seule la condition n'est pas remplie", async () => {
    dessiner([
      { button: { content: 'Clore', transition: 'clore' } },
      { button: { content: 'Refuser', transition: 'refuser' } },
      { button: { content: 'Livrer', transition: 'livrer' } },
      { button: { content: 'Valider', transition: 'valider' } },
    ], {
      enregistrement: { ...COMMANDE, _allowed: { update: true, delete: false, transitions: [], unavailable: {
        clore: { code: 'condition', message: 'La commande doit avoir une ligne', rule: 'atelier:aDesLignes' },
        refuser: { code: 'forbidden', message: 'Vous ne pouvez pas déclencher « Refuser »' },
        livrer: { code: 'state', message: 'Impossible dans l\'état « Validée »' },
        valider: { code: 'approval', message: 'En attente d\'approbation : « Direction »' },
      } } },
    });
    const clore = screen.getByRole('button', { name: 'Clore' });
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Clore']);
    expect((clore as HTMLButtonElement).disabled).toBe(true);
    expect(clore.getAttribute('aria-description')).toBe('La commande doit avoir une ligne');
    expect(clore.dataset.regle).toBe('atelier:aDesLignes');
    fireEvent.mouseEnter(clore.closest('.df-transition-indisponible')!);
    await waitFor(() => expect(screen.getByRole('tooltip').textContent).toBe('La commande doit avoir une ligne'));
  });

  it('enregistre et déclenche une transition par le formulaire', async () => {
    const { formulaire } = dessiner([{ button: { content: 'Enregistrer', operation: 'save' } }, { button: { content: 'Clore', transition: 'clore' } }], { enregistrement: COMMANDE });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(formulaire!.enregistrer).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Clore' }));
    await waitFor(() => expect(formulaire!.declencher).toHaveBeenCalledWith('clore', undefined));
  });

  it('montre le refus d\'une transition dans sa fenêtre : sur ses champs, et en tête ce qui se corrige sur le formulaire', async () => {
    const avant = META.workflows;
    META.workflows = [{ id: 'cycle', entity: 'atelier:Commande', stateField: 'statut', initial: 'BROUILLON', final: ['CLOSE'], editableStates: [],
      transitions: [{ id: 'livrer', label: 'Livrer', from: ['VALIDEE'], to: 'VALIDEE', requires: ['livraison'] }] }];
    try {
      dessiner([{ button: { content: 'Livrer', transition: 'livrer' } }], {
        enregistrement: { ...COMMANDE, _allowed: { update: true, delete: false, transitions: ['livrer'] } },
        formulaire: { erreurs: { livraison: ['Trop tôt'], objet: ['Déjà utilisé'] }, alertes: ['Règle générale enfreinte'] },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Livrer' }));
      const fenetre = screen.getByRole('dialog');
      expect(fenetre.querySelector('.ant-form-item-explain')?.textContent).toBe('Trop tôt');
      const tete = fenetre.querySelector('.df-alerte-de-tete')!;
      expect(tete.textContent).toContain('Règle générale enfreinte');
      expect(tete.textContent).toContain('Objet : Déjà utilisé');
      expect(tete.textContent).not.toContain('Trop tôt');
      fireEvent.click(within(tete as HTMLElement).getByRole('button', { name: 'Fermer et corriger' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    } finally {
      META.workflows = avant;
    }
  });

  it("n'offre pas de créer ce que l'utilisateur ne peut pas créer", () => {
    dessiner([{ button: { content: 'Nouvelle commande', operation: 'create' } }]);
    expect(screen.getByRole('button', { name: 'Nouvelle commande' })).toBeTruthy();
    dessiner([{ button: { content: 'Nouveau client', operation: 'create' } }], { entite: 'atelier:Client' });
    expect(screen.queryByRole('button', { name: 'Nouveau client' })).toBeNull();
  });

  it("remplit un tableau lié depuis l'API, avec les libellés et les formats du modèle", async () => {
    const { container, appels } = dessiner([{ table: { bind: ['objet', 'client.nom', 'total', 'statut', 'livraison'], sort: ['-livraison'], empty: 'Aucune commande' } }], {
      reponses: { 'GET /api/data/atelier/Commande': { items: [{ ...COMMANDE, client: { id: 'k1', _display: 'Teranga Conseil', nom: 'Teranga Conseil' } }], page: 1, size: 50, total: 1 } },
    });
    await waitFor(() => expect(container.querySelectorAll('tbody tr.ant-table-row')).toHaveLength(1));
    expect([...container.querySelectorAll('th')].map((e) => e.textContent)).toEqual(['Objet', 'Client', 'Total', 'Statut', 'Livraison', 'Actions']);
    expect([...container.querySelectorAll('tbody tr.ant-table-row td')].map((d) => texteDe(d))).toEqual(['Papier', 'Teranga Conseil', '229 500 F CFA', 'Validée', '20/01/2027', '']);
    const appel = appels.find((a) => a.startsWith('GET /api/data/atelier/Commande?'))!;
    // Tableau principal de l'écran : le serveur reprend lui-même son tri et son filtre (paramètre screen).
    expect(appel).toContain('fields=objet,client.nom,total,statut,livraison');
    expect(appel).toContain('screen=atelier:banc');
    expect(appel).not.toContain('sort=');
  });

  it("ne prend le compte et la page de l'adresse que pour la liste de l'entité de l'écran", async () => {
    const page = (total: number, items: unknown[]) => ({ items, page: 1, size: 20, total });
    const { appels, compter } = dessiner([
      { table: { bind: ['objet'], paged: true } },
      { table: { entity: 'atelier:Client', bind: ['nom'], paged: true } },
    ], {
      template: 'list', adresse: '/?page=2',
      reponses: {
        'GET /api/data/atelier/Commande': page(43, [COMMANDE]),
        'GET /api/data/atelier/Client': page(1, [{ id: 'k1', _display: 'Teranga Conseil', nom: 'Teranga Conseil' }]),
      },
    });
    await screen.findByText('Papier');
    await screen.findByText('Teranga Conseil');
    await waitFor(() => expect(compter).toHaveBeenLastCalledWith(43));
    expect(compter).not.toHaveBeenCalledWith(1);
    expect(appels.find((a) => a.startsWith('GET /api/data/atelier/Commande?'))).toContain('page=2');
    expect(appels.find((a) => a.startsWith('GET /api/data/atelier/Client?'))).toContain('page=1');
  });

  it("compte les enregistrements d'un indicateur lié à une règle de filtre", async () => {
    const { container, appels } = dessiner([{ kpi: { label: 'En cours', entity: 'atelier:Commande', filter: 'atelier:enCours' } }], {
      entite: null, reponses: { 'GET /api/data/atelier/Commande/aggregate': { entity: 'atelier:Commande', columns: [{ key: 'count', kind: 'measure', function: 'count', type: 'integer' }], rows: [{ count: 7 }], total: 1, truncated: false } },
    });
    await waitFor(() => expect(container.querySelector('.df-indicateur')?.textContent).toContain('7'));
    // Compté par le serveur, sans lire de ligne.
    expect(appels.some((a) => a.includes('/aggregate') && a.includes('measure=count') && a.includes('filter={"rule":"atelier:enCours"}'))).toBe(true);
  });
});

describe("export d'un tableau", () => {
  const liste = { table: { bind: ['objet'], entity: 'atelier:Commande', filter: 'atelier:enCours', sort: ['-objet'] } };
  const synthese = { table: { id: 'par-client', entity: 'atelier:Commande', group: 'client', measure: ['count'], filter: 'atelier:enCours' } };
  const bouton = (plus: object = {}) => ({ button: { content: 'Exporter', operation: 'export', ...plus } });
  const demandes = (appels: string[]) => appels.filter((a) => a.includes('/export'));
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  it('propose Excel puis CSV, et laisse au serveur la règle et le tri du tableau', async () => {
    const { appels } = dessiner([liste, bouton()], { exports: ['xlsx', 'csv'] });
    fireEvent.click(screen.getByRole('button', { name: /Exporter/ }));
    expect((await screen.findAllByRole('menuitem')).map((e) => e.textContent)).toEqual(['Excel (.xlsx)', 'CSV (.csv)']);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Excel (.xlsx)' }));
    await waitFor(() => expect(demandes(appels)).toEqual(['GET /api/screens/atelier/banc/export?format=xlsx']));
  });

  it('désigne la synthèse que cite le bouton', async () => {
    const { appels } = dessiner([liste, synthese, bouton({ target: 'par-client' })], { exports: ['xlsx', 'csv'] });
    fireEvent.click(screen.getByRole('button', { name: /Exporter/ }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'CSV (.csv)' }));
    await waitFor(() => expect(demandes(appels)).toEqual(['GET /api/screens/atelier/banc/export?format=csv&table=par-client']));
  });

  it("écrit le CSV dans le navigateur quand le serveur n'annonce aucun format", async () => {
    const { appels } = dessiner([liste, bouton()]);
    fireEvent.click(screen.getByRole('button', { name: 'Exporter' }));
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalled());
    expect(demandes(appels)).toEqual([]);
    expect(screen.queryByRole('menuitem')).toBeNull();
  });
});

describe("lignes d'une composition", () => {
  const lignes = META.entities['atelier:Commande']!.members.lignes!;
  const dessinerLesLignes = (nombre: number) => dessiner([{ table: { relation: 'lignes', columns: 'Désignation', bind: ['designation'] } }], {
    enregistrement: { ...COMMANDE, lignes: Array.from({ length: nombre }, (_, i) => ({ id: `l${i}` })) },
  });
  afterEach(() => { delete lignes.maxItems; });

  it("n'ajoute plus de ligne au nombre admis, et le dit", () => {
    lignes.maxItems = 2;
    const pleine = dessinerLesLignes(2);
    const bouton = screen.getByRole('button', { name: 'Ajouter une ligne' }) as HTMLButtonElement;
    expect(bouton.disabled).toBe(true);
    expect(document.getElementById(bouton.getAttribute('aria-describedby') ?? '')?.textContent).toBe('2 lignes au plus.');
    pleine.unmount();
    const { container } = dessinerLesLignes(1);
    expect((screen.getByRole('button', { name: 'Ajouter une ligne' }) as HTMLButtonElement).disabled).toBe(false);
    expect(container.textContent).not.toContain('au plus');
  });

  it('sans nombre admis, on ajoute toujours', () => {
    dessinerLesLignes(30);
    expect((screen.getByRole('button', { name: 'Ajouter une ligne' }) as HTMLButtonElement).disabled).toBe(false);
  });
});
