// Lecteur xlsx fait maison (docs/conception-reprise.md, décisions 2 et 18 ; docs/conception-documents.md,
// décision 16) : archive lue par src/tableur/zip.js (borne de décompression de 100 Mio), XML lu par un petit
// analyseur qui ne sait que ce dont un classeur a besoin.
//
// Règles : une feuille désignée par son nom ; chaîne partagée, chaîne en ligne et formule texte (t="str") lues comme
// texte ; nombre lu brut (jamais par un format d'affichage) ; booléen ; cellule en erreur ; formule : la valeur en
// cache seule, et une formule sans valeur en cache signalée ({ formule: 'sans-valeur' }, refusée à la conversion) ; cellule fusionnée : la valeur dans sa première cellule seule ; feuille
// ou rangée masquée : lue comme les autres. Les échappements _xHHHH_ des chaînes sont décodés. Le système de dates
// (1900 ou 1904) est rendu avec les lignes : il sert aux conversions (src/tableur/conversions.js). Refusés : une
// déclaration <!DOCTYPE> ou <!ENTITY> dans une partie XML, un classeur à macros ou à contrôles ActiveX.
//
// Numéro d'une ligne : son numéro de rangée. La ligne d'en-tête est la rangée `headerRow` ; une rangée dont toutes
// les cellules sont vides est ignorée.
import { ouvrirZip, ErreurZip } from './zip.js';
import { ErreurDeLot, LIGNES_MAX, texteDeCellule, entetesDe, nombreEnTexte } from './commun.js';

const ENTITES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' };

/** Texte XML décodé (entités nommées et numériques). */
function decoderXml(t) {
  return t.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, e) => {
    if (e[0] !== '#') return ENTITES[e];
    const code = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return String.fromCodePoint(code);
  });
}

/** Échappements OOXML _xHHHH_ (ST_Xstring) décodés : « _x000D_ » → retour chariot. */
const decoderXstring = (t) => t.replace(/_x([0-9A-Fa-f]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

/**
 * Parcours d'un document XML : appelle surOuverture(nom, attributs, autoFermant), surFermeture(nom) et surTexte(texte).
 * Les préfixes d'espace de noms sont retirés des noms d'éléments ; ceux des attributs sont gardés (r:id).
 */
export function parcourirXml(xml, { surOuverture = () => {}, surFermeture = () => {}, surTexte = () => {} }) {
  const n = xml.length;
  let i = 0;
  while (i < n) {
    const lt = xml.indexOf('<', i);
    if (lt < 0) { surTexte(decoderXml(xml.slice(i))); break; }
    if (lt > i) surTexte(decoderXml(xml.slice(i, lt)));
    if (xml.startsWith('<!--', lt)) { const f = xml.indexOf('-->', lt + 4); i = f < 0 ? n : f + 3; continue; }
    if (xml.startsWith('<![CDATA[', lt)) { const f = xml.indexOf(']]>', lt + 9); surTexte(xml.slice(lt + 9, f < 0 ? n : f)); i = f < 0 ? n : f + 3; continue; }
    // Une déclaration de type de document (et donc toute entité déclarée) est refusée : sécurité du traitement XML
    // (décision 18) ; aucun classeur produit par un tableur n'en porte.
    if (xml.startsWith('<!', lt)) throw new ErreurDeLot('fichier-illisible', 'classeur illisible : déclaration XML <!DOCTYPE> ou <!ENTITY> refusée');
    if (xml.startsWith('<?', lt)) { const f = xml.indexOf('?>', lt); i = f < 0 ? n : f + 2; continue; }
    // Fin de la balise, hors des valeurs d'attributs entre guillemets.
    let j = lt + 1;
    let guillemet = null;
    while (j < n) {
      const c = xml[j];
      if (guillemet) { if (c === guillemet) guillemet = null; } else if (c === '"' || c === '\'') guillemet = c; else if (c === '>') break;
      j += 1;
    }
    if (j >= n) throw new ErreurDeLot('fichier-illisible', 'classeur illisible : XML tronqué');
    const corps = xml.slice(lt + 1, j);
    i = j + 1;
    if (corps[0] === '/') { surFermeture(corps.slice(1).trim().replace(/^[\w.-]+:/, '')); continue; }
    const autoFermant = corps.endsWith('/');
    const contenu = autoFermant ? corps.slice(0, -1) : corps;
    const m = /^([\w:.-]+)/.exec(contenu);
    if (!m) throw new ErreurDeLot('fichier-illisible', 'classeur illisible : balise XML invalide');
    const nom = m[1].replace(/^[\w.-]+:/, '');
    const attributs = {};
    for (const a of contenu.slice(m[1].length).matchAll(/([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) {
      attributs[a[1]] = decoderXml(a[3] ?? a[4]);
    }
    surOuverture(nom, attributs, autoFermant);
    if (autoFermant) surFermeture(nom);
  }
}

/** Chemin d'une cible de relation, relatif au dossier de la partie qui la cite. */
function cheminCible(dossier, cible) {
  if (cible.startsWith('/')) return cible.slice(1);
  const parties = dossier ? dossier.split('/') : [];
  for (const p of cible.split('/')) {
    if (p === '..') parties.pop(); else if (p !== '.' && p !== '') parties.push(p);
  }
  return parties.join('/');
}

/** Relations d'une partie : Map Id → { type, cible (chemin dans l'archive) }. */
function relations(zip, chemin) {
  const i = chemin.lastIndexOf('/');
  const dossier = i < 0 ? '' : chemin.slice(0, i);
  const nom = i < 0 ? chemin : chemin.slice(i + 1);
  const octets = zip.lire(`${dossier ? `${dossier}/` : ''}_rels/${nom}.rels`);
  const rels = new Map();
  if (!octets) return rels;
  parcourirXml(octets.toString('utf8'), {
    surOuverture: (n, a) => {
      if (n === 'Relationship' && a.Id && a.Target && a.TargetMode !== 'External') rels.set(a.Id, { type: a.Type ?? '', cible: cheminCible(dossier, a.Target) });
    },
  });
  return rels;
}

/** Classeur : { date1904, feuilles: [{ nom, chemin }], chaines: [texte] } ; ErreurDeLot sinon. */
function ouvrirClasseur(zip) {
  // Classeur à macros (xlsm, ou projet VBA glissé dans un xlsx) : structure non prise en charge, refusée sans rien lire
  // d'autre ; defar n'exécute jamais une macro, une formule ni une référence externe (décision 2).
  if (zip.noms.some((nom) => /(^|\/)vbaProject\.bin$/i.test(nom) || /(^|\/)activeX\//i.test(nom))) {
    throw new ErreurDeLot('fichier-illisible', 'classeur à macros ou à contrôles ActiveX refusé : enregistrez-le au format xlsx sans macros');
  }
  const racine = relations(zip, '');
  const principal = [...racine.values()].find((r) => r.type.endsWith('/officeDocument'))?.cible ?? 'xl/workbook.xml';
  const octets = zip.lire(principal);
  if (!octets) throw new ErreurDeLot('fichier-illisible', 'classeur illisible : pas de classeur dans l\'archive (ce n\'est pas un xlsx)');
  const feuillesDeclarees = [];
  let date1904 = false;
  parcourirXml(octets.toString('utf8'), {
    surOuverture: (n, a) => {
      if (n === 'workbookPr') date1904 = a.date1904 === '1' || a.date1904 === 'true';
      if (n === 'sheet') feuillesDeclarees.push({ nom: a.name, id: a['r:id'] ?? Object.entries(a).find(([k]) => /(^|:)id$/.test(k) && k !== 'sheetId')?.[1] });
    },
  });
  const rels = relations(zip, principal);
  const feuilles = feuillesDeclarees.map((f) => ({ nom: f.nom, chemin: rels.get(f.id)?.cible ?? null }));
  const partagees = [...rels.values()].find((r) => r.type.endsWith('/sharedStrings'))?.cible;
  const chaines = [];
  const octetsChaines = partagees ? zip.lire(partagees) : null;
  if (octetsChaines) {
    let courante = null;
    let dansT = false;
    let dansPhonetique = 0;
    parcourirXml(octetsChaines.toString('utf8'), {
      surOuverture: (n, _a, auto) => {
        if (n === 'si') courante = '';
        else if (n === 'rPh' && !auto) dansPhonetique += 1;
        else if (n === 't' && !auto) dansT = true;
      },
      surFermeture: (n) => {
        if (n === 'si') { chaines.push(courante ?? ''); courante = null; } else if (n === 'rPh') dansPhonetique = Math.max(0, dansPhonetique - 1); else if (n === 't') dansT = false;
      },
      surTexte: (t) => { if (dansT && courante !== null && !dansPhonetique) courante += t; },
    });
  }
  return { date1904, feuilles, chaines: chaines.map(decoderXstring) };
}

const colonneDe = (ref) => {
  const m = /^([A-Z]+)/.exec(ref ?? '');
  if (!m) return null;
  let c = 0;
  for (const x of m[1]) c = c * 26 + (x.charCodeAt(0) - 64);
  return c - 1;
};
const rangeeDe = (ref) => { const m = /(\d+)$/.exec(ref ?? ''); return m ? Number(m[1]) : null; };

/** Rangées d'une feuille : Map numéro → tableau de cellules par position. */
function rangeesDeLaFeuille(xml, chaines) {
  const rangees = new Map();
  let rangee = 0;
  let cellules = null;
  let colonne = -1;
  let cellule = null; // { type, valeur, texte, dansV, dansIs, dansT }
  parcourirXml(xml, {
    surOuverture: (n, a, auto) => {
      if (n === 'row') {
        rangee = a.r ? Number(a.r) : rangee + 1;
        cellules = [];
        colonne = -1;
        if (auto) { rangees.set(rangee, cellules); cellules = null; }
      } else if (n === 'c' && cellules) {
        colonne = a.r ? (colonneDe(a.r) ?? colonne + 1) : colonne + 1;
        if (a.r && rangeeDe(a.r) !== null && rangeeDe(a.r) !== rangee) throw new ErreurDeLot('fichier-illisible', `classeur illisible : cellule ${a.r} hors de sa rangée ${rangee}`);
        cellule = { type: a.t ?? 'n', v: null, is: null, formule: false, dansV: false, dansIs: false, dansT: false };
        if (auto) { cellules[colonne] = null; cellule = null; }
      } else if (cellule) {
        if (n === 'f') cellule.formule = true;
        else if (n === 'v' && !auto) { cellule.dansV = true; cellule.v = ''; }
        else if (n === 'is') { cellule.dansIs = true; cellule.is = cellule.is ?? ''; }
        else if (n === 't' && cellule.dansIs && !auto) cellule.dansT = true;
        else if (n === 'rPh' && cellule.dansIs && !auto) cellule.dansPh = (cellule.dansPh ?? 0) + 1;
      }
    },
    surFermeture: (n) => {
      if (n === 'row' && cellules) { rangees.set(rangee, cellules); cellules = null; }
      else if (n === 'c' && cellule) { cellules[colonne] = valeurDeCellule(cellule, chaines); cellule = null; }
      else if (cellule) {
        if (n === 'v') cellule.dansV = false;
        else if (n === 'is') cellule.dansIs = false;
        else if (n === 't') cellule.dansT = false;
        else if (n === 'rPh') cellule.dansPh = Math.max(0, (cellule.dansPh ?? 0) - 1);
      }
    },
    surTexte: (t) => {
      if (!cellule) return;
      if (cellule.dansV) cellule.v += t;
      else if (cellule.dansT && !cellule.dansPh) cellule.is += t;
    },
  });
  return rangees;
}

/** Valeur lue d'une cellule (voir src/tableur/commun.js). */
function valeurDeCellule(c, chaines) {
  // Formule sans valeur en cache : signalée, jamais recalculée ni lue comme vide (décision 2).
  if (c.formule && (c.v === null || c.v === '')) return { formule: 'sans-valeur' };
  switch (c.type) {
    case 's': {
      if (c.v === null || c.v.trim() === '') return null;
      const k = Number(c.v);
      if (!Number.isInteger(k) || k < 0 || k >= chaines.length) throw new ErreurDeLot('fichier-illisible', 'classeur illisible : chaîne partagée introuvable');
      return texteDeCellule(chaines[k]);
    }
    case 'inlineStr': return texteDeCellule(decoderXstring(c.is ?? ''));
    case 'str': return c.v === null ? null : texteDeCellule(decoderXstring(c.v));
    case 'b': {
      if (c.v === null || c.v.trim() === '') return null;
      const v = c.v.trim();
      if (v === '1' || v === 'true') return true;
      if (v === '0' || v === 'false') return false;
      throw new ErreurDeLot('fichier-illisible', 'classeur illisible : booléen mal écrit');
    }
    case 'e': return c.v === null || c.v.trim() === '' ? null : { erreur: c.v.trim() };
    case 'd': return c.v === null ? null : texteDeCellule(c.v);
    case 'n': {
      if (c.v === null || c.v.trim() === '') return null;
      const v = c.v.trim();
      const n = Number(v);
      if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(v) || !Number.isFinite(n)) throw new ErreurDeLot('fichier-illisible', 'classeur illisible : nombre mal écrit');
      return n;
    }
    default: throw new ErreurDeLot('fichier-illisible', `classeur illisible : type de cellule « ${c.type} » non pris en charge`);
  }
}

/** Ouvre une archive xlsx en rendant ses erreurs comme des erreurs de lot. */
function ouvrir(octets) {
  try {
    const zip = ouvrirZip(octets);
    return { zip, classeur: ouvrirClasseur(zip) };
  } catch (e) {
    if (e instanceof ErreurZip) throw new ErreurDeLot(e.code, e.message);
    throw e;
  }
}

const lireEntree = (zip, chemin) => {
  try { return zip.lire(chemin); } catch (e) { if (e instanceof ErreurZip) throw new ErreurDeLot(e.code, e.message); throw e; }
};

/** Noms et nombres de rangées non vides des feuilles d'un classeur (contrôle et extraction d'une ressource). */
export function feuillesDuClasseur(octets) {
  const { zip, classeur } = ouvrir(octets);
  return classeur.feuilles.map((f) => {
    const xml = f.chemin ? lireEntree(zip, f.chemin) : null;
    if (!xml) throw new ErreurDeLot('fichier-illisible', `classeur illisible : feuille « ${f.nom} » introuvable dans l'archive`);
    const rangees = rangeesDeLaFeuille(xml.toString('utf8'), classeur.chaines);
    return { nom: f.nom, lignes: [...rangees.values()].filter((c) => c.some((x) => x !== null && x !== undefined)).length };
  });
}

/**
 * Lit une feuille d'un xlsx. source : { sheet, headerRow }. Rend { date1904, entetes: [{ nom, position }], lignes:
 * [{ numero, cellules: [cellule par position] }] }.
 */
export function lireXlsx(octets, { sheet, headerRow = 1 } = {}, { lignesMax = LIGNES_MAX } = {}) {
  const { zip, classeur } = ouvrir(octets);
  const feuille = classeur.feuilles.find((f) => f.nom === sheet);
  if (!feuille) throw new ErreurDeLot('feuille-absente', `feuille « ${sheet} » absente du classeur (${classeur.feuilles.map((f) => `« ${f.nom} »`).join(', ') || 'aucune feuille'})`);
  const xml = feuille.chemin ? lireEntree(zip, feuille.chemin) : null;
  if (!xml) throw new ErreurDeLot('fichier-illisible', `classeur illisible : feuille « ${sheet} » introuvable dans l'archive`);
  const rangees = rangeesDeLaFeuille(xml.toString('utf8'), classeur.chaines);
  const entete = rangees.get(headerRow);
  const plein = (c) => c && c.some((x) => x !== null && x !== undefined);
  if (!plein(entete)) throw new ErreurDeLot('fichier-illisible', `rangée d'en-tête ${headerRow} introuvable ou vide`);
  const entetes = entetesDe(Array.from(entete, (x) => x ?? null), nombreEnTexte);
  const lignes = [];
  for (const numero of [...rangees.keys()].sort((a, b) => a - b)) {
    if (numero <= headerRow) continue;
    const cellules = rangees.get(numero);
    if (!plein(cellules)) continue;
    if (lignes.length >= lignesMax) throw new ErreurDeLot('lot-trop-grand', `plus de ${lignesMax} lignes de données : découpez le fichier`);
    lignes.push({ numero, cellules: Array.from(cellules, (x) => x ?? null) });
  }
  return { date1904: classeur.date1904, entetes, lignes };
}

/** Rangées non vides d'une feuille (la première qui a des données, sans `sheet`), sans en-tête supposé. */
export function rangeesDUneFeuille(octets, { sheet = null, lignesMax = LIGNES_MAX } = {}) {
  const { zip, classeur } = ouvrir(octets);
  const pleines = classeur.feuilles.map((f) => {
    const xml = f.chemin ? lireEntree(zip, f.chemin) : null;
    if (!xml) return { nom: f.nom, rangees: [] };
    const rangees = [...rangeesDeLaFeuille(xml.toString('utf8'), classeur.chaines)].sort(([a], [b]) => a - b)
      .map(([, c]) => Array.from(c, (x) => x ?? null)).filter((c) => c.some((x) => x !== null));
    return { nom: f.nom, rangees };
  }).filter((f) => f.rangees.length);
  const feuille = sheet === null ? pleines[0] : pleines.find((f) => f.nom === sheet);
  if (!feuille) throw new ErreurDeLot('feuille-absente', sheet === null ? 'ce classeur est vide' : `feuille « ${sheet} » absente du classeur, ou vide`);
  return { date1904: classeur.date1904, feuille: feuille.nom, feuilles: pleines.map((f) => f.nom), rangees: feuille.rangees.slice(0, lignesMax) };
}
