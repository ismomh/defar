// Repères des composants d'un écran rendu (docs/conception-ecrans-scenarios.md, section 5) : chaque composant du modèle
// reçoit, avant le rendu, l'attribut `data-noeud`, qui dit son pointeur dans le document de l'écran (« /content/1 »).
// Il est posé avant que les composants réservés à d'autres rôles soient retirés, si bien que le pointeur reste celui du
// document. Le rendu le garde sur le composant wf produit : le studio sait alors quel bloc est sous la souris, et
// lesquels ne sont pas montrés à la personne choisie. Rien de cela n'est écrit dans le modèle.

export const REPERE = 'data-noeud';

/** Copie d'un contenu d'écran, chaque composant à propriétés portant son pointeur. */
export function avecReperes(contenu, base = '/content') {
  if (!Array.isArray(contenu)) return contenu;
  return contenu.map((n, index) => {
    if (!n || typeof n !== 'object' || Array.isArray(n) || Object.keys(n).length !== 1) return n;
    const [cle] = Object.keys(n);
    const type = cle.replace(/^wf-/, '');
    const corps = n[cle];
    if (!corps || typeof corps !== 'object' || Array.isArray(corps)) return n;
    const pointeur = `${base}/${index}`;
    return { [cle]: {
      ...corps, [REPERE]: pointeur,
      ...(Array.isArray(corps.content) ? { content: avecReperes(corps.content, `${pointeur}/${type}/content`) } : {}),
      ...(corps.slots && typeof corps.slots === 'object' ? { slots: Object.fromEntries(Object.entries(corps.slots).map(([s, v]) => [s, avecReperes(v, `${pointeur}/${type}/slots/${s}`)])) } : {}),
    } };
  });
}

/** Pose sur le rendu d'un composant le repère de son nœud. */
export function reperer(corps, rendu) {
  const repere = corps?.[REPERE];
  if (!repere || !rendu || typeof rendu !== 'object' || Array.isArray(rendu)) return rendu;
  const [cle] = Object.keys(rendu);
  const brut = rendu[cle];
  const r = brut && typeof brut === 'object' && !Array.isArray(brut) ? brut : { content: brut };
  return { [cle]: { ...r, [REPERE]: r[REPERE] ?? repere } };
}

/** HTML d'un rendu sans ses repères (revues, pages exportées). */
export const sansReperes = (html) => html.replace(/ data-noeud="[^"]*"/g, '');
