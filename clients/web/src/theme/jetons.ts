// Jetons des applications fabriquées (docs/design/systeme-applications/tokens.json, maquette UX-RT).
// Une seule source pour le client : ces valeurs deviennent les variables CSS --df-* et les jetons d'Ant
// Design. Un test compare ce fichier au système de design.
import type { ThemeConfig } from 'antd';
import type { ThemeDOrganisation } from '../api/types';
import { theme as algorithmes } from 'antd';

export type Theme = 'clair' | 'sombre';
export type Densite = 'compacte' | 'confortable';

const CLAIR = {
  fond: '#F6F7F9', panneau: '#FFFFFF', eleve: '#FFFFFF', survol: '#F1F3F5', enfonce: '#E9ECEF',
  texte: '#1A1D23', texteDiscret: '#5B6270', texteDesactive: '#8E95A2',
  bordure: '#E3E6EA', bordureChamp: '#868E9B', focus: '#2563EB',
  succes: '#16752F', succesDoux: '#E8F5EC', attention: '#8A5A00', attentionDoux: '#FDF3DC',
  erreur: '#C42B1C', erreurDoux: '#FDECEA', info: '#0B5CAD', infoDoux: '#E6F0FA',
  neutre: '#5B6270', neutreDoux: '#EEF0F3',
  ombre: '0 8px 24px rgba(16,24,40,.12), 0 2px 6px rgba(16,24,40,.08)',
  ombreMenu: '0 6px 16px rgba(16,24,40,.12)', voile: 'rgba(16,24,40,.32)',
};

export const COULEURS: Record<Theme, typeof CLAIR> = {
  clair: CLAIR,
  sombre: {
    fond: '#0F1115', panneau: '#16181D', eleve: '#1C1F25', survol: '#1F2228', enfonce: '#262A31',
    texte: '#E7E9EC', texteDiscret: '#A2A9B4', texteDesactive: '#6E7581',
    bordure: '#2A2E35', bordureChamp: '#737B88', focus: '#7AA7FF',
    succes: '#5CC27A', succesDoux: '#15271B', attention: '#E5B454', attentionDoux: '#2B2312',
    erreur: '#F2837A', erreurDoux: '#2E1715', info: '#7DB4F0', infoDoux: '#142235',
    neutre: '#A2A9B4', neutreDoux: '#23262C',
    ombre: '0 12px 32px rgba(0,0,0,.55), 0 2px 8px rgba(0,0,0,.4)',
    ombreMenu: '0 8px 20px rgba(0,0,0,.5)', voile: 'rgba(0,0,0,.6)',
  },
};

/** Barre du mode essai : la même dans les deux thèmes, pour qu'elle ne passe jamais pour l'application. */
export const ESSAI = { fond: '#2B2B2B', fondRaye: '#343434', texte: '#F5E9C8', titre: '#FFD666', filet: '#E0A800' };
/** Fond posé sous le logo du projet, dans les deux thèmes : un logo sombre reste lisible. */
export const PAPIER = '#FFFFFF';
/** Couleurs des séries d'un graphique ou d'un calendrier, dans l'ordre. */
export const GRAPHIQUE = ['#2563EB', '#F47230', '#00B894', '#F2A600', '#EE7FAC', '#008A17'];
export const DENSITES: Record<Densite, { ligne: number; police: number; controle: number; cellule: number }> = {
  compacte: { ligne: 32, police: 13, controle: 28, cellule: 6 },
  confortable: { ligne: 44, police: 14, controle: 32, cellule: 11 },
};
export const RAYONS = { petit: 4, moyen: 6, grand: 10 };
export const MOUVEMENT = { court: 100, moyen: 180, long: 240, courbe: 'cubic-bezier(.2,.8,.2,1)' };
/** Police par défaut : Inter, embarquée et servie par le client ; la police du projet passe devant. */
export const POLICE = "'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
export const ACCENT_PAR_DEFAUT = '#1F4E79';
export const HAUTEUR_DE_L_ENTETE = 48;

// ---------------------------------------------------------------- couleurs

type Canaux = [number, number, number];

function canaux(couleur: string): Canaux {
  const hex = couleur.length === 4 ? couleur.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3') : couleur;
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Canaux;
}
const ecrire = (c: Canaux): string => `#${c.map((x) => Math.round(Math.min(Math.max(x, 0), 255)).toString(16).padStart(2, '0')).join('')}`.toUpperCase();

/** Mélange de deux couleurs : `part` de la première, le reste de la seconde. */
export function melanger(a: string, b: string, part: number): string {
  const [x, y] = [canaux(a), canaux(b)];
  return ecrire(x.map((c, i) => c * part + y[i]! * (1 - part)) as Canaux);
}

function luminance(couleur: string): number {
  const [r, v, b] = canaux(couleur).map((c) => {
    const x = c / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  }) as Canaux;
  return 0.2126 * r + 0.7152 * v + 0.0722 * b;
}

/** Contraste WCAG entre deux couleurs hexadécimales (1 à 21). */
export function contraste(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export interface Accent {
  /** Texte, lien, bouton principal. */
  accent: string;
  /** Fond d'un élément choisi. */
  doux: string;
  /** Texte posé sur l'accent. */
  sur: string;
}

// ---------------------------------------------------------------- thème d'organisation

/** Jeton servi par /api/meta/public (theme) → jeton du client. Même table que src/themes.js, comparée par un test. */
export const JETONS_D_ORGANISATION: Record<string, keyof typeof CLAIR> = {
  background: 'fond', panel: 'panneau', raised: 'eleve', hover: 'survol', sunken: 'enfonce',
  text: 'texte', textMuted: 'texteDiscret', textDisabled: 'texteDesactive',
  border: 'bordure', fieldBorder: 'bordureChamp', focus: 'focus',
  success: 'succes', successSoft: 'succesDoux', warning: 'attention', warningSoft: 'attentionDoux',
  error: 'erreur', errorSoft: 'erreurDoux', info: 'info', infoSoft: 'infoDoux', neutral: 'neutre', neutralSoft: 'neutreDoux',
};
const HEXADECIMAL = /^#[0-9a-f]{6}$/i;
const couleurServie = (v: unknown): string | null => (typeof v === 'string' && HEXADECIMAL.test(v) ? v : null);

/** Surfaces et couleurs d'état : celles du thème standard, remplacées une à une par celles de l'organisation. */
export function couleursDuTheme(theme: Theme, organisation?: ThemeDOrganisation | null): typeof CLAIR {
  const propres = organisation?.[theme === 'clair' ? 'light' : 'dark'];
  if (!propres) return COULEURS[theme];
  const sortie = { ...COULEURS[theme] };
  for (const [jeton, nom] of Object.entries(JETONS_D_ORGANISATION)) sortie[nom] = couleurServie(propres[jeton]) ?? sortie[nom];
  return sortie;
}

/** Accent appliqué : la marque de l'organisation si son thème en fixe une, sinon la couleur du projet. */
function accentApplique(theme: Theme, couleur: string, organisation?: ThemeDOrganisation | null): Accent {
  const s = couleursDuTheme(theme, organisation);
  const marque = couleurServie(organisation?.light?.accent);
  if (!marque) return accentDuTheme(couleur, theme, s);
  const propres = organisation?.[theme === 'clair' ? 'light' : 'dark'];
  const accent = couleurServie(propres?.accent);
  if (!accent) return accentDuTheme(marque, theme, s);
  const calcule = accentDuTheme(accent, theme, s);
  return { accent, doux: couleurServie(propres?.accentSoft) ?? calcule.doux, sur: couleurServie(propres?.onAccent) ?? calcule.sur };
}

const MINIMUM = 4.5;

/**
 * Accent d'un thème, tiré de la couleur principale du projet. En clair, elle est gardée si elle se lit sur
 * toutes les surfaces, sinon assombrie juste assez ; en sombre, elle est éclaircie. Le contraste d'au
 * moins 4,5:1 est tenu quelle que soit la couleur déclarée.
 */
export function accentDuTheme(couleur: string, theme: Theme, s: typeof CLAIR = COULEURS[theme]): Accent {
  const vers = theme === 'clair' ? '#000000' : '#FFFFFF';
  // En sombre, un cran de plus que le minimum : un accent à peine lisible fatigue sur fond noir.
  const minimum = theme === 'clair' ? MINIMUM : 7;
  for (let part = 1; part >= 0; part -= 0.02) {
    const accent = melanger(couleur, vers, part);
    const doux = melanger(accent, s.panneau, theme === 'clair' ? 0.1 : 0.16);
    const sur = theme === 'clair' ? '#FFFFFF' : melanger(couleur, '#06080C', 0.12);
    const surfaces = [s.fond, s.panneau, s.eleve, s.survol, sur];
    if (surfaces.every((x) => contraste(accent, x) >= minimum) && contraste(accent, doux) >= MINIMUM) return { accent, doux, sur };
  }
  return { accent: s.texte, doux: s.enfonce, sur: s.panneau };
}

// ---------------------------------------------------------------- projections

const tirets = (nom: string): string => nom.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

/** Variables CSS --df-* d'un thème, d'un accent et d'une densité. */
export function variablesCss(theme: Theme, couleur: string, densite: Densite, organisation?: ThemeDOrganisation | null): Record<string, string> {
  const v: Record<string, string> = {};
  for (const [nom, valeur] of Object.entries(couleursDuTheme(theme, organisation))) v[`--df-${tirets(nom)}`] = valeur;
  for (const [nom, valeur] of Object.entries(ESSAI)) v[`--df-essai-${tirets(nom)}`] = valeur;
  GRAPHIQUE.forEach((valeur, i) => { v[`--df-graphique-${i + 1}`] = valeur; });
  const a = accentApplique(theme, couleur, organisation);
  const d = DENSITES[densite];
  return {
    ...v,
    '--df-papier': PAPIER,
    // Filet décoratif de l'organisation, en haut de la coquille : jamais un état ni du texte.
    '--df-filet': couleurServie(organisation?.band) ?? 'transparent',
    '--df-accent': a.accent,
    '--df-accent-doux': a.doux,
    '--df-sur-accent': a.sur,
    '--df-ligne': `${d.ligne}px`,
    '--df-taille': `${d.police}px`,
    '--df-cellule': `${d.cellule}px`,
    '--df-court': `${MOUVEMENT.court}ms`,
    '--df-moyen': `${MOUVEMENT.moyen}ms`,
    '--df-long': `${MOUVEMENT.long}ms`,
    '--df-courbe': MOUVEMENT.courbe,
  };
}

/** Projection vers Ant Design : un seul ConfigProvider, aucun composant enveloppé. */
export function themeAntd(theme: Theme, couleur: string, densite: Densite, police: string, organisation?: ThemeDOrganisation | null): ThemeConfig {
  const s = couleursDuTheme(theme, organisation);
  const d = DENSITES[densite];
  const a = accentApplique(theme, couleur, organisation);
  const compacte = densite === 'compacte';
  return {
    // La densité passe par les hauteurs et les marges, pas par compactAlgorithm, qui réduirait aussi le texte.
    algorithm: theme === 'sombre' ? algorithmes.darkAlgorithm : algorithmes.defaultAlgorithm,
    token: {
      colorPrimary: a.accent, colorLink: a.accent, colorLinkHover: a.accent, colorInfo: s.info, colorSuccess: s.succes, colorWarning: s.attention, colorError: s.erreur,
      // Fonds et contours dérivés : ceux des jetons. L'algorithme d'Ant Design tire des gris d'une couleur foncée.
      colorPrimaryBg: a.doux, colorPrimaryBgHover: a.doux, colorPrimaryBorder: melanger(a.accent, s.panneau, 0.4),
      colorSuccessBg: s.succesDoux, colorSuccessBorder: melanger(s.succes, s.panneau, 0.35), colorWarningBg: s.attentionDoux, colorWarningBorder: melanger(s.attention, s.panneau, 0.35),
      // Survolé, un bouton rouge s'assombrit : la teinte éclaircie d'Ant Design n'a plus assez de contraste sous un texte blanc.
      colorErrorHover: melanger(s.erreur, s.texte, 0.88),
      colorErrorBg: s.erreurDoux, colorErrorBorder: melanger(s.erreur, s.panneau, 0.35), colorInfoBg: s.infoDoux, colorInfoBorder: melanger(s.info, s.panneau, 0.35),
      colorBgLayout: s.fond, colorBgContainer: s.panneau, colorBgElevated: s.eleve, colorBgMask: s.voile,
      colorText: s.texte, colorTextSecondary: s.texteDiscret, colorTextTertiary: s.texteDiscret, colorTextQuaternary: s.texteDesactive,
      colorTextDescription: s.texteDiscret, colorTextPlaceholder: s.texteDiscret, colorTextDisabled: s.texteDesactive, colorTextLightSolid: theme === 'clair' ? '#FFFFFF' : a.sur,
      colorBorder: s.bordureChamp, colorBorderSecondary: s.bordure, colorSplit: s.bordure,
      controlItemBgHover: s.survol, controlItemBgActive: a.doux,
      fontFamily: police, fontSize: d.police, fontSizeSM: 12,
      borderRadius: RAYONS.moyen, borderRadiusSM: RAYONS.petit, borderRadiusLG: RAYONS.grand,
      controlHeight: d.controle, controlHeightSM: d.controle - 4,
      padding: compacte ? 12 : 16, paddingSM: compacte ? 8 : 12,
      motionDurationFast: `${MOUVEMENT.court / 1000}s`, motionDurationMid: `${MOUVEMENT.moyen / 1000}s`, motionDurationSlow: `${MOUVEMENT.long / 1000}s`,
      boxShadowSecondary: s.ombreMenu,
    },
    components: {
      Layout: { headerBg: s.panneau, siderBg: s.panneau, lightSiderBg: s.panneau, bodyBg: s.fond, headerHeight: HAUTEUR_DE_L_ENTETE, headerPadding: '0 16px' },
      Menu: {
        itemBg: 'transparent', itemHeight: compacte ? 30 : 36, itemMarginBlock: 1, itemBorderRadius: RAYONS.moyen, groupTitleFontSize: 12, groupTitleColor: s.texteDiscret,
        itemSelectedBg: a.doux, itemSelectedColor: a.accent, itemActiveBg: a.doux, itemHoverBg: s.survol, iconSize: 15, collapsedIconSize: 16,
      },
      Table: {
        headerBg: s.panneau, headerColor: s.texteDiscret, headerSplitColor: 'transparent', headerSortActiveBg: s.panneau, headerSortHoverBg: s.survol, bodySortBg: 'transparent',
        rowHoverBg: s.survol, rowSelectedBg: a.doux, rowSelectedHoverBg: a.doux, borderColor: s.bordure, cellPaddingInline: 12, cellPaddingInlineMD: 12, cellPaddingBlock: d.cellule, cellPaddingBlockMD: d.cellule, cellPaddingBlockSM: d.cellule,
      },
      Tabs: { horizontalItemPadding: '8px 2px', horizontalItemGutter: 20, titleFontSize: d.police },
      Tag: { defaultBg: s.neutreDoux, defaultColor: s.texteDiscret },
      Button: { primaryShadow: 'none', defaultShadow: 'none', dangerShadow: 'none', primaryColor: a.sur, dangerColor: theme === 'clair' ? '#FFFFFF' : s.erreurDoux },
    },
  };
}
