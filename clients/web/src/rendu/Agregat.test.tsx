import { describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import type { Agregat } from '../api/types';
import { dessiner } from '../tests/banc';
import { espaces } from '../tests/modele';

const texteDe = (element: Element | null) => espaces(element?.textContent ?? '');
const PAR_STATUT: Agregat = {
  entity: 'atelier:Commande',
  columns: [
    { key: 'client', kind: 'group', path: 'client', label: 'Client', type: 'relation', target: 'atelier:Client' },
    { key: 'statut', kind: 'group', path: 'statut', label: 'Statut', type: 'enum', enum: 'atelier:Statut' },
    { key: 'count', kind: 'measure', function: 'count', label: 'Nombre', type: 'integer' },
    { key: 'sum:total', kind: 'measure', function: 'sum', path: 'total', label: 'Total (total)', type: 'amount', currency: 'XOF', scale: 0 },
  ],
  rows: [
    { client: { id: 'k1', _display: 'Teranga Conseil' }, statut: 'BROUILLON', count: 1, 'sum:total': 1000 },
    { client: { id: 'k1', _display: 'Teranga Conseil' }, statut: 'VALIDEE', count: 2, 'sum:total': 229500 },
    { client: null, statut: 'CLOSE', count: 1, 'sum:total': 0 },
  ],
  total: 5,
  truncated: true,
};

describe('composants agrégés', () => {
  it('tableau agrégé : en-têtes de columns, cellules mises en forme, première colonne fusionnée, troncature dite', async () => {
    const { container, appels } = dessiner([{
      table: { entity: 'atelier:Commande', filter: 'atelier:enCours', group: ['client', 'statut'], measure: ['count', 'sum:total'], sort: ['-count'], limit: 3, columns: ['Client', 'État', 'Commandes', 'Montant'] },
    }], { entite: null, reponses: { 'GET /api/data/atelier/Commande/aggregate': PAR_STATUT } });
    await waitFor(() => expect(container.querySelectorAll('tbody tr.ant-table-row')).toHaveLength(3));
    expect([...container.querySelectorAll('th')].map((e) => e.textContent)).toEqual(['Client', 'État', 'Commandes', 'Montant']);
    const lignes = [...container.querySelectorAll('tbody tr.ant-table-row')].map((tr) => [...tr.querySelectorAll('td')].map((td) => texteDe(td)));
    expect(lignes).toEqual([
      ['Teranga Conseil', 'Brouillon', '1', '1 000 F CFA'],
      ['Validée', '2', '229 500 F CFA'],
      ['Non renseigné', 'Close', '1', '0 F CFA'],
    ]);
    expect(container.querySelector('tbody td[rowspan="2"]')?.textContent).toBe('Teranga Conseil');
    expect(container.textContent).toContain('3 premiers groupes sur 5');
    const appel = decodeURIComponent(appels.find((a) => a.includes('/aggregate'))!);
    expect(appel).toContain('group=client,statut');
    expect(appel).toContain('measure=count,sum:total');
    expect(appel).toContain('sort=-count');
    expect(appel).toContain('limit=3');
    expect(appel).toContain('filter={"rule":"atelier:enCours"}');
  });

  it("tableau agrégé sans groupe : message d'état vide", async () => {
    dessiner([{ table: { entity: 'atelier:Commande', group: 'statut', measure: 'count', empty: 'Rien ce mois-ci' } }], {
      entite: null, reponses: { 'GET /api/data/atelier/Commande/aggregate': { ...PAR_STATUT, columns: PAR_STATUT.columns.slice(1, 3), rows: [], total: 0, truncated: false } },
    });
    await waitFor(() => expect(screen.getByText('Rien ce mois-ci')).toBeTruthy());
  });

  it("indicateur agrégé : la valeur de l'unique rangée, mise en forme ; vide → —", async () => {
    const { container } = dessiner([{ kpi: { label: 'Montant', entity: 'atelier:Commande', measure: 'sum:total' } }], {
      entite: null,
      reponses: { 'GET /api/data/atelier/Commande/aggregate': { entity: 'atelier:Commande', columns: [PAR_STATUT.columns[3]], rows: [{ 'sum:total': 230500 }], total: 1, truncated: false } },
    });
    await waitFor(() => expect(texteDe(container.querySelector('.df-indicateur'))).toContain('230 500 F CFA'));
    const vide = dessiner([{ kpi: { label: 'Moyenne', entity: 'atelier:Commande', measure: 'avg:total' } }], {
      entite: null,
      reponses: { 'GET /api/data/atelier/Commande/aggregate': { entity: 'atelier:Commande', columns: [{ key: 'avg:total', kind: 'measure', function: 'avg', label: 'T', type: 'amount', scale: 2 }], rows: [{ 'avg:total': null }], total: 1, truncated: false } },
    });
    await waitFor(() => expect(texteDe(vide.container.querySelectorAll('.df-indicateur')[0]!)).toContain('—'));
  });

  it('graphique agrégé : une barre par groupe, infobulles, légende dès deux séries, nom accessible', async () => {
    const { container } = dessiner([{ chart: { label: 'Commandes par client', entity: 'atelier:Commande', group: ['client', 'statut'], measure: 'count', stacked: true } }], {
      entite: null,
      reponses: { 'GET /api/data/atelier/Commande/aggregate': { ...PAR_STATUT, columns: PAR_STATUT.columns.slice(0, 3), truncated: false, total: 3 } },
    });
    await waitFor(() => expect(container.querySelectorAll('.df-graphique-marque')).toHaveLength(3));
    expect([...container.querySelectorAll('.df-graphique-marque title')].map((t) => t.textContent)).toEqual([
      'Teranga Conseil · Brouillon : 1', 'Teranga Conseil · Validée : 2', 'Non renseigné · Close : 1',
    ]);
    // Séries dans l'ordre de l'énumération, couleurs dans l'ordre des séries.
    expect([...container.querySelectorAll('.df-graphique-cle')].map((e) => e.textContent)).toEqual(['Brouillon', 'Validée', 'Close']);
    expect(container.querySelector('.df-graphique-marque')?.getAttribute('class')).toContain('df-graphique-c1');
    expect(screen.getByRole('img', { name: /Commandes par client — Teranga Conseil : 1, 2, 0/ })).toBeTruthy();
  });

  it('graphique écrit dans l’écran (sans measure) : contenu « Libellé | valeur »', async () => {
    const { container } = dessiner([{ chart: { kind: 'bar', horizontal: true, values: true, label: 'Demandes', content: ['Brouillon | 1', 'Validée | 4'] } }]);
    // Le dessin des graphiques est chargé à la demande (rendu/index.ts).
    await waitFor(() => expect(container.querySelectorAll('.df-graphique-marque')).toHaveLength(2));
    expect([...container.querySelectorAll('.df-graphique-valeur')].map((e) => e.textContent)).toEqual(['1', '4']);
    expect(container.querySelector('.df-graphique-legende')).toBeNull();
  });

  it("refus du serveur : l'agrégat le dit, sans casser l'écran", async () => {
    dessiner([{ chart: { label: 'X', entity: 'atelier:Inconnue', group: 'statut', measure: 'count' } }, { alert: { title: 'Toujours là' } }], { entite: null });
    expect(screen.getByText('Toujours là')).toBeTruthy();
  });
});
