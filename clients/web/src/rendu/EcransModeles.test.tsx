// Calendrier et assistant : défauts relevés par la relecture adverse (décembre 2026).
import { describe, expect, it } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import type { Enregistrement } from '../api/types';
import { dessiner } from '../tests/banc';

const CALENDRIER = [{ calendar: { label: 'Livraisons', from: 'livraison', bind: 'objet', empty: 'Rien sur la période' } }];
const LISTE = { items: [{ id: 'c1', _display: 'Papier', objet: 'Papier', livraison: '2027-01-20' }], page: 1, size: 200, total: 1 };

describe('calendrier', () => {
  it("une date impossible dans l'adresse (31 février, an 0) ne casse pas l'écran : le calendrier s'ouvre sur aujourd'hui", async () => {
    for (const date of ['2027-02-31', '0000-01-01', '2027-02-29', '9999-12-31']) {
      const { container, appels, unmount } = dessiner(CALENDRIER, {
        entite: 'atelier:Commande', template: 'calendar', adresse: `/?vue=semaine&date=${date}`,
        reponses: { 'GET /api/data/atelier/Commande': LISTE },
      });
      await waitFor(() => expect(appels.some((a) => a.startsWith('GET /api/data/atelier/Commande?'))).toBe(true));
      expect(container.querySelector('.df-calendrier')).not.toBeNull();
      // La fenêtre demandée est celle du mois d'aujourd'hui, pas celle de la date illisible.
      const appel = appels.find((a) => a.startsWith('GET /api/data/atelier/Commande?'))!;
      expect(appel).not.toContain(date.slice(0, 7));
      unmount();
    }
  });

  it("une date valide de l'adresse fixe la fenêtre (mois civil)", async () => {
    const { appels } = dessiner(CALENDRIER, {
      entite: 'atelier:Commande', template: 'calendar', adresse: '/?vue=mois&date=2027-01-15',
      reponses: { 'GET /api/data/atelier/Commande': LISTE },
    });
    await waitFor(() => expect(appels.some((a) => a.startsWith('GET /api/data/atelier/Commande?'))).toBe(true));
    const appel = appels.find((a) => a.startsWith('GET /api/data/atelier/Commande?'))!;
    expect(appel).toContain('{"<=":["2027-01-01",{"var":"livraison"},"2027-01-31"]}');
  });
});

const COMMANDE: Enregistrement = {
  id: 'c1', _display: 'Papier', _version: 2, objet: 'Papier', note: null, quantite: 3, total: 229500, urgent: false, priorite: 'BASSE', statut: 'VALIDEE',
  livraison: '2027-01-20', client: { id: 'k1', _display: 'Teranga Conseil', ville: 'Dakar' }, etiquettes: [], lignes: [],
  _allowed: { update: true, delete: false, transitions: [] },
};
const ASSISTANT = [{
  wizard: {
    label: 'Commande',
    content: [
      { step: { label: 'Objet', content: [{ field: { bind: 'objet' } }] } },
      { step: { label: 'Livraison', content: [{ field: { bind: 'livraison' } }] } },
    ],
    slots: { actions: [{ button: { primary: true, content: 'Enregistrer', operation: 'save' } }] },
  },
}];

describe('assistant', () => {
  it("un double clic sur le bouton de fin n'enregistre qu'une fois (pendant la vérification de la dernière étape, il est désactivé)", async () => {
    const { formulaire, appels } = dessiner(ASSISTANT, {
      template: 'wizard', adresse: '/?etape=2', enregistrement: COMMANDE, delai: 30,
      reponses: { 'POST /api/screens/atelier/banc/validate': { errors: [] } },
    });
    const bouton = await screen.findByRole('button', { name: 'Enregistrer' });
    await act(async () => { fireEvent.click(bouton); fireEvent.click(bouton); });
    await waitFor(() => expect(formulaire!.enregistrer).toHaveBeenCalled());
    await new Promise((ok) => setTimeout(ok, 80));
    expect(appels.filter((a) => a.startsWith('POST /api/screens/atelier/banc/validate'))).toHaveLength(1);
    expect(formulaire!.enregistrer).toHaveBeenCalledTimes(1);
  });
});
