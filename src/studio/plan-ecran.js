// Studio, client : le plan d'un écran par blocs (docs/conception-ecrans-scenarios.md, section 5). Fonctions pures, sans
// page ni réseau : elles lisent la liste des composants d'une fiche (pointeur, composant attendu, conteneur) et rendent
// les lignes du plan, la place d'un composant déplacé et le pointeur qu'il aura ensuite. Le plan montre les blocs de
// l'analyste (section, onglet, étape, tableau, boutons, champ) ; les rangées, les colonnes et les groupes d'onglets,
// qui ne sont que de la mise en page, n'y sont pas : leur contenu se lit au niveau du bloc qui les porte.

/** Composants de mise en page, sans ligne à eux. */
const CACHES = new Set(['row', 'col', 'columns', 'stack', 'tabs', 'wizard', 'form']);
const NATURES = { card: 'section', section: 'section', accordion: 'section', tab: 'onglet', step: 'etape', table: 'tableau', list: 'tableau', button: 'bouton', field: 'champ' };
/** Conteneurs que l'analyste voit : un champ s'y range. */
const RECOIVENT = new Set(['section', 'onglet', 'etape']);

export const typeDe = (c) => (c?.attendu && typeof c.attendu === 'object' ? Object.keys(c.attendu)[0] : null);
/** Un champ lié montré autrement (choix en boutons, case à cocher, interrupteur…) reste un champ pour l'analyste. */
const PRESENTATIONS = new Set(['input', 'select', 'radio', 'segmented', 'checkbox', 'switch']);
export const natureDe = (c) => {
  const type = typeDe(c);
  return NATURES[type] ?? (PRESENTATIONS.has(type) && typeof c.attendu[type]?.bind === 'string' ? 'champ' : 'autre');
};
export const recoit = (c) => RECOIVENT.has(natureDe(c));

/** Conteneur, emplacement et rang d'un composant, tirés de son pointeur (« /content/1/card/slots/footer/0 »). */
export function placeDe(pointeur) {
  const s = pointeur.split('/').slice(1);
  const index = Number(s.at(-1));
  if (s.length === 2) return { parent: '', index };
  if (s.at(-3) === 'slots') return { parent: `/${s.slice(0, -4).join('/')}`, slot: s.at(-2), index };
  return { parent: `/${s.slice(0, -3).join('/')}`, index };
}
/** Liste qui porte un composant : son pointeur sans son rang. */
const listeDe = (pointeur) => pointeur.slice(0, pointeur.lastIndexOf('/'));
const dans = (pointeur, ancetre) => pointeur.startsWith(`${ancetre}/`);

/**
 * Lignes du plan : [{ c, pointeur, nature, niveau, parent }] ; `parent` est le pointeur du bloc visible qui la porte
 * (« » : l'écran). Une suite de boutons est précédée d'une ligne { groupe: 'Boutons', niveau }.
 */
export function planDeLEcran(composants) {
  const lignes = [];
  const visibles = [];
  let precedent = null;
  for (const c of composants) {
    while (visibles.length && !dans(c.pointeur, visibles.at(-1))) visibles.pop();
    if (CACHES.has(typeDe(c))) continue;
    const nature = natureDe(c);
    const parent = visibles.at(-1) ?? '';
    const niveau = visibles.length + (nature === 'bouton' ? 1 : 0);
    if (nature === 'bouton' && !(precedent?.nature === 'bouton' && precedent.parent === parent)) lignes.push({ groupe: 'Boutons', niveau: visibles.length, parent });
    precedent = { c, pointeur: c.pointeur, nature, niveau, parent };
    lignes.push(precedent);
    visibles.push(c.pointeur);
  }
  return lignes;
}

const estFeuille = (n) => n === 'champ' || n === 'bouton' || n === 'tableau';

/** Plus proche composant de ce type au-dessus d'un pointeur, lui compris. */
function ancetreDeType(composants, pointeur, type) {
  return composants.filter((c) => typeDe(c) === type && (c.pointeur === pointeur || dans(pointeur, c.pointeur))).at(-1) ?? null;
}

/**
 * Place d'un composant (`source`) par rapport à un autre (`cible`) : `ou` vaut « avant », « apres », « debut » ou « fin »
 * (dans un bloc qui reçoit ; `cible` vide : l'écran). Le composant prend la place de son nouveau voisin, dans le même
 * conteneur que lui. Rend { parent, slot?, position } au sens de deplacerComposant (rang une fois la source retirée)
 * avec `pointeur`, celui qu'elle aura ; ou { refus } ; ou { surPlace: true }.
 */
export function placer(composants, source, cible, ou) {
  const trouver = (p) => composants.find((c) => c.pointeur === p) ?? null;
  const src = trouver(source);
  if (!src) return { refus: 'ce composant a changé de place : relisez l\'écran' };
  if (cible === source || (cible && dans(cible, source))) return { surPlace: true };
  const nature = natureDe(src);
  const enfants = (liste) => composants.filter((c) => listeDe(c.pointeur) === liste).length;
  const dansListe = (liste, rang) => {
    const depuis = placeDe(source);
    const memeListe = listeDe(source) === liste;
    const position = memeListe && depuis.index < rang ? rang - 1 : rang;
    if (memeListe && position === depuis.index) return { surPlace: true };
    const { parent, slot } = placeDe(`${liste}/0`);
    // Le composant quitte sa liste : les rangs qui le suivent reculent d'un, dans le chemin de sa destination aussi.
    const depart = `${listeDe(source)}/`;
    let arrivee = liste;
    if (!memeListe && liste.startsWith(depart)) {
      const [rangAncetre, ...reste] = liste.slice(depart.length).split('/');
      if (Number(rangAncetre) > depuis.index) arrivee = `${depart}${[Number(rangAncetre) - 1, ...reste].join('/')}`;
    }
    return { parent, ...(slot ? { slot } : {}), position, pointeur: `${arrivee}/${position}` };
  };
  const voisin = (c, cote) => {
    const { parent, slot, index } = placeDe(c.pointeur);
    if ((slot || typeDe(trouver(parent)) === 'heading') && nature !== 'bouton') return { refus: 'seuls des boutons se rangent à cet endroit' };
    return dansListe(listeDe(c.pointeur), index + (cote === 'apres' ? 1 : 0));
  };

  // Un onglet se place parmi les onglets, une étape parmi les étapes.
  if (nature === 'onglet' || nature === 'etape') {
    const c = cible ? ancetreDeType(composants, cible, typeDe(src)) : null;
    if (!c) return { refus: nature === 'onglet' ? 'un onglet se place parmi les onglets' : 'une étape se place parmi les étapes' };
    if (c.pointeur === source) return { surPlace: true };
    return voisin(c, c.pointeur === cible && ou === 'avant' ? 'avant' : 'apres');
  }
  if (!cible) return dansListe('/content', ou === 'debut' ? 0 : enfants('/content'));
  const c = trouver(cible);
  if (!c) return { refus: 'l\'endroit visé a changé : relisez l\'écran' };
  if (recoit(c) && (ou === 'debut' || ou === 'fin' || natureDe(c) !== 'section' || estFeuille(nature))) {
    // Dans un bloc : à côté de ses champs s'il en a (la même colonne), sinon dans sa première colonne, sinon chez lui.
    const freres = planDeLEcran(composants).filter((l) => l.parent === cible && l.nature === nature && l.pointeur !== source);
    const bord = ou === 'fin' ? freres.at(-1) : freres[0];
    if (bord && estFeuille(nature)) return voisin(bord.c, ou === 'fin' ? 'apres' : 'avant');
    const dedans = nature === 'champ' ? composants.filter((x) => dans(x.pointeur, cible)) : [];
    const colonne = dedans.find((x) => typeDe(x) === 'col') ?? dedans.find((x) => typeDe(x) === 'columns') ?? null;
    const liste = `${(colonne ?? c).pointeur}/${typeDe(colonne ?? c)}/content`;
    return dansListe(liste, ou === 'fin' ? enfants(liste) : 0);
  }
  // Une section (ou un bloc que le plan ne détaille pas) posée sur un champ : à côté de la section de ce champ.
  if (!estFeuille(nature) && estFeuille(natureDe(c))) {
    const section = composants.filter((x) => natureDe(x) === 'section' && dans(cible, x.pointeur)).at(-1);
    if (section?.pointeur === source) return { surPlace: true };
    if (section) return voisin(section, 'apres');
  }
  return voisin(c, ou === 'avant' ? 'avant' : 'apres');
}

/** Place un cran plus haut ou plus bas dans le plan (Alt + flèches), ou null à l'extrémité. */
export function deplacerDUnCran(composants, source, sens) {
  const lignes = planDeLEcran(composants).filter((l) => l.c);
  const i = lignes.findIndex((l) => l.pointeur === source);
  if (i < 0) return null;
  const moi = lignes[i];
  const haut = sens === 'monter';
  const valable = (p) => (p && !p.refus && !p.surPlace ? p : null);
  if (!estFeuille(moi.nature)) {
    // Un bloc change de rang parmi les blocs de son niveau.
    const freres = lignes.filter((l) => l.parent === moi.parent && l.nature !== 'bouton');
    const k = freres.indexOf(moi);
    for (let n = k + (haut ? -1 : 1); n >= 0 && n < freres.length; n += haut ? -1 : 1) {
      // Un bloc passe par-dessus le groupe d'onglets ou d'étapes entier ; « Rangé dans » le met dans l'un d'eux.
      const groupe = ['onglet', 'etape'].includes(freres[n].nature) && !['onglet', 'etape'].includes(moi.nature);
      const p = valable(placer(composants, source, groupe ? placeDe(freres[n].pointeur).parent : freres[n].pointeur, haut ? 'avant' : 'apres'));
      if (p) return p;
    }
    return null;
  }
  const suite = haut ? lignes.slice(0, i).reverse() : lignes.slice(i + 1).filter((l) => !dans(l.pointeur, source));
  for (const l of suite) {
    if (haut && dans(source, l.pointeur)) continue; // l'en-tête de son propre bloc : on en sort, vers ce qui est au-dessus
    let p;
    if (recoit(l.c)) p = placer(composants, source, l.pointeur, haut ? 'fin' : 'debut');
    else p = placer(composants, source, l.pointeur, (l.parent === moi.parent) === haut ? 'avant' : 'apres');
    if (valable(p)) return p;
  }
  return null;
}

/** Bloc où un composant est rangé (section, onglet ou étape), ou « » : l'écran lui-même. */
export const blocDe = (composants, pointeur) => composants.filter((c) => recoit(c) && dans(pointeur, c.pointeur)).at(-1)?.pointeur ?? '';

const NOUVEAU = '/nouveau/0';
/**
 * Place d'un composant à ajouter (`composant` : le nœud), d'après la ligne choisie dans le plan : un champ ou un tableau
 * dans le bloc choisi (sinon le dernier), une section après celle qu'on a choisie, un onglet parmi les onglets, une
 * étape parmi les étapes, un bouton avec les autres boutons. Même forme que `placer`.
 */
export function placerNouveau(composants, composant, choisi) {
  const type = Object.keys(composant)[0];
  const tous = [...composants, { pointeur: NOUVEAU, attendu: { [type]: { bind: composant[type]?.bind } } }];
  const nature = natureDe(tous.at(-1));
  const poser = (cible, ou) => placer(tous, NOUVEAU, cible, ou);
  const lignes = planDeLEcran(composants).filter((l) => l.c);
  const ici = lignes.find((l) => l.pointeur === choisi) ?? null;
  const dernier = (n) => lignes.filter((l) => n.includes(l.nature)).at(-1)?.pointeur;
  if (nature === 'onglet' || nature === 'etape') {
    const voisin = ici && ancetreDeType(composants, ici.pointeur, type);
    const p = voisin?.pointeur ?? dernier([nature]);
    return p ? poser(p, 'apres') : { refus: 'cet écran n\'a pas d\'étapes' };
  }
  if (nature === 'bouton') {
    const p = ici?.nature === 'bouton' ? ici.pointeur : dernier(['bouton']);
    if (p) return poser(p, 'apres');
    const titre = composants.find((c) => typeDe(c) === 'heading');
    return titre ? { parent: titre.pointeur, position: 0, pointeur: `${titre.pointeur}/heading/content/0` } : poser('', 'fin');
  }
  if (nature === 'section') {
    const bloc = ici && (recoit(ici.c) ? ici.pointeur : blocDe(composants, ici.pointeur));
    const p = bloc || dernier(['section']) || dernier(['onglet', 'etape']) || '';
    return poser(p, p && natureDe(composants.find((c) => c.pointeur === p)) === 'section' ? 'apres' : 'fin');
  }
  // Un indicateur rejoint les autres, dans leur rangée ; un graphique suit la ligne choisie, sinon il va à la fin.
  if (type === 'kpi') {
    const p = (typeDe(ici?.c) === 'kpi' ? ici : lignes.filter((l) => typeDe(l.c) === 'kpi').at(-1))?.pointeur;
    if (p) return poser(p, 'apres');
  }
  if (nature === 'autre') return ici && !recoit(ici.c) && !['bouton', 'champ'].includes(ici.nature) ? poser(ici.pointeur, 'apres') : poser(ici && recoit(ici.c) ? ici.pointeur : '', 'fin');
  if (ici && ici.nature === nature) return poser(ici.pointeur, 'apres');
  return poser((ici && (recoit(ici.c) ? ici.pointeur : blocDe(composants, ici.pointeur))) || dernier(['section', 'onglet', 'etape']) || '', 'fin');
}
