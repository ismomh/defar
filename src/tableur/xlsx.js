// Lecteur xlsx fait maison (docs/conception-reprise.md, décision 2 et section 18 ; docs/conception-documents.md,
// décision 16) : il ne lit que les valeurs en cache, jamais une formule, et ne connaît ni les styles ni les formats
// d'affichage (un nombre est lu brut ; c'est le type du membre qui dit s'il est une date, section 6).
//
// Une cellule lue est null (vide) ou { sorte, valeur } :
//   texte    chaîne partagée (t="s"), chaîne en ligne (t="inlineStr"), résultat texte d'une formule (t="str"), date ISO
//            (t="d") ; les échappements _xHHHH_ sont décodés dans les trois premières (comme POI), pas dans une date ISO
//            (t="d", lue telle quelle : elle n'en contient pas) ;
//   nombre   t="n" ou absent : le nombre brut (double), jamais arrondi ;
//   booleen  t="b" ;
//   erreur   t="e" (#N/A, #DIV/0!…), ou formule sans valeur en cache (valeur « formule sans valeur en cache »).
// Une cellule fusionnée ne garde sa valeur que dans sa première cellule (en haut à gauche) ; une feuille ou une ligne
// masquée se lit comme les autres. Le numéro d'une ligne est celui de la rangée de la feuille.
//
// Lecture bornée (décision 10) : une feuille se lit au fil du texte, rangée par rangée. On ne garde que les cellules
// demandées (toutes, celles de quelques positions, ou aucune) ; chaque cellule est pourtant analysée et contrôlée, et
// une rangée est « non vide » si l'une de ses cellules, telle que le fichier la porte (avant l'effet des fusions, qui ne
// se lisent qu'après les données), n'est pas vide ni faite de blancs. Le lecteur d'un lot arrête la lecture dès que la
// borne de lignes est passée : au-delà du texte de la feuille (100 Mio au plus), la mémoire tient au nombre de cellules
// gardées, jamais au nombre de cellules de la feuille.
import { ouvrirArchive, DECOMPRESSION_MAX } from './zip.js';
import { parcourirXml, texteDePartie } from './xml.js';
import { ErreurDeLot } from './erreurs.js';

const illisible = (detail) => new ErreurDeLot('fichier-illisible', `le classeur est illisible : ${detail}`);
const COLONNES_MAX = 16384; // XFD
const RANGEES_MAX = 1048576;

/** Numéro (1 pour A) d'une colonne écrite en lettres, ou null. */
export function numeroDeColonne(lettres) {
  if (!/^[A-Z]{1,3}$/.test(lettres)) return null;
  let n = 0;
  for (const c of lettres) n = n * 26 + (c.charCodeAt(0) - 64);
  return n <= COLONNES_MAX ? n : null;
}

/** Lettres d'une colonne (1 → A). */
export function lettresDeColonne(n) {
  let s = '';
  let k = n;
  while (k > 0) {
    const r = (k - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    k = Math.floor((k - 1) / 26);
  }
  return s;
}

/** { colonne, rangee } d'une référence de cellule « B12 », ou null. */
function referenceDeCellule(ref) {
  const m = /^\$?([A-Z]{1,3})\$?([0-9]{1,7})$/.exec(ref ?? '');
  if (!m) return null;
  const colonne = numeroDeColonne(m[1]);
  const rangee = Number(m[2]);
  return colonne && rangee >= 1 && rangee <= RANGEES_MAX ? { colonne, rangee } : null;
}

/** Décode les échappements _xHHHH_ d'une chaîne OOXML (ST_Xstring) : « _x000D_ » est un retour chariot. */
export const decoderXstring = (s) => s.replace(/_x([0-9A-Fa-f]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

/** Chemin d'une cible de relation, relatif au dossier de la partie source (ou absolu depuis la racine). */
function cheminCible(source, cible) {
  const segments = cible.startsWith('/') ? [] : source.split('/').slice(0, -1);
  for (const s of cible.replace(/^\//, '').split('/')) {
    if (s === '..') segments.pop();
    else if (s !== '.' && s !== '') segments.push(s);
  }
  return segments.join('/');
}

/** Relations d'une partie (fichier _rels/<nom>.rels à côté d'elle) : Map identifiant → { type, cible }. */
function relationsDe(archive, partie) {
  const dossier = partie.split('/').slice(0, -1).join('/');
  const nom = `${dossier ? `${dossier}/` : ''}_rels/${partie.split('/').at(-1)}.rels`;
  const octets = archive.lire(nom);
  const relations = new Map();
  if (!octets) return relations;
  parcourirXml(texteDePartie(octets, nom), nom, {
    ouvrir: (balise, a) => {
      if (balise !== 'Relationship' || a.TargetMode === 'External' || !a.Id || !a.Target) return;
      relations.set(a.Id, { type: a.Type ?? '', cible: cheminCible(partie, a.Target) });
    },
  });
  return relations;
}

const typeFinissantPar = (relations, suffixe) => [...relations.values()].find((r) => r.type.endsWith(suffixe))?.cible ?? null;

/** Chaînes partagées (sst) : texte de chaque <si>, runs <r> concaténés, prononciations <rPh> ignorées. */
function chainesPartagees(archive, partie) {
  const octets = partie ? archive.lire(partie) : null;
  if (!octets) return [];
  const chaines = [];
  let courant = null;
  let dansT = false;
  let dansPhonetique = 0;
  parcourirXml(texteDePartie(octets, partie), partie, {
    ouvrir: (b, _a, vide) => {
      if (b === 'si') courant = '';
      else if (b === 'rPh' && !vide) dansPhonetique += 1;
      else if (b === 't' && !vide) dansT = true;
    },
    fermer: (b) => {
      if (b === 'si') { chaines.push(decoderXstring(courant ?? '')); courant = null; }
      else if (b === 'rPh') dansPhonetique = Math.max(0, dansPhonetique - 1);
      else if (b === 't') dansT = false;
    },
    texte: (t) => { if (dansT && courant !== null && !dansPhonetique) courant += t; },
  });
  return chaines;
}

/**
 * Ouvre un classeur xlsx. Rend { feuilles: [{ nom, masquee, calcul }], date1904, lireFeuille(nom, options) } ; `calcul`
 * est faux pour une feuille qui n'est pas une feuille de calcul (graphique, dialogue, macros), qu'on ne lit pas.
 * lireFeuille rend les rangées non vides de la feuille, dans l'ordre : [{ ligne, cellules: Map numéro de colonne →
 * cellule }], fusions appliquées aux cellules gardées, ou lève « feuille-absente ». Options (lecture bornée) :
 *   garder(ligne)       appelé au début de chaque rangée : true (toutes ses cellules, par défaut), un Set de numéros de
 *                       colonnes, ou false (aucune : la rangée n'est que comptée) ;
 *   surRangee(rangee)   appelé à la fin de chaque rangée non vide, dans l'ordre ; il peut lever une erreur pour arrêter
 *                       la lecture (lot-trop-grand) ;
 *   rendre              faux : ne rien garder ni rendre (comptage seul).
 * Erreurs de lot : fichier-illisible, decompression.
 */
export function ouvrirClasseur(octets, { decompressionMax = DECOMPRESSION_MAX } = {}) {
  const archive = ouvrirArchive(octets, { decompressionMax });
  const racine = relationsDe(archive, '');
  const classeur = typeFinissantPar(racine, '/officeDocument') ?? 'xl/workbook.xml';
  const octetsClasseur = archive.lire(classeur);
  if (!octetsClasseur) throw illisible('ce n\'est pas un classeur (partie du classeur absente)');
  const feuilles = [];
  let date1904 = false;
  parcourirXml(texteDePartie(octetsClasseur, classeur), classeur, {
    ouvrir: (b, a) => {
      if (b === 'workbookPr') date1904 = a.date1904 === '1' || a.date1904 === 'true';
      else if (b === 'sheet') {
        if (typeof a.name !== 'string' || !a.id) throw illisible('feuille sans nom ou sans relation');
        feuilles.push({ nom: a.name, masquee: a.state === 'hidden' || a.state === 'veryHidden', relation: a.id });
      }
    },
  });
  if (new Set(feuilles.map((f) => f.nom)).size !== feuilles.length) throw illisible('deux feuilles portent le même nom');
  const relations = relationsDe(archive, classeur);
  // Une feuille sans relation n'est pas écartée : sa lecture dira que le classeur est abîmé.
  for (const f of feuilles) f.calcul = !relations.has(f.relation) || relations.get(f.relation).type.endsWith('/worksheet');
  let partagees = null;
  const lireFeuille = (nom, options = {}) => {
    const feuille = feuilles.find((f) => f.nom === nom);
    if (!feuille) {
      throw new ErreurDeLot('feuille-absente', `la feuille « ${nom} » est absente du classeur (feuilles : ${feuilles.map((f) => `« ${f.nom} »`).join(', ') || 'aucune'})`);
    }
    const relation = relations.get(feuille.relation);
    if (!relation) throw illisible(`la relation de la feuille « ${nom} » est absente`);
    if (!feuille.calcul) throw illisible(`« ${nom} » n'est pas une feuille de calcul`);
    const octetsFeuille = archive.lire(relation.cible);
    if (!octetsFeuille) throw illisible(`la partie de la feuille « ${nom} » est absente`);
    partagees ??= chainesPartagees(archive, typeFinissantPar(relations, '/sharedStrings'));
    return rangeesDeFeuille(texteDePartie(octetsFeuille, relation.cible), relation.cible, partagees, options);
  };
  return { feuilles: feuilles.map(({ nom, masquee, calcul }) => ({ nom, masquee, calcul })), date1904, lireFeuille };
}

const NOMBRE = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;
const TOUT = () => true;

/**
 * Rangées d'une feuille, lues au fil du texte : [{ ligne, cellules }], rangées vides omises (avant fusion), cellules
 * vides omises, fusions appliquées aux cellules gardées. Options : voir ouvrirClasseur.
 */
function rangeesDeFeuille(texte, partie, partagees, { garder = TOUT, surRangee = null, rendre = true } = {}) {
  const rangees = [];
  const fusions = [];
  let rangee = null; // { ligne, cellules, garde (true | Set | false), nonVide }
  let derniereRangee = 0;
  let derniereColonne = 0;
  let cellule = null; // { colonne, type, v, f, is }
  let dans = null; // 'v' | 't' (dans is)
  let dansIs = false;
  let dansPhonetique = 0;
  let dansDonnees = false;
  const ou = (c) => `cellule ${lettresDeColonne(c.colonne)}${rangee.ligne}`;
  const finirCellule = () => {
    const c = cellule;
    cellule = null;
    const v = c.v;
    let sorte = null;
    let valeur = null;
    switch (c.type) {
      case 's': {
        if (v === null) break;
        const k = /^\d+$/.test(v.trim()) ? Number(v.trim()) : NaN;
        if (!Number.isInteger(k) || k >= partagees.length) throw illisible(`${ou(c)} : chaîne partagée ${v} inconnue`);
        sorte = 'texte';
        valeur = partagees[k];
        break;
      }
      case 'inlineStr':
        if (c.is !== null) { sorte = 'texte'; valeur = decoderXstring(c.is); }
        break;
      case 'str':
        if (v !== null) { sorte = 'texte'; valeur = decoderXstring(v); }
        break;
      case 'd':
        if (v !== null) { sorte = 'texte'; valeur = v; }
        break;
      case 'b':
        if (v === null) break;
        if (!['0', '1', 'true', 'false'].includes(v.trim())) throw illisible(`${ou(c)} : booléen ${v} illisible`);
        sorte = 'booleen';
        valeur = v.trim() === '1' || v.trim() === 'true';
        break;
      case 'e':
        sorte = 'erreur';
        valeur = (v ?? '').trim() || 'erreur';
        break;
      case 'n':
      case undefined:
        if (v === null || v.trim() === '') break;
        if (!NOMBRE.test(v.trim()) || !Number.isFinite(Number(v.trim()))) throw illisible(`${ou(c)} : nombre ${v} illisible`);
        sorte = 'nombre';
        valeur = Number(v.trim());
        break;
      default:
        throw illisible(`${ou(c)} : type « ${c.type} » inconnu`);
    }
    // Formule sans valeur en cache : on n'évalue jamais une formule.
    if (sorte === null && c.f && c.type !== 'inlineStr') { sorte = 'erreur'; valeur = 'formule sans valeur en cache'; }
    if (sorte === null) return;
    if (!rangee.nonVide && (sorte !== 'texte' || valeur.trim() !== '')) rangee.nonVide = true;
    const g = rangee.garde;
    if (g === true || (g && g.has(c.colonne))) rangee.cellules.set(c.colonne, { sorte, valeur });
  };
  const finirRangee = () => {
    const r = rangee;
    rangee = null;
    if (!r.nonVide) return;
    const lue = { ligne: r.ligne, cellules: r.cellules };
    if (surRangee) surRangee(lue);
    if (rendre) rangees.push(lue);
  };
  parcourirXml(texte, partie, {
    ouvrir: (b, a, vide) => {
      if (b === 'sheetData') dansDonnees = !vide;
      else if (b === 'mergeCell') {
        const [debut, fin = debut] = String(a.ref ?? '').split(':');
        const d = referenceDeCellule(debut);
        const f = referenceDeCellule(fin);
        if (!d || !f || f.colonne < d.colonne || f.rangee < d.rangee) throw illisible(`fusion « ${a.ref} » illisible`);
        if (rendre) fusions.push({ d, f });
      } else if (!dansDonnees) {
        /* hors des données : colonnes, vues, mise en page… */
      } else if (b === 'row') {
        const ligne = a.r === undefined ? derniereRangee + 1 : Number(a.r);
        if (!Number.isInteger(ligne) || ligne < 1 || ligne > RANGEES_MAX || ligne <= derniereRangee) throw illisible(`rangée ${a.r ?? ''} hors d'ordre ou invalide`);
        derniereRangee = ligne;
        derniereColonne = 0;
        rangee = { ligne, cellules: new Map(), garde: rendre ? garder(ligne) : false, nonVide: false };
        if (vide) finirRangee();
      } else if (b === 'c') {
        if (!rangee) throw illisible('cellule hors d\'une rangée');
        let colonne = derniereColonne + 1;
        if (a.r !== undefined) {
          const ref = referenceDeCellule(a.r);
          if (!ref || ref.rangee !== rangee.ligne) throw illisible(`référence de cellule « ${a.r} » invalide`);
          colonne = ref.colonne;
        }
        if (colonne <= derniereColonne || colonne > COLONNES_MAX) throw illisible(`cellule ${a.r ?? ''} hors d'ordre`);
        derniereColonne = colonne;
        cellule = { colonne, type: a.t, v: null, f: false, is: null };
        if (vide) finirCellule();
      } else if (cellule) {
        if (b === 'v' && !vide) { dans = 'v'; cellule.v = ''; } else if (b === 'v') cellule.v = '';
        else if (b === 'f') cellule.f = true;
        else if (b === 'is') { dansIs = !vide; cellule.is = ''; } else if (b === 'rPh' && !vide) dansPhonetique += 1;
        else if (b === 't' && dansIs && !vide) dans = 't';
      }
    },
    fermer: (b) => {
      if (b === 'sheetData') dansDonnees = false;
      else if (!dansDonnees) { /* rien */ } else if (b === 'row' && rangee) finirRangee();
      else if (b === 'c' && cellule) finirCellule();
      else if (b === 'v' || b === 't') dans = null;
      else if (b === 'is') dansIs = false;
      else if (b === 'rPh') dansPhonetique = Math.max(0, dansPhonetique - 1);
    },
    texte: (t) => {
      if (!cellule) return;
      if (dans === 'v') cellule.v += t;
      else if (dans === 't' && !dansPhonetique) cellule.is += t;
    },
  });
  // Fusions : seule la première cellule garde sa valeur (parmi les cellules gardées).
  if (fusions.length) {
    for (const r of rangees) {
      for (const { d, f } of fusions) {
        if (r.ligne < d.rangee || r.ligne > f.rangee) continue;
        for (const col of [...r.cellules.keys()]) {
          if (col >= d.colonne && col <= f.colonne && !(col === d.colonne && r.ligne === d.rangee)) r.cellules.delete(col);
        }
      }
    }
  }
  return rangees;
}
