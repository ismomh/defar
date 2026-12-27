import { describe, expect, it } from 'vitest';
import { dessinDesObjets, type Dossier } from '../metier/dossier';

/** Une chaîne d'objets : chacun cite le suivant, sur autant de colonnes. */
const chaine = (n: number, voisins = 0): Dossier['modules'][number] => {
  const noeuds = Array.from({ length: n + voisins }, (_, i) => ({ id: `m:O${i}`, label: `Objet ${i}`, ...(i >= n ? { voisin: 'Autre module' } : {}), champs: Array.from({ length: 8 }, (_x, k) => ({ label: `Champ ${k}`, type: 'texte' })) }));
  return { module: 'm', label: 'Module', objets: [], noeuds, liens: noeuds.slice(1).map((x, i) => ({ id: `l${i}`, source: noeuds[i].id, cible: x.id, label: 'Suite' })) };
};
const lire = (d: ReturnType<typeof dessinDesObjets>) => decodeURIComponent(d!.image);

describe('schéma du dossier', () => {
  it('montre les premiers champs et compte les autres', () => {
    const svg = lire(dessinDesObjets(chaine(2)));
    expect(svg).toContain('Champ 4, texte');
    expect(svg).toContain('et 3 autres');
    expect(svg).not.toContain('Champ 5');
  });
  it('laisse d\'abord partir les objets voisins, puis resserre les blocs', () => {
    expect(lire(dessinDesObjets(chaine(2, 1)))).toContain('Autre module');
    const sans = lire(dessinDesObjets(chaine(2, 4)));
    expect(sans).not.toContain('Autre module');
    expect(sans).toContain('Champ 0, texte');
    expect(lire(dessinDesObjets(chaine(4)))).not.toContain(', texte');
  });
  it('se tait plutôt que d\'imprimer un schéma illisible, ou sans lien', () => {
    expect(dessinDesObjets(chaine(9))).toBeNull();
    expect(dessinDesObjets(chaine(1))).toBeNull();
  });
});
