// Lecture et remplissage des gabarits PDF à champs (docs/conception-documents.md, section 6, décisions 16 et 17),
// par @pdfme/pdf-lib et fontkit. Ces fonctions sont asynchrones, comme la bibliothèque : le moteur de référence et le
// validateur, qui sont synchrones, les appellent par le pont de src/pdf/pont.js, qui les fait tourner dans un
// travailleur (src/pdf/travailleur.js). Les bibliothèques ne sont chargées qu'à la première demande : un projet sans
// gabarit ne les charge jamais.
//
// Rien ici ne lit le modèle : on reçoit des octets et des valeurs déjà mises en forme, on rend des octets ou un
// inventaire. Les valeurs canoniques (defar-document-valeurs/1) sont calculées par le moteur (src/execution/
// documents.js) avant le rendu, et jointes au PDF sous le nom valeurs.json.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { CLES_ACTIONS, TYPES_D_ACTION, interditDEmbarquer, sousEnsembleInterdit } from '../ressources.js';

let bibliotheques = null;
async function charger() {
  if (!bibliotheques) {
    const [pdfLib, fontkit] = await Promise.all([import('@pdfme/pdf-lib'), import('fontkit')]);
    bibliotheques = { L: pdfLib, fontkit };
  }
  return bibliotheques;
}

/** Police par défaut des documents : DejaVu Sans (licence Bitstream Vera, src/pdf/polices/LICENCE-DejaVu.txt). */
export const POLICE_PAR_DEFAUT = new URL('./polices/DejaVuSans.ttf', import.meta.url);
let policeParDefaut = null;
export const octetsDeLaPoliceParDefaut = () => (policeParDefaut ??= readFileSync(POLICE_PAR_DEFAUT));

/** Nom du fichier joint qui porte les valeurs canoniques. */
export const NOM_DES_VALEURS = 'valeurs.json';

// pdf-lib lit parfois le tampon sous-jacent d'un Uint8Array sans son décalage : un Buffer de Node, découpé dans une
// réserve commune, y serait mal lu. On lui passe toujours une copie.
const copie = (octets) => new Uint8Array(octets);

/**
 * Clés qui portent du JavaScript ou une action, et types d'action (/S) : la même liste fermée que la lecture des
 * octets (src/ressources.js), refaite ici sur les objets que pdf-lib énumère, pour doubler cette lecture (section 16).
 */

/** Arrondi à deux décimales (rectangles de l'inventaire, identiques sur toutes les cibles). */
const arrondi = (x) => Math.round(x * 100) / 100;

/** Sorte d'un champ de formulaire : text, checkbox, radio, dropdown, list, button, signature. */
function sorteDuChamp(L, champ) {
  if (champ instanceof L.PDFTextField) return 'text';
  if (champ instanceof L.PDFCheckBox) return 'checkbox';
  if (champ instanceof L.PDFRadioGroup) return 'radio';
  if (champ instanceof L.PDFDropdown) return 'dropdown';
  if (champ instanceof L.PDFOptionList) return 'list';
  if (champ instanceof L.PDFButton) return 'button';
  if (champ instanceof L.PDFSignature) return 'signature';
  return 'inconnu';
}

/** Actions et JavaScript que pdf-lib trouve dans les objets du document : liste de « /Clé » ou « /S /Type ». */
function actionsEnumerees(L, doc) {
  const trouvees = new Set();
  const examiner = (dict) => {
    for (const [cle, valeur] of dict.entries()) {
      const nom = cle.decodeText();
      if (CLES_ACTIONS.includes(nom)) trouvees.add(`/${nom}`);
      if (nom === 'S' && valeur instanceof L.PDFName && TYPES_D_ACTION.includes(valeur.decodeText())) trouvees.add(`/S /${valeur.decodeText()}`);
    }
  };
  const parcourir = (objet, vus) => {
    if (!objet || vus.has(objet)) return;
    vus.add(objet);
    if (objet instanceof L.PDFDict) { examiner(objet); for (const [, v] of objet.entries()) parcourir(v, vus); } else if (objet instanceof L.PDFArray) { for (let i = 0; i < objet.size(); i += 1) parcourir(objet.get(i), vus); } else if (objet instanceof L.PDFStream) parcourir(objet.dict, vus);
  };
  const vus = new Set();
  for (const [, objet] of doc.context.enumerateIndirectObjects()) parcourir(objet, vus);
  parcourir(doc.catalog, vus);
  return [...trouvees].sort();
}

/**
 * Inventaire d'un gabarit : { pages, champs: [{ name, type, page, rect: [x, y, largeur, hauteur], maxLength?,
 * multiline?, options? }], problemes: [texte], actions: [« /Clé »] }. Les champs suivent l'ordre du formulaire.
 * problemes dit ce qui rend le gabarit inutilisable (chiffré, XFA, champ sans nom, noms en double, illisible) ;
 * actions, ce que l'énumération des objets trouve de JavaScript ou d'actions (l'appelant le compare à la lecture
 * des octets).
 */
export async function inventaire(octets) {
  const { L } = await charger();
  let doc;
  try {
    doc = await L.PDFDocument.load(copie(octets), { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: true });
  } catch (e) {
    return { pages: 0, champs: [], problemes: [`PDF illisible par la bibliothèque PDF : ${e.message}`], actions: [] };
  }
  const problemes = [];
  if (doc.isEncrypted) problemes.push('le gabarit est chiffré : déposez-le sans mot de passe ni restriction');
  const pages = doc.getPages();
  let form;
  try {
    form = doc.getForm();
    if (form.hasXFA()) problemes.push('le gabarit est un formulaire XFA : seul un PDF à champs (AcroForm) est admis');
  } catch (e) {
    return { pages: pages.length, champs: [], problemes: [...problemes, `formulaire illisible : ${e.message}`], actions: [] };
  }
  const champs = [];
  const vus = new Set();
  for (const champ of form.getFields()) {
    let nom;
    try { nom = champ.getName(); } catch { nom = ''; }
    const partiel = champ.acroField.getPartialName?.();
    if (!nom || partiel === undefined || partiel === '') { problemes.push('un champ du gabarit n\'a pas de nom'); continue; }
    if (vus.has(nom)) { problemes.push(`deux champs du gabarit s'appellent « ${nom} »`); continue; }
    vus.add(nom);
    const type = sorteDuChamp(L, champ);
    const widgets = champ.acroField.getWidgets();
    const premier = widgets[0];
    let page = 0;
    let rect = [0, 0, 0, 0];
    if (premier) {
      const r = premier.getRectangle();
      rect = [arrondi(r.x), arrondi(r.y), arrondi(r.width), arrondi(r.height)];
      const ref = premier.P();
      page = pages.findIndex((p) => p.ref === ref) + 1;
      if (page === 0) page = pages.findIndex((p) => p.node.Annots()?.asArray().some((a) => doc.context.lookup(a) === premier.dict)) + 1;
    }
    const sortie = { name: nom, type, page, rect };
    if (type === 'text') {
      const max = champ.getMaxLength();
      if (max !== undefined) sortie.maxLength = max;
      if (champ.isMultiline()) sortie.multiline = true;
    }
    if (type === 'radio' || type === 'dropdown' || type === 'list') sortie.options = champ.getOptions();
    champs.push(sortie);
  }
  return { pages: pages.length, champs, problemes, actions: actionsEnumerees(L, doc) };
}

/** Générateur pseudo-aléatoire déterministe (xorshift32) : les suffixes de police de pdf-lib en dépendent. */
function aleaDeterministe(graine) {
  let x = createHash('sha256').update(String(graine)).digest().readUInt32BE(0) || 1;
  return () => {
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    return x / 0x100000000;
  };
}

/** Fins de ligne : jamais dessinées (une ligne de plus dans un champ multiligne, une espace dans un champ d'une ligne). */
const FINS_DE_LIGNE = new Set(['\r', '\n', '\u2028', '\u2029']);

/** Un caractère tel qu'un message le cite : « ç », ou U+0009 pour un blanc ou un caractère invisible. */
export const caractereCite = (c) => (/[\s\p{C}]/u.test(c) ? `U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}` : `« ${c} »`);

/** Fonction qui dit si la police embarquée a un glyphe pour un point de code (table cmap, glyphe non nul). */
function glyphes(police) {
  const fk = police.embedder?.font;
  if (typeof fk?.hasGlyphForCodePoint === 'function') return (cp) => fk.hasGlyphForCodePoint(cp);
  const jeu = new Set(police.getCharacterSet());
  return (cp) => jeu.has(cp);
}

/** Caractères de `texte` (hors fins de ligne) que la police ne dessine pas, sans doublon, dans l'ordre du texte. */
const manquantsDans = (dessine, texte) => [...new Set([...texte])].filter((c) => !FINS_DE_LIGNE.has(c) && !dessine(c.codePointAt(0)));

/**
 * Lève l'erreur de rendu commune aux deux moteurs (PDFBox refuse un caractère sans glyphe, pdf-lib dessinerait .notdef
 * sans rien dire) : « la police du document ne dessine pas « ç » (champ « reference ») ».
 */
function exigerGlyphes(dessine, texte, ou) {
  const [manquant] = manquantsDans(dessine, texte);
  if (manquant) throw new Error(`la police du document ne dessine pas ${caractereCite(manquant)} (${ou})`);
}

/** Police d'un document embarquée : refus si sa licence l'interdit ; entière si elle interdit le sous-ensemble. */
async function embarquerLaPolice(doc, octets) {
  const interdit = interditDEmbarquer(octets);
  if (interdit) throw new Error(`la police du document ne peut pas être embarquée : ${interdit}`);
  return doc.embedFont(copie(octets), { subset: !sousEnsembleInterdit(octets) });
}

/**
 * Remplit un gabarit. spec : { gabarit (octets), police (octets TrueType ou OpenType), champs: [{ name, type, valeur }],
 * images: { nom du champ → octets PNG ou JPEG }, mention (texte dessiné sur chaque page, ou null), valeurs (texte JSON
 * joint sous valeurs.json), instant (ISO, dates du document), graine (texte qui fixe l'aléa) }.
 * - text : valeur texte (vide si null) ; checkbox : coché si vrai ; radio, dropdown, list : option choisie (aucune si
 *   null) ; button : l'image de `images`, s'il y en a une ;
 * - l'apparence des champs est écrite dans la police reçue, embarquée en sous-ensemble (entière si sa licence interdit
 *   le sous-ensemble), puis chaque champ est marqué en lecture seule ; le PDF n'est pas aplati (décision 17).
 * Rend les octets du PDF. Lève une erreur si une valeur ne peut pas être écrite (option absente, longueur maximale
 * dépassée, image illisible, caractère d'un texte, d'une option ou de la mention que la police ne dessine pas, police
 * dont la licence interdit l'embarquement) : le rendu échoue, avec les mêmes messages que spring-react.
 */
export async function remplir(spec) {
  const { L, fontkit } = await charger();
  const hasard = Math.random;
  Math.random = aleaDeterministe(spec.graine ?? spec.valeurs ?? '');
  try {
    const doc = await L.PDFDocument.load(copie(spec.gabarit), { updateMetadata: false });
    doc.registerFontkit(fontkit);
    const police = await embarquerLaPolice(doc, spec.police);
    const dessine = glyphes(police);
    const form = doc.getForm();
    for (const { name, type, valeur } of spec.champs) {
      const champ = form.getField(name);
      const ou = `champ « ${name} »`;
      if (type === 'text') {
        const texte = valeur === null || valeur === undefined ? '' : String(valeur);
        exigerGlyphes(dessine, texte, ou);
        champ.setText(texte);
      }
      else if (type === 'checkbox') { if (valeur === true) champ.check(); else champ.uncheck(); } else if (type === 'radio' || type === 'dropdown' || type === 'list') {
        // Une liste montre toutes ses options, une liste déroulante l'option choisie : leurs textes sont dessinés.
        if (type === 'list') for (const option of champ.getOptions()) exigerGlyphes(dessine, option, ou);
        if (type === 'dropdown' && valeur !== null && valeur !== undefined) exigerGlyphes(dessine, String(valeur), ou);
        if (valeur === null || valeur === undefined) champ.clear();
        else if (!champ.getOptions().includes(String(valeur))) throw new Error(`le champ « ${name} » n'a pas d'option « ${valeur} »`);
        else champ.select(String(valeur));
      } else if (type === 'button') {
        const octets = spec.images?.[name];
        if (octets) {
          const o = copie(octets);
          const estPng = o[0] === 0x89 && o[1] === 0x50;
          const image = estPng ? await doc.embedPng(o) : await doc.embedJpg(o);
          champ.setImage(image);
        }
      }
    }
    form.updateFieldAppearances(police);
    for (const champ of form.getFields()) champ.enableReadOnly();
    if (spec.mention) {
      exigerGlyphes(dessine, spec.mention, `mention « ${spec.mention} »`);
      for (const page of doc.getPages()) {
        const { width } = page.getSize();
        const taille = 9;
        const largeur = police.widthOfTextAtSize(spec.mention, taille);
        page.drawText(spec.mention, { x: Math.max(8, (width - largeur) / 2), y: 12, size: taille, font: police, color: L.rgb(0.6, 0.1, 0.1) });
      }
    }
    const instant = spec.instant ? new Date(spec.instant) : new Date(0);
    doc.setProducer('defar');
    doc.setCreator('defar');
    doc.setCreationDate(instant);
    doc.setModificationDate(instant);
    await doc.attach(new TextEncoder().encode(spec.valeurs ?? '{}'), NOM_DES_VALEURS, {
      mimeType: 'application/json', description: 'Valeurs canoniques du document (defar-document-valeurs/1)', creationDate: instant, modificationDate: instant,
    });
    return await doc.save({ useObjectStreams: false, updateFieldAppearances: false });
  } finally {
    Math.random = hasard;
  }
}

/**
 * Essai d'une police pour les documents (docs/conception-documents.md, décision 10) : elle est embarquée dans un
 * document vide, comme au rendu. Rend { manquants } : les caractères de `texte` (hors fins de ligne) qu'elle ne dessine
 * pas, blancs compris (une espace insécable manquante ferait échouer le rendu). Lève une erreur si la bibliothèque ne
 * sait pas la lire.
 */
export async function essaiDePolice(octets, texte = '') {
  const { L, fontkit } = await charger();
  const doc = await L.PDFDocument.create();
  doc.registerFontkit(fontkit);
  const police = await doc.embedFont(copie(octets), { subset: true });
  return { manquants: manquantsDans(glyphes(police), texte) };
}

/** Texte des valeurs canoniques jointes à un PDF (valeurs.json), ou null s'il n'en porte pas. */
export async function valeursJointes(octets) {
  const { L } = await charger();
  const doc = await L.PDFDocument.load(copie(octets), { ignoreEncryption: true, updateMetadata: false });
  const noms = doc.catalog.lookupMaybe(L.PDFName.of('Names'), L.PDFDict);
  const fichiers = noms?.lookupMaybe(L.PDFName.of('EmbeddedFiles'), L.PDFDict);
  const liste = fichiers?.lookupMaybe(L.PDFName.of('Names'), L.PDFArray);
  if (!liste) return null;
  for (let i = 0; i + 1 < liste.size(); i += 2) {
    const nom = liste.lookup(i);
    if (!(nom instanceof L.PDFString || nom instanceof L.PDFHexString) || nom.decodeText() !== NOM_DES_VALEURS) continue;
    const spec = liste.lookup(i + 1, L.PDFDict);
    const flux = spec.lookup(L.PDFName.of('EF'), L.PDFDict).lookup(L.PDFName.of('F'));
    const brut = flux instanceof L.PDFRawStream ? L.decodePDFRawStream(flux).decode() : flux.getContents();
    return new TextDecoder().decode(brut);
  }
  return null;
}

/** Valeurs des champs d'un PDF rempli, relues par pdf-lib : { nom → texte, booléen, option ou null }. */
export async function champsRemplis(octets) {
  const { L } = await charger();
  const doc = await L.PDFDocument.load(copie(octets), { updateMetadata: false });
  const sortie = {};
  for (const champ of doc.getForm().getFields()) {
    const type = sorteDuChamp(L, champ);
    let valeur = null;
    if (type === 'text') valeur = champ.getText() ?? null;
    else if (type === 'checkbox') valeur = champ.isChecked();
    else if (type === 'radio') valeur = champ.getSelected() ?? null;
    else if (type === 'dropdown' || type === 'list') valeur = champ.getSelected()[0] ?? null;
    sortie[champ.getName()] = { valeur, lectureSeule: champ.isReadOnly() };
  }
  return sortie;
}

/**
 * Ce que l'inventaire ne dit pas et qui sert à lire un formulaire à l'écran : le cadre de chaque page
 * ([x, y, largeur, hauteur], dans le repère des `rect` de l'inventaire), l'intitulé que l'auteur du PDF a donné à un
 * champ (son infobulle) et les champs qu'il a rendus obligatoires.
 */
export async function planDuFormulaire(octets) {
  const { L } = await charger();
  const doc = await L.PDFDocument.load(copie(octets), { ignoreEncryption: true, updateMetadata: false });
  const cadres = doc.getPages().map((p) => { const r = p.getMediaBox(); return [r.x, r.y, r.width, r.height].map(arrondi); });
  const intitules = {};
  const obligatoires = [];
  for (const champ of doc.getForm().getFields()) {
    const tu = champ.acroField.dict.lookup(L.PDFName.of('TU'));
    const texte = tu instanceof L.PDFString || tu instanceof L.PDFHexString ? tu.decodeText().trim() : '';
    if (texte) intitules[champ.getName()] = texte;
    if (champ.isRequired()) obligatoires.push(champ.getName());
  }
  return { cadres, intitules, obligatoires };
}

/**
 * Crée un gabarit fictif (tests, projet d'épreuve, vecteurs : scripts/gabarits-d-essai.mjs). description : { titre,
 * pages: [{ lignes: [{ libelle, champ | champs: { name, type, options?, multiline?, maxLength?, largeur?, hauteur?, x? } }] }] } ; champs met
 * plusieurs champs côte à côte sur une ligne (x : place de chacun), pour les lignes répétées ;
 * rend les octets, déterministes (dates fixes, aucun aléa).
 */
export async function creerGabarit(description) {
  const { L } = await charger();
  const hasard = Math.random;
  Math.random = aleaDeterministe(JSON.stringify(description));
  try {
    const doc = await L.PDFDocument.create({ updateMetadata: false });
    const helvetica = await doc.embedFont(L.StandardFonts.Helvetica);
    const form = doc.getForm();
    const poser = (page, champ, { gauche, y, hauteur }) => {
      const cadre = { x: gauche, y, width: champ.largeur ?? (champ.type === 'checkbox' ? 14 : 300), height: champ.type === 'checkbox' ? 14 : hauteur };
      if (champ.type === 'text') {
        const f = form.createTextField(champ.name);
        if (champ.multiline) f.enableMultiline();
        if (champ.maxLength) f.setMaxLength(champ.maxLength);
        f.addToPage(page, cadre);
      } else if (champ.type === 'checkbox') form.createCheckBox(champ.name).addToPage(page, cadre);
      else if (champ.type === 'dropdown') {
        const f = form.createDropdown(champ.name);
        f.addOptions(champ.options);
        f.addToPage(page, cadre);
      } else if (champ.type === 'list') {
        const f = form.createOptionList(champ.name);
        f.addOptions(champ.options);
        f.addToPage(page, { ...cadre, height: 40 });
      } else if (champ.type === 'radio') {
        const f = form.createRadioGroup(champ.name);
        champ.options.forEach((o, i) => f.addOptionToPage(o, page, { x: gauche + i * 70, y, width: 14, height: 14 }));
      } else if (champ.type === 'button') form.createButton(champ.name).addToPage('', page, cadre);
    };
    for (const [p, contenu] of (description.pages ?? []).entries()) {
      const page = doc.addPage([595, 842]);
      if (p === 0 && description.titre) page.drawText(description.titre, { x: 50, y: 800, size: 14, font: helvetica });
      let y = 760;
      for (const { libelle, champ: seul, champs = [seul] } of contenu.lignes ?? []) {
        const hauteurDe = (champ) => champ.hauteur ?? (champ.multiline ? 50 : champ.type === 'button' ? 40 : 18);
        const hauteurDeLigne = Math.max(...champs.map(hauteurDe));
        y -= hauteurDeLigne;
        if (libelle) page.drawText(libelle, { x: 50, y: y + hauteurDeLigne - 12, size: 9, font: helvetica });
        for (const champ of champs) poser(page, champ, { gauche: champ.x ?? 210, y, hauteur: hauteurDe(champ) });
        y -= 10;
      }
    }
    const instant = new Date('2027-01-01T00:00:00Z');
    doc.setProducer('defar (gabarit fictif)');
    doc.setCreator('defar');
    doc.setCreationDate(instant);
    doc.setModificationDate(instant);
    if (description.titre) doc.setTitle(description.titre);
    return await doc.save({ useObjectStreams: false });
  } finally {
    Math.random = hasard;
  }
}
