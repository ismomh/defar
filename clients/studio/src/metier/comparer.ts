// Le même écran vu par deux personnes : ce qui diffère entre les deux rendus, lu à leurs repères (`data-noeud`).

/** `seul` : montré à une seule des deux ; `lecture` : saisi par l'une, lu par l'autre ; `contenu` : pas les mêmes valeurs. */
export interface Ecart { pointeur: string; sorte: 'seul' | 'lecture' | 'contenu'; /** Qui le voit (`seul`) ou le saisit (`lecture`). */ chez: 0 | 1 | null }

const lire = (html: string) => {
  const d = new DOMParser().parseFromString(html, 'text/html');
  return new Map([...d.querySelectorAll('[data-noeud]')].map((x) => [x.getAttribute('data-noeud')!, x]));
};
const texte = (x: Element) => (x.textContent ?? '').replace(/\s+/g, '');
const enLecture = (x: Element) => { const c = x.querySelector('.w-controle, .w-interrupteur, .w-case'); return c ? c.classList.contains('est-lecture') : null; };

export function comparer(gauche: string, droite: string): Ecart[] {
  const [a, b] = [lire(gauche), lire(droite)];
  const ecarts: Ecart[] = [];
  const seuls = (de: Map<string, Element>, autre: Map<string, Element>, chez: 0 | 1) => {
    for (const [pointeur, x] of de) {
      if (autre.has(pointeur)) continue;
      // Un bloc absent dit tout ce qu'il contient : on ne nomme que lui.
      // Un composant sous condition porte deux fois son repère : le sien ne compte pas comme un bloc au-dessus.
      let p = x.parentElement?.closest('[data-noeud]');
      while (p?.getAttribute('data-noeud') === pointeur) p = p.parentElement?.closest('[data-noeud]');
      const dessus = p?.getAttribute('data-noeud');
      if (dessus && !autre.has(dessus)) continue;
      ecarts.push({ pointeur, sorte: 'seul', chez });
    }
  };
  seuls(a, b, 0);
  seuls(b, a, 1);
  for (const [pointeur, x] of a) {
    const y = b.get(pointeur);
    if (!y || x.querySelector('[data-noeud]') || y.querySelector('[data-noeud]')) continue;
    const [lx, ly] = [enLecture(x), enLecture(y)];
    if (lx !== null && ly !== null && lx !== ly) ecarts.push({ pointeur, sorte: 'lecture', chez: lx ? 1 : 0 });
    else if (texte(x) !== texte(y)) ecarts.push({ pointeur, sorte: 'contenu', chez: null });
  }
  return ecarts;
}

/** Dossiers que les deux personnes peuvent ouvrir. */
export const dossiersCommuns = (a: { page: string; label: string }[] = [], b: { page: string }[] = []) => a.filter((x) => b.some((y) => y.page === x.page));
