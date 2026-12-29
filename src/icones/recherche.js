// Trouver une icône avec les mots de tous les jours (docs/icones.md, « Chercher »). Module pur : la page du studio s'en
// sert, les essais aussi. Un mot français donne d'abord les icônes choisies pour lui dans le dictionnaire (mots.txt),
// puis leurs voisines (truck-delivery, truck-return…) ; un mot anglais ou un nom Tabler marche également.
import { dansLaBibliotheque } from './dessin.js';

/** Catégories, dans l'ordre où elles servent à une application de gestion. */
export const CATEGORIES = {
  Document: 'Documents', 'E-commerce': 'Achats et argent', Buildings: 'Bâtiments', Communication: 'Messages', System: 'Usage courant', Charts: 'Graphiques',
  Vehicles: 'Véhicules', Map: 'Lieux et cartes', Health: 'Santé', Devices: 'Appareils', Media: 'Son et vidéo', Computers: 'Ordinateurs', Database: 'Données',
  Development: 'Informatique', Food: 'Repas', Nature: 'Nature', Weather: 'Météo', Sport: 'Sport', Electrical: 'Électricité', Arrows: 'Flèches', Shapes: 'Formes',
  Design: 'Mise en page', Currencies: 'Monnaies', Badges: 'Badges', Photography: 'Photo', Mood: 'Humeurs', Animals: 'Animaux', Games: 'Jeux', Symbols: 'Symboles',
  Letters: 'Lettres', Numbers: 'Chiffres', Math: 'Mathématiques', Text: 'Texte', Gestures: 'Gestes', Laundry: 'Lavage', Gender: 'Genres', Zodiac: 'Zodiaque',
  Logic: 'Logique', Extensions: 'Types de fichier', 'Version control': 'Versions de code', Brand: 'Marques',
};
/** Celles qu'une application de gestion emploie le plus. */
export const COURANTES = ['home', 'file-text', 'folder', 'inbox', 'calendar', 'clock', 'user', 'users', 'building', 'package', 'chart-bar', 'layout-grid', 'mail', 'shield', 'settings', 'search', 'check', 'list', 'download', 'plus', 'pencil', 'trash', 'upload', 'alert-triangle', 'bell', 'info-circle', 'lock', 'star', 'eye', 'message', 'phone', 'map-pin', 'share', 'copy', 'printer', 'truck', 'credit-card', 'wallet', 'receipt', 'briefcase', 'book', 'key', 'tag', 'flag'];

const NOMS = {
  'truck-delivery': 'livraison', plus: 'plus', check: 'coche', truck: 'camion', users: 'groupe de personnes', user: 'personne', wallet: 'portefeuille', tags: 'étiquettes',
  checks: 'double coche', package: 'colis', 'package-import': 'réception', settings: 'roue dentée', sitemap: 'structure', 'clipboard-list': 'liste sur un support',
  'shopping-cart': 'chariot', 'chart-bar': 'graphique en barres', 'file-text': 'document', search: 'loupe', pencil: 'crayon', home: 'maison',
};
const net = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/['’]/g, ' ');
const racine = (m) => (m.length > 3 ? m.replace(/aux$/, 'al').replace(/[sx]$/, '') : m);
const VIDES = new Set('de des du la le les un une et ou a au aux en d l par pour sur mes mon ma nos notre mis demander nouvelle nouveau ajouter'.split(' '));
/** Suffixes qui nuancent une icône (user-off, file-plus) : écartés des suggestions, gardés dans une recherche. */
const NUANCE = new Set(['off', 'x', 'up', 'down', 'plus', 'minus', 'ai', 'cog', 'code', 'bolt', 'pin', 'star', 'heart', 'share', 'question', 'exclamation', 'search', 'pause', 'cancel', 'dollar', 'check', '2', '3', '4']);

/**
 * Recherche dans une bibliothèque : { chercher(texte, souple), nomDe(nom), categories, noms, aUnePleine(nom) }.
 * `souple` : d'après un libellé (« Demandes à approuver »), chaque mot apporte ses icônes, les premiers comptant plus ;
 * sans lui, on cherche ce qui répond à tous les mots tapés.
 */
export function preparerRecherche(biblio) {
  const dico = biblio.mots.map(([mot, icones]) => [net(mot).split(' ').map(racine).join(' '), icones]);
  const francais = { ...NOMS };
  for (const [mot, [premiere]] of biblio.mots) if (premiere && !Object.hasOwn(francais, premiere)) francais[premiere] = mot;
  const noms = Object.keys(biblio.icones);
  const entrees = noms.map((nom) => ({ nom, bouts: nom.split('-'), etiquettes: ` ${biblio.icones[nom][1]}` }));
  const parDebut = new Map();
  for (const e of entrees) { if (!parDebut.has(e.bouts[0])) parDebut.set(e.bouts[0], []); if (e.bouts.length > 1) parDebut.get(e.bouts[0]).push(e); }

  function chercher(texte, souple = false) {
    const mots = net(texte).split(/[^a-z0-9]+/).filter((m) => m && !VIDES.has(m)).map(racine);
    const phrase = mots.join(' ');
    const total = new Map();
    const vus = new Map();
    mots.forEach((m, rang) => {
      const points = new Map();
      const poser = (nom, v) => { if ((points.get(nom) ?? 0) < v) points.set(nom, v); };
      const commence = (f) => m.length > 2 && f.startsWith(m);
      // « approuver » trouve « approbation » : à défaut du mot, son début.
      const proche = m.length > 4 && !dico.some(([f]) => f === m || f === phrase || commence(f)) ? m.slice(0, 5) : null;
      for (const [f, icones] of dico) {
        const exact = f === m || f === phrase || (proche !== null && f.startsWith(proche));
        if (!exact && !commence(f)) continue;
        icones.forEach((nom, i) => {
          poser(nom, (exact ? 1000 : 600) - i * 20);
          const debut = nom.split('-')[0];
          if (debut.length <= 2 || (souple && debut === 'building')) return;
          for (const v of parDebut.get(debut) ?? []) if (!souple || !v.bouts.some((b) => NUANCE.has(b))) poser(v.nom, (exact ? 300 : 180) - i * 30 - v.nom.length);
        });
      }
      if (m.length > 1) {
        for (const e of entrees) {
          if (e.nom === m) poser(e.nom, 900);
          else if (e.bouts.includes(m)) poser(e.nom, 420 - e.nom.length);
          else if (!souple && m.length > 2 && e.bouts.some((b) => b.startsWith(m))) poser(e.nom, 200 - e.nom.length);
          else if (!souple && m.length > 2 && e.etiquettes.includes(` ${m}`)) poser(e.nom, 100 - e.nom.length);
        }
      }
      for (const [nom, v] of points) { total.set(nom, (total.get(nom) ?? 0) + v * (souple ? 1 - rang * 0.15 : 1)); vus.set(nom, (vus.get(nom) ?? 0) + 1); }
    });
    const max = Math.max(0, ...vus.values());
    return [...total].filter(([nom]) => souple || vus.get(nom) === max).sort((a, b) => b[1] - a[1]).map(([nom]) => nom);
  }

  /** Nom d'une icône en français s'il y en a un, sinon son nom Tabler en clair. */
  function nomDe(nom) {
    const t = dansLaBibliotheque(biblio, nom);
    const base = t?.nom ?? nom;
    const dit = Object.hasOwn(francais, base) ? francais[base] : base.replace(/-/g, ' ');
    return `${dit[0].toUpperCase()}${dit.slice(1)}${t?.pleine ? ', version pleine' : ''}`;
  }
  const categories = Object.entries(CATEGORIES).map(([cle, libelle]) => ({ cle, libelle, noms: noms.filter((n) => biblio.icones[n][0] === cle) })).filter((c) => c.noms.length);
  return { chercher, nomDe, categories, noms, aUnePleine: (nom) => Boolean(biblio.icones[nom]?.[3]) };
}
