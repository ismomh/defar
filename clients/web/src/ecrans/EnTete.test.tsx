import { describe, expect, it } from 'vitest';
import type { EnTeteDEcran, Enregistrement } from '../api/types';
import { normaliserContenu, type Noeud } from '../rendu/noeuds';
import { dessiner } from '../tests/banc';
import { META, espaces } from '../tests/modele';
import { sansRepetition } from './EnTete';

const COMMANDE: Enregistrement = {
  id: 'c1', _display: 'Papier', _version: 2, objet: 'Papier', note: null, quantite: 3, total: 229500, urgent: true, priorite: 'BASSE', statut: 'VALIDEE', livraison: null, depot: null,
  client: { id: 'k1', _display: 'Teranga Conseil', ville: 'Dakar' }, etiquettes: [], lignes: [], _allowed: { update: true, delete: false, transitions: [] },
};
const HEADER: EnTeteDEcran = { reference: 'objet', subtitle: ['client', 'priorite'], values: ['total', 'livraison', 'quantite'], marks: ['urgent'] };
const TITRE = { heading: { title: 'Commande', content: [{ field: { bind: 'statut' } }] } };
const lire = (n: Element | null) => espaces(n?.textContent ?? '');

describe("en-tête d'une fiche", () => {
  it('montre référence, marques, sous-titre et valeurs, sans les valeurs vides', () => {
    const { container } = dessiner([TITRE], { enregistrement: COMMANDE, header: HEADER });
    expect(lire(container.querySelector('.df-surtitre'))).toMatch(/^Objet : Papier.*Commande.*Validée.*Urgent$/);
    expect([...container.querySelectorAll('.df-suite > span')].map(lire)).toEqual(['Client : Teranga Conseil', 'Priorité : Basse']);
    expect([...container.querySelectorAll('.df-valeurs-en-avant dt')].map(lire)).toEqual(['Total', 'Quantité']);
    expect(lire(container.querySelector('[data-en-tete="total"] dd'))).toContain('229 500');
  });

  it("n'affiche ni marque fausse, ni en-tête à la création", () => {
    const sansUrgence = dessiner([TITRE], { enregistrement: { ...COMMANDE, urgent: false }, header: HEADER });
    expect(sansUrgence.container.querySelector('.df-marque-de-fiche')).toBeNull();
    sansUrgence.unmount();
    expect(dessiner([TITRE], { enregistrement: null, header: HEADER }).container.querySelector('[data-en-tete]')).toBeNull();
  });
});

describe('contenu allégé de ce que montre l\'en-tête', () => {
  const contenu = normaliserContenu([
    TITRE,
    { card: { content: [{ row: { content: [{ field: { bind: 'total' } }] } }] } },
    { row: { content: [{ field: { bind: 'total' } }, { field: { bind: 'quantite' } }] } },
    { field: { bind: 'livraison' } },
    { modal: { closed: true, content: [{ field: { bind: 'total' } }] } },
  ]);
  const alleger = (noeuds: Noeud[], header: EnTeteDEcran | undefined = HEADER, enregistrement: Enregistrement | null = COMMANDE) => sansRepetition(noeuds, META, 'atelier:Commande', header, enregistrement);

  it('retire la valeur en lecture seule et le bloc devenu vide, garde le modifiable, le vide et les fenêtres', () => {
    const reste = alleger(contenu);
    expect(reste.map((n) => (n.type === 'composant' ? n.nom : n.type))).toEqual(['heading', 'row', 'field', 'modal']);
    expect(reste[1]).toMatchObject({ contenu: [{ attributs: { bind: 'quantite' } }] });
    expect(reste[3]).toBe(contenu[4]);
  });

  it("rend le même contenu sans en-tête, à la création, ou quand l'écran n'a pas de titre", () => {
    expect(sansRepetition(contenu, META, 'atelier:Commande', undefined, COMMANDE)).toBe(contenu);
    expect(alleger(contenu, HEADER, null)).toBe(contenu);
    const sansTitre = contenu.slice(1);
    expect(alleger(sansTitre)).toBe(sansTitre);
  });
});
