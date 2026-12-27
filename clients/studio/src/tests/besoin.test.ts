import { describe, expect, it } from 'vitest';
import type { Exigence, ScenarioCite } from '../metier/besoin';
import { dessinDuBesoin, exigenceDe, lienTire, MAX_BLOCS } from '../vues/besoin/dessin';

const scenario = (id: string, ok: boolean | null = true): ScenarioCite => ({ id: `m:${id}`, label: id, fonctionnalite: 'f', holdout: false, existe: true, ok });
const element = (nom: string) => ({ reference: `m:entities.${nom}`, libelle: `Entité « ${nom} »`, element: { sorte: 'entite', module: 'm', nom } });
const exigence = (id: string, x: Partial<Exigence> = {}): Exigence => ({ id, texte: `Texte ${id}`, note: null, elements: [], scenarios: [], verdict: 'couverte', ...x });

describe('le schéma du besoin', () => {
  const petit = [exigence('E1', { elements: [element('Demande'), element('Ligne')], scenarios: [scenario('a')] }), exigence('E2', { elements: [element('Demande')], scenarios: [scenario('a'), scenario('b', false)], verdict: 'en échec' }), exigence('E3', { verdict: 'non couverte' })];

  it('dessine tout quand cela se lit, chaque élément une seule fois', () => {
    const d = dessinDuBesoin(petit, null);
    expect(d.entier).toBe(true);
    expect(d.noeuds).toHaveLength(3 + 2 + 2);
    expect(d.liens.map((l) => l.phrase)).toEqual(['Objet « Demande » réalise E1', 'Objet « Ligne » réalise E1', 'E1 est vérifiée par « a »', 'Objet « Demande » réalise E2', 'E2 est vérifiée par « a »', 'E2 est vérifiée par « b »']);
    expect(d.liens.at(-1)!.alerte).toBe(true);
    expect(d.noeuds.find((n) => n.id === 'exigence:E3')!.detail).toBe('Non couverte, rien ne la réalise, aucun scénario');
  });
  it('range chaque colonne sans chevauchement', () => {
    const d = dessinDuBesoin(petit, null);
    for (const debut of ['element:', 'exigence:', 'scenario:']) {
      const y = d.noeuds.filter((n) => n.id.startsWith(debut)).map((n) => n.place!.y).sort((a, b) => a - b);
      y.slice(1).forEach((v, i) => expect(v - y[i]!).toBeGreaterThanOrEqual(60));
    }
  });
  it('au-delà de la limite, ne dessine que le voisinage de l\'exigence choisie, et dit à quoi il sert d\'autre', () => {
    const grand = Array.from({ length: 20 }, (_, i) => exigence(`E${i}`, { elements: [element(`O${i}`), element('Commun')], scenarios: [scenario(`s${i}`), scenario(`t${i}`)] }));
    const d = dessinDuBesoin(grand, 'E7');
    expect(d.entier).toBe(false);
    expect(d.noeuds).toHaveLength(20 + 2 + 2);
    expect(d.noeuds.length).toBeLessThanOrEqual(MAX_BLOCS);
    expect(d.liens.filter((l) => l.source === 'element:m:entities.Commun')).toHaveLength(20);
    expect(d.liens.filter((l) => l.source === 'element:m:entities.O7')).toHaveLength(1);
  });
  it('un trait relie seulement ce qui va ensemble et ne l\'est pas déjà', () => {
    const d = dessinDuBesoin(petit, null);
    expect(lienTire(d, 'element:m:entities.Ligne', 'exigence:E3')).toEqual({ exigence: 'E3', quoi: { element: 'm:entities.Ligne' } });
    expect(lienTire(d, 'exigence:E3', 'scenario:m:a')).toEqual({ exigence: 'E3', quoi: { scenario: 'm:a' } });
    expect(lienTire(d, 'element:m:entities.Ligne', 'exigence:E1')).toBeNull();
    expect(lienTire(d, 'element:m:entities.Ligne', 'scenario:m:a')).toBeNull();
    expect(lienTire(d, 'exigence:E1', 'exigence:E2')).toBeNull();
  });
  it('un lien mène à son exigence', () => {
    const d = dessinDuBesoin(petit, null);
    expect(exigenceDe(d, d.liens[0]!.id)).toBe('E1');
    expect(exigenceDe(d, 'exigence:E2')).toBe('E2');
    expect(exigenceDe(d, 'scenario:m:a')).toBeNull();
  });
});
