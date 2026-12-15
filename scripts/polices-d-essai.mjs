// Polices d'essai des documents (docs/conception-documents.md, décision 10 et section 14), produites à partir de la
// police par défaut du socle (DejaVu Sans, src/pdf/polices/LICENCE-DejaVu.txt, qui en permet la modification) :
//
// - policeReduite : la même police réduite aux seuls caractères donnés (table cmap refaite, glyphes non cités retirés,
//   tables de mise en page et d'instructions abandonnées). Elle sert à éprouver une police qui ne sait pas écrire
//   tout le français : vecteur de rendu de tests/vecteurs/documents.json (versé par scripts/gabarits-d-essai.mjs),
//   contrôle police-non-embarquable du validateur ;
// - policeAvecFsType : une copie dont la table OS/2 porte le champ fsType donné (droits d'embarquement de la licence).
//
// Les deux sont déterministes ; rien n'y est lu d'ailleurs que de la police reçue.
import * as fontkit from 'fontkit';

const TABLES_GARDEES = ['OS/2', 'cmap', 'glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp', 'name', 'post'];

/** Répertoire des tables d'une police sfnt : étiquette → { debut, longueur }. */
export function tablesDe(octets) {
  const o = Buffer.from(octets);
  const tables = new Map();
  const nombre = o.readUInt16BE(4);
  for (let i = 0; i < nombre; i += 1) {
    const e = 12 + 16 * i;
    tables.set(o.toString('latin1', e, e + 4), { debut: o.readUInt32BE(e + 8), longueur: o.readUInt32BE(e + 12) });
  }
  return tables;
}

const somme = (o) => {
  let s = 0;
  const c = Buffer.concat([o, Buffer.alloc((4 - (o.length % 4)) % 4)]);
  for (let i = 0; i < c.length; i += 4) s = (s + c.readUInt32BE(i)) >>> 0;
  return s;
};

/** Police sfnt assemblée à partir de ses tables (ordre alphabétique, alignées sur 4 octets, sommes de contrôle). */
function assembler(tables) {
  const etiquettes = [...tables.keys()].sort();
  const n = etiquettes.length;
  const puissance = 2 ** Math.floor(Math.log2(n));
  const entete = Buffer.alloc(12 + 16 * n);
  entete.writeUInt32BE(0x00010000, 0);
  entete.writeUInt16BE(n, 4);
  entete.writeUInt16BE(puissance * 16, 6);
  entete.writeUInt16BE(Math.log2(puissance), 8);
  entete.writeUInt16BE(n * 16 - puissance * 16, 10);
  const corps = [];
  let position = entete.length;
  etiquettes.forEach((t, i) => {
    const donnees = tables.get(t);
    const e = 12 + 16 * i;
    entete.write(t.padEnd(4, ' '), e, 'latin1');
    entete.writeUInt32BE(somme(donnees), e + 4);
    entete.writeUInt32BE(position, e + 8);
    entete.writeUInt32BE(donnees.length, e + 12);
    const aligne = Buffer.concat([donnees, Buffer.alloc((4 - (donnees.length % 4)) % 4)]);
    corps.push(aligne);
    position += aligne.length;
  });
  const police = Buffer.concat([entete, ...corps]);
  const head = 12 + 16 * etiquettes.indexOf('head');
  const debutHead = police.readUInt32BE(head + 8);
  police.writeUInt32BE((0xb1b0afba - somme(police)) >>> 0, debutHead + 8); // checkSumAdjustment
  return police;
}

/** Composants d'un glyphe composite : [{ position de l'indice dans les données, indice }]. */
function composants(glyphe) {
  if (glyphe.length < 10 || glyphe.readInt16BE(0) >= 0) return [];
  const sortie = [];
  let p = 10;
  for (;;) {
    const drapeaux = glyphe.readUInt16BE(p);
    sortie.push({ position: p + 2, indice: glyphe.readUInt16BE(p + 2) });
    p += 4 + (drapeaux & 0x0001 ? 4 : 2);
    if (drapeaux & 0x0008) p += 2;
    else if (drapeaux & 0x0040) p += 4;
    else if (drapeaux & 0x0080) p += 8;
    if (!(drapeaux & 0x0020)) break;
  }
  return sortie;
}

/** Sous-table cmap de format 4 (plate-forme 3, encodage 1) pour des paires [point de code, glyphe], triées. */
function cmapFormat4(paires) {
  const segments = paires.map(([cp, g]) => ({ debut: cp, fin: cp, delta: (g - cp) & 0xffff }));
  segments.push({ debut: 0xffff, fin: 0xffff, delta: 1 });
  const n = segments.length;
  const puissance = 2 ** Math.floor(Math.log2(n));
  const table = Buffer.alloc(16 + 8 * n);
  table.writeUInt16BE(4, 0);
  table.writeUInt16BE(table.length, 2);
  table.writeUInt16BE(n * 2, 6);
  table.writeUInt16BE(puissance * 2, 8);
  table.writeUInt16BE(Math.log2(puissance), 10);
  table.writeUInt16BE(n * 2 - puissance * 2, 12);
  segments.forEach((s, i) => {
    table.writeUInt16BE(s.fin, 14 + 2 * i);
    table.writeUInt16BE(s.debut, 16 + 2 * n + 2 * i);
    table.writeUInt16BE(s.delta, 16 + 4 * n + 2 * i);
    // idRangeOffset : 0 (déjà à zéro)
  });
  const entete = Buffer.alloc(12);
  entete.writeUInt16BE(1, 2); // une sous-table
  entete.writeUInt16BE(3, 4);
  entete.writeUInt16BE(1, 6);
  entete.writeUInt32BE(12, 8);
  return Buffer.concat([entete, table]);
}

/**
 * La police TrueType reçue, réduite aux caractères de `caracteres` (texte) : seuls ces caractères ont un glyphe ; les
 * glyphes sont renumérotés (.notdef d'abord, puis les composants des composites), les tables de mise en page (GSUB,
 * GPOS, kern…) et d'instructions abandonnées, la table post ramenée au format 3. Rend un Buffer.
 */
export function policeReduite(octets, caracteres) {
  const o = Buffer.from(octets);
  const police = fontkit.create(o);
  const tables = tablesDe(o);
  const table = (t) => o.subarray(tables.get(t).debut, tables.get(t).debut + tables.get(t).longueur);
  const head = Buffer.from(table('head'));
  const locaLongue = head.readInt16BE(50) === 1;
  const loca = table('loca');
  const glyf = table('glyf');
  const nombre = table('maxp').readUInt16BE(4);
  const debutDe = (g) => (locaLongue ? loca.readUInt32BE(4 * g) : 2 * loca.readUInt16BE(2 * g));
  const glyphe = (g) => glyf.subarray(debutDe(g), debutDe(g + 1));

  const paires = [...new Set([...caracteres].map((c) => c.codePointAt(0)))]
    .map((cp) => [cp, police.glyphForCodePoint(cp).id]).filter(([cp, g]) => g !== 0 && cp <= 0xffff).sort((a, b) => a[0] - b[0]);
  const gardes = [0];
  const ajouter = (g) => {
    if (gardes.includes(g)) return;
    gardes.push(g);
    for (const c of composants(glyphe(g))) ajouter(c.indice);
  };
  for (const [, g] of paires) ajouter(g);
  const nouveau = new Map(gardes.map((g, i) => [g, i]));

  const corps = [];
  const nouvelleLoca = Buffer.alloc(4 * (gardes.length + 1));
  let position = 0;
  gardes.forEach((g, i) => {
    const donnees = Buffer.from(glyphe(g));
    for (const c of composants(donnees)) donnees.writeUInt16BE(nouveau.get(c.indice), c.position);
    const aligne = Buffer.concat([donnees, Buffer.alloc((4 - (donnees.length % 4)) % 4)]);
    nouvelleLoca.writeUInt32BE(position, 4 * i);
    corps.push(aligne);
    position += aligne.length;
  });
  nouvelleLoca.writeUInt32BE(position, 4 * gardes.length);

  const hhea = Buffer.from(table('hhea'));
  const metriques = hhea.readUInt16BE(34);
  const hmtx = table('hmtx');
  const nouveauHmtx = Buffer.alloc(4 * gardes.length);
  gardes.forEach((g, i) => {
    const avance = hmtx.readUInt16BE(4 * Math.min(g, metriques - 1));
    const gauche = g < metriques ? hmtx.readInt16BE(4 * g + 2) : hmtx.readInt16BE(4 * metriques + 2 * (g - metriques));
    nouveauHmtx.writeUInt16BE(avance, 4 * i);
    nouveauHmtx.writeInt16BE(gauche, 4 * i + 2);
  });
  hhea.writeUInt16BE(gardes.length, 34);
  const maxp = Buffer.from(table('maxp'));
  maxp.writeUInt16BE(gardes.length, 4);
  head.writeInt16BE(1, 50);
  head.writeUInt32BE(0, 8);
  const post = Buffer.from(table('post').subarray(0, 32));
  post.writeUInt32BE(0x00030000, 0);
  if (nombre < gardes.length) throw new Error('police réduite incohérente');

  return assembler(new Map([
    ['OS/2', Buffer.from(table('OS/2'))], ['cmap', cmapFormat4(paires.map(([cp, g]) => [cp, nouveau.get(g)]))], ['glyf', Buffer.concat(corps)], ['head', head], ['hhea', hhea],
    ['hmtx', nouveauHmtx], ['loca', nouvelleLoca], ['maxp', maxp], ['name', Buffer.from(table('name'))], ['post', post],
  ].filter(([t]) => TABLES_GARDEES.includes(t))));
}

/** Copie de la police dont le champ fsType de la table OS/2 (droits d'embarquement) vaut `fsType`. Rend un Buffer. */
export function policeAvecFsType(octets, fsType) {
  const o = Buffer.from(octets);
  const os2 = tablesDe(o).get('OS/2');
  if (!os2) throw new Error('la police n\'a pas de table OS/2');
  o.writeUInt16BE(fsType, os2.debut + 8);
  return o;
}
