// Points à corriger, en tête d'une fiche : un lien par champ, qui ouvre l'onglet fermé et y pose le curseur.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Entite } from '../api/types';
import { ContexteApplication } from '../contexte';
import { META } from '../tests/modele';
import type { Formulaire } from './formulaire';
import { libelleDuChemin, ResumeDesErreurs } from './ResumeDesErreurs';

const DEFINITION = { members: { motif: { name: 'motif', label: 'Motif' }, lignes: { name: 'lignes', label: 'Lignes', target: 'x:Ligne' } } } as unknown as Entite;
const meta = { ...META, entities: { ...META.entities, 'x:Ligne': { members: { quantite: { name: 'quantite', label: 'Quantité' } } } as unknown as Entite } };

const dessiner = (f: Partial<Formulaire>, avecLesChamps = true) => render(
  <ContexteApplication.Provider value={{ cle: 'essai', meta } as never}>
    <div className="df-ecran">
      <ResumeDesErreurs formulaire={{ alertes: [], erreurs: {}, definition: DEFINITION, ...f } as Formulaire} avecLesChamps={avecLesChamps} />
      <div role="tab" aria-controls="volet" aria-selected="false" onClick={(e) => e.currentTarget.setAttribute('aria-selected', 'true')}>Suivi</div>
      <div role="tabpanel" id="volet"><div data-champ="motif"><input aria-label="Motif" /></div></div>
    </div>
  </ContexteApplication.Provider>,
);

afterEach(cleanup);

describe('points à corriger', () => {
  it('nomme un champ, et la ligne d\'une composition', () => {
    expect(libelleDuChemin(meta, DEFINITION, 'motif')).toBe('Motif');
    expect(libelleDuChemin(meta, DEFINITION, 'lignes.2.quantite')).toBe('Lignes, ligne 3, Quantité');
  });

  it('mène au champ, onglet fermé compris', async () => {
    Element.prototype.scrollIntoView = () => {};
    dessiner({ erreurs: { motif: ['Le motif est obligatoire'] } });
    expect(screen.getByRole('alert').textContent).toContain('1 point à corriger');
    fireEvent.click(screen.getByRole('button', { name: 'Motif' }));
    expect(screen.getByRole('tab').getAttribute('aria-selected')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Motif' })));
  });

  it('garde seul le refus général d\'un assistant, et rien sans erreur', () => {
    dessiner({ alertes: ['Créneau pris'], erreurs: { motif: ['Obligatoire'] } }, false);
    expect(screen.getByRole('alert').textContent).toBe('Créneau pris');
    cleanup();
    dessiner({});
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
