// Thèmes d'une organisation (docs/conception-themes-organisation.md) : un fichier defar-themes/1 de l'exploitant, hors
// du modèle. Lecture, choix du thème d'une application et contrôle des contrastes. Fonctions pures ; la lecture et le
// choix sont repris à l'identique par spring-react (defar.socle.modele.Themes, vecteurs tests/vecteurs/themes.json).

export const FORMAT_THEMES = 'defar-themes/1';

/** Jeton d'un thème → nom dans le système de design des applications (docs/design/systeme-applications/tokens.json). */
export const JETONS = {
  background: 'fond', panel: 'panneau', raised: 'eleve', hover: 'survol', sunken: 'enfonce',
  text: 'texte', textMuted: 'texteDiscret', textDisabled: 'texteDesactive',
  border: 'bordure', fieldBorder: 'bordureChamp', focus: 'focus',
  success: 'succes', successSoft: 'succesDoux', warning: 'attention', warningSoft: 'attentionDoux',
  error: 'erreur', errorSoft: 'erreurDoux', info: 'info', infoSoft: 'infoDoux', neutral: 'neutre', neutralSoft: 'neutreDoux',
};
const ACCENTS = ['accent', 'accentSoft', 'onAccent'];
const NOM = /^[a-z][a-z0-9-]{0,39}$/;
const COULEUR = /^#[0-9A-Fa-f]{6}$/;
const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Lit le texte d'un fichier de thèmes. Une seule faute, et aucun thème n'est retenu : une couleur oubliée rendrait un
 * écran illisible sans que personne le voie.
 * @returns {{ defaut: string|null, themes: Record<string, object>, fautes: string[] }}
 */
export function lireThemes(texte) {
  const refus = (...fautes) => ({ defaut: null, themes: {}, fautes });
  let doc;
  try { doc = JSON.parse(texte); } catch { return refus('le fichier n\'est pas du JSON'); }
  if (!estObjet(doc) || doc.format !== FORMAT_THEMES) return refus(`le format attendu est ${FORMAT_THEMES}`);
  if (!estObjet(doc.themes)) return refus('themes manque');
  const fautes = [];
  const inconnues = (objet, admises, ou) => Object.keys(objet).filter((k) => !admises.includes(k)).forEach((k) => fautes.push(`${ou}${k} : clé inconnue`));
  inconnues(doc, ['format', 'default', 'themes'], '');
  for (const [nom, t] of Object.entries(doc.themes)) {
    if (!NOM.test(nom)) fautes.push(`themes.${nom} : un nom s'écrit en minuscules, chiffres et tirets`);
    if (!estObjet(t)) { fautes.push(`themes.${nom} : objet attendu`); continue; }
    inconnues(t, ['label', 'band', 'light', 'dark'], `themes.${nom}.`);
    if (t.label !== undefined && typeof t.label !== 'string') fautes.push(`themes.${nom}.label : texte attendu`);
    if (t.band !== undefined && !(typeof t.band === 'string' && COULEUR.test(t.band))) fautes.push(`themes.${nom}.band : couleur #RRGGBB attendue`);
    for (const mode of ['light', 'dark']) {
      if (t[mode] === undefined) continue;
      if (!estObjet(t[mode])) { fautes.push(`themes.${nom}.${mode} : objet attendu`); continue; }
      inconnues(t[mode], [...ACCENTS, ...Object.keys(JETONS)], `themes.${nom}.${mode}.`);
      for (const [jeton, v] of Object.entries(t[mode])) {
        if ((ACCENTS.includes(jeton) || Object.hasOwn(JETONS, jeton)) && !(typeof v === 'string' && COULEUR.test(v))) fautes.push(`themes.${nom}.${mode}.${jeton} : couleur #RRGGBB attendue`);
      }
      if (t[mode].accent === undefined && ACCENTS.some((a) => t[mode][a] !== undefined)) fautes.push(`themes.${nom}.${mode} : accentSoft et onAccent accompagnent accent`);
    }
    if (estObjet(t.dark) && t.dark.accent !== undefined && !(estObjet(t.light) && t.light.accent !== undefined)) fautes.push(`themes.${nom}.dark.accent : light.accent manque`);
  }
  if (doc.default !== undefined && !(typeof doc.default === 'string' && Object.hasOwn(doc.themes, doc.default))) fautes.push('default : ce thème n\'est pas dans le fichier');
  return fautes.length ? refus(...fautes) : { defaut: doc.default ?? null, themes: doc.themes, fautes: [] };
}

/**
 * Thème d'une application. `themes` : rendu de lireThemes, ou null sans fichier ; `demande` : designSystem.theme du
 * modèle. Jamais d'échec : à défaut, le thème par défaut de l'organisation, puis le thème standard (theme: null).
 * @returns {{ theme: object|null, remarque: string|null }} theme : { name, band?, light?, dark? }, tel que servi
 */
export function choisirTheme(themes, demande) {
  if (themes?.fautes.length) return { theme: null, remarque: `fichier de thèmes refusé, thème standard appliqué : ${themes.fautes.join(' ; ')}` };
  const servi = (nom) => {
    const { label: _libelle, ...valeurs } = themes.themes[nom];
    return { name: nom, ...valeurs };
  };
  if (demande && themes && Object.hasOwn(themes.themes, demande)) return { theme: servi(demande), remarque: null };
  const theme = themes?.defaut ? servi(themes.defaut) : null;
  if (!demande) return { theme, remarque: null };
  const applique = theme ? `thème par défaut « ${theme.name} » appliqué` : 'thème standard appliqué';
  return { theme, remarque: themes ? `le thème « ${demande} » demandé par l'application n'est pas dans le fichier de thèmes : ${applique}` : `le thème « ${demande} » demandé par l'application n'est pas fourni par l'installation : ${applique}` };
}

function luminance(couleur) {
  const [r, v, b] = [1, 3, 5].map((i) => parseInt(couleur.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * v + 0.0722 * b;
}

export function contraste(a, b) {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/**
 * Contrastes WCAG 2.2 AA d'un thème, complété par les jetons standard (`standard` : color de tokens.json) : 4,5:1 pour
 * un texte, 3:1 pour un contour de champ et le focus. Rend une phrase par couple qui ne les tient pas.
 */
export function fautesDeContraste(theme, standard) {
  const fautes = [];
  for (const [mode, cle, nom] of [['light', 'clair', 'clair'], ['dark', 'sombre', 'sombre']]) {
    const s = Object.fromEntries(Object.entries(JETONS).map(([jeton, fr]) => [jeton, theme[mode]?.[jeton] ?? standard[cle][fr]]));
    const { accent, accentSoft, onAccent } = theme[mode] ?? {};
    const exiger = (devant, fond, minimum, quoi) => {
      if (!devant || !fond) return;
      const c = contraste(devant, fond);
      if (c < minimum) fautes.push(`${nom} : ${quoi} (${devant} sur ${fond}) à ${c.toFixed(2).replace('.', ',')}:1, au moins ${String(minimum).replace('.', ',')}:1 attendu`);
    };
    for (const f of ['background', 'panel', 'raised', 'hover', 'sunken']) {
      exiger(s.text, s[f], 4.5, `text sur ${f}`);
      exiger(s.textMuted, s[f], 4.5, `textMuted sur ${f}`);
    }
    for (const f of ['background', 'panel', 'raised', 'hover']) exiger(accent, s[f], 4.5, `accent sur ${f}`);
    exiger(accent, accentSoft, 4.5, 'accent sur accentSoft');
    exiger(s.textMuted, accentSoft, 4.5, 'textMuted sur accentSoft');
    exiger(onAccent, accent, 4.5, 'onAccent sur accent');
    for (const ton of ['success', 'warning', 'error', 'info', 'neutral']) {
      exiger(s[ton], s[`${ton}Soft`], 4.5, `${ton} sur ${ton}Soft`);
      exiger(s[ton], s.panel, 4.5, `${ton} sur panel`);
    }
    for (const f of ['background', 'panel', 'raised']) {
      exiger(s.fieldBorder, s[f], 3, `fieldBorder sur ${f}`);
      exiger(s.focus, s[f], 3, `focus sur ${f}`);
    }
  }
  return fautes;
}
