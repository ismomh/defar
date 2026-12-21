// Jetons sémantiques des applications defar (proposition UX-RT).
// Une seule source : ces valeurs deviennent des variables CSS --df-* et des jetons Ant Design.
// L'accent est la couleur principale du projet (designSystem.primaryColor) ; sa variante sombre
// est calculée par le socle (ici donnée pour les deux projets de démonstration).

export type Theme = 'clair' | 'sombre';
export type Densite = 'compacte' | 'confortable';

export interface Accent {
  nom: string;
  clair: string;        // accent sur fond clair (texte, bouton)
  clairDoux: string;    // fond d'une ligne active, d'un élément choisi
  sombre: string;       // accent sur fond sombre
  sombreDoux: string;
  surSombre: string;    // texte sur un bouton d'accent en thème sombre
}

export const ACCENTS: Record<string, Accent> = {
  bleu: { nom: 'Bleu institutionnel #1F4E79', clair: '#1F4E79', clairDoux: '#E8F0F8', sombre: '#8CB8E3', sombreDoux: '#1C2A3A', surSombre: '#0D1B2A' },
  vert: { nom: 'Vert #1E6B3A', clair: '#1E6B3A', clairDoux: '#E7F3EB', sombre: '#7CC796', sombreDoux: '#18291F', surSombre: '#0B1F12' },
};

// Thème d'organisation : couche fixée à l'installation ou à l'organisation (jamais dans le cœur ni dans le modèle).
// Il remplace des surfaces, la marque et l'accent ; les couleurs métier (succès, attention, erreur, info) restent
// sémantiques et distinctes de la marque. « standard » ne remplace rien.
export interface Organisation {
  cle: string;
  nom: string;
  accent?: Accent;                                   // marque principale ; verrouille l'accent du projet
  marque?: string;                                   // couleur d'appoint décorative (jamais un état, jamais du texte)
  clair?: Partial<Record<keyof typeof SURFACES.clair, string>>;
  sombre?: Partial<Record<keyof typeof SURFACES.clair, string>>;
  note?: string;
}

export const SURFACES = {
  clair: {
    fond: '#F6F7F9',          // fond de l'application
    panneau: '#FFFFFF',       // tableau, fiche, menu latéral
    eleve: '#FFFFFF',         // peek, menus, dialogues (avec ombre)
    survol: '#F1F3F5',        // survol d'une ligne
    enfonce: '#E9ECEF',       // ligne pressée, élément sélectionné neutre
    texte: '#1A1D23',
    texteDiscret: '#5B6270',
    texteDesactive: '#8E95A2',
    bordure: '#E3E6EA',       // séparations
    bordureChamp: '#868E9B',  // contour d'un champ (3:1)
    focus: '#2563EB',
    succes: '#16752F', succesDoux: '#E8F5EC',
    attention: '#8A5A00', attentionDoux: '#FDF3DC',
    erreur: '#C42B1C', erreurDoux: '#FDECEA',
    info: '#0B5CAD', infoDoux: '#E6F0FA',
    neutre: '#5B6270', neutreDoux: '#EEF0F3',
    ombre: '0 8px 24px rgba(16,24,40,.12), 0 2px 6px rgba(16,24,40,.08)',
    ombreMenu: '0 6px 16px rgba(16,24,40,.12)',
  },
  sombre: {
    fond: '#0F1115',
    panneau: '#16181D',
    eleve: '#1C1F25',
    survol: '#1F2228',
    enfonce: '#262A31',
    texte: '#E7E9EC',
    texteDiscret: '#A2A9B4',
    texteDesactive: '#6E7581',
    bordure: '#2A2E35',
    bordureChamp: '#737B88',
    focus: '#7AA7FF',
    succes: '#5CC27A', succesDoux: '#15271B',
    attention: '#E5B454', attentionDoux: '#2B2312',
    erreur: '#F2837A', erreurDoux: '#2E1715',
    info: '#7DB4F0', infoDoux: '#142235',
    neutre: '#A2A9B4', neutreDoux: '#23262C',
    ombre: '0 12px 32px rgba(0,0,0,.55), 0 2px 8px rgba(0,0,0,.4)',
    ombreMenu: '0 8px 20px rgba(0,0,0,.5)',
  },
};


export const ORGANISATIONS: Record<string, Organisation> = {
  standard: { cle: 'standard', nom: 'Standard' },
  // Palette de TRAVAIL, non officielle : proposition UX inspirée de l'identité publique, à remplacer par la charte
  // interne si elle existe. Aucun logo officiel : le logo neutre de l'application est gardé.
  bceao: {
    cle: 'bceao',
    nom: 'BCEAO (palette de travail)',
    accent: { nom: 'Brun #654331', clair: '#654331', clairDoux: '#F5EEE8', sombre: '#D2AE96', sombreDoux: '#2A211C', surSombre: '#1A120D' },
    marque: '#E8AD19',
    clair: {
      fond: '#F7F8FA', panneau: '#FFFFFF', eleve: '#FFFFFF', survol: '#F2F4F7', enfonce: '#EAECF0',
      texte: '#1D2939',
      texteDiscret: '#5F6879',   // #667085 proposé, assombri : 4,33:1 seulement sur le fond doux de la marque
      texteDesactive: '#98A2B3',
      bordure: '#E4E7EC',
      bordureChamp: '#7B8496',   // 3,76:1 sur blanc (la bordure #E4E7EC ne sert qu'aux séparations)
      focus: '#2563EB',          // le focus reste une fonction, pas une couleur de marque (5,17:1)
      succes: '#18794E', succesDoux: '#E7F4EE',
      attention: '#B54708', attentionDoux: '#FDF2E2',   // V3 : orangé, distinct de la marque (#92400E proposé, trop proche du brun)
      erreur: '#B42318', erreurDoux: '#FDECEA',
      info: '#245A80', infoDoux: '#E8F0F7',
      neutre: '#5F6879', neutreDoux: '#F2F4F7',
    },
    note: 'Sombre : surfaces sombres standard, accent brun éclairci (non fourni par la palette de travail).',
  },
};

export function surfaces(theme: Theme, org: Organisation) {
  return { ...SURFACES[theme], ...(org[theme] ?? {}) } as typeof SURFACES.clair;
}

export const ESPACES = [4, 8, 12, 16, 24, 32];
export const RAYONS = { petit: 4, moyen: 6, grand: 10 };
export const MOUVEMENT = { court: 100, moyen: 180, long: 240, courbe: 'cubic-bezier(.2,.8,.2,1)' };

export const DENSITES = {
  compacte: { ligne: 32, police: 13, controle: 28, cellule: 6 },
  confortable: { ligne: 44, police: 14, controle: 32, cellule: 11 },
};

export const POLICE = `'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;

export function variablesCss(theme: Theme, accent: Accent, densite: Densite, org: Organisation = ORGANISATIONS.standard): Record<string, string> {
  const s = surfaces(theme, org);
  const d = DENSITES[densite];
  const v: Record<string, string> = {};
  for (const [k, val] of Object.entries(s)) v[`--df-${k}`] = String(val);
  v['--df-accent'] = theme === 'clair' ? accent.clair : accent.sombre;
  v['--df-accent-doux'] = theme === 'clair' ? accent.clairDoux : accent.sombreDoux;
  v['--df-sur-accent'] = theme === 'clair' ? '#FFFFFF' : accent.surSombre;
  v['--df-marque'] = org.marque ?? 'transparent';
  v['--df-ligne'] = d.ligne + 'px';
  v['--df-police'] = d.police + 'px';
  v['--df-cellule'] = d.cellule + 'px';
  v['--df-court'] = MOUVEMENT.court + 'ms';
  v['--df-moyen'] = MOUVEMENT.moyen + 'ms';
  v['--df-long'] = MOUVEMENT.long + 'ms';
  v['--df-courbe'] = MOUVEMENT.courbe;
  return v;
}

// Projection vers Ant Design 6 : un ConfigProvider, aucun composant enveloppé.
export function themeAntd(theme: Theme, accent: Accent, densite: Densite, algos: { dark: any; compact: any; defaut: any }, org: Organisation = ORGANISATIONS.standard) {
  const s = surfaces(theme, org);
  const d = DENSITES[densite];
  const couleurAccent = theme === 'clair' ? accent.clair : accent.sombre;
  return {
    // La densité passe par les jetons (hauteurs, marges), pas par compactAlgorithm qui réduirait aussi le texte.
    algorithm: theme === 'sombre' ? algos.dark : algos.defaut,
    cssVar: { key: 'df' },
    token: {
      colorPrimary: couleurAccent,
      colorLink: couleurAccent,
      colorInfo: s.info,
      colorSuccess: s.succes,
      colorWarning: s.attention,
      colorError: s.erreur,
      colorBgLayout: s.fond,
      colorBgContainer: s.panneau,
      colorBgElevated: s.eleve,
      colorText: s.texte,
      colorTextSecondary: s.texteDiscret,
      colorTextTertiary: s.texteDiscret,
      colorTextQuaternary: s.texteDesactive,
      colorTextDisabled: s.texteDesactive,
      colorBorder: s.bordureChamp,
      colorBorderSecondary: s.bordure,
      colorSplit: s.bordure,
      controlItemBgHover: s.survol,
      controlItemBgActive: theme === 'clair' ? accent.clairDoux : accent.sombreDoux,
      colorTextLightSolid: theme === 'clair' ? '#FFFFFF' : accent.surSombre,
      fontFamily: POLICE,
      fontSize: d.police,
      borderRadius: RAYONS.moyen,
      borderRadiusSM: RAYONS.petit,
      borderRadiusLG: RAYONS.grand,
      controlHeight: d.controle,
      controlHeightSM: d.controle - 6,
      fontSizeSM: 12,
      padding: densite === 'compacte' ? 12 : 16,
      paddingSM: densite === 'compacte' ? 8 : 12,
      motionDurationFast: '0.1s',
      motionDurationMid: '0.18s',
      motionDurationSlow: '0.24s',
      boxShadowSecondary: s.ombreMenu,
      colorBgMask: theme === 'clair' ? 'rgba(16,24,40,.32)' : 'rgba(0,0,0,.6)',
      wireframe: false,
    },
    components: {
      Layout: { headerBg: s.panneau, siderBg: s.panneau, bodyBg: s.fond, headerHeight: 48, headerPadding: '0 16px' },
      Menu: { itemBg: 'transparent', itemHeight: densite === 'compacte' ? 30 : 36, fontSize: d.police, itemMarginBlock: 1, itemBorderRadius: 6, groupTitleFontSize: 11, itemSelectedBg: theme === 'clair' ? accent.clairDoux : accent.sombreDoux, itemSelectedColor: couleurAccent, iconSize: 15, collapsedIconSize: 16 },
      Table: { headerBg: s.panneau, headerColor: s.texteDiscret, headerSplitColor: 'transparent', rowHoverBg: s.survol, rowSelectedBg: theme === 'clair' ? accent.clairDoux : accent.sombreDoux, rowSelectedHoverBg: theme === 'clair' ? accent.clairDoux : accent.sombreDoux, cellPaddingBlock: d.cellule, cellPaddingBlockSM: d.cellule, cellPaddingInline: 12, borderColor: s.bordure, headerSortActiveBg: s.panneau, headerSortHoverBg: s.survol, bodySortBg: 'transparent' },
      Tabs: { horizontalItemPadding: '8px 2px', horizontalItemGutter: 20, titleFontSize: d.police },
      Drawer: { footerPaddingBlock: 12 },
      Tag: { defaultBg: s.neutreDoux },
      Button: { primaryShadow: 'none', defaultShadow: 'none', dangerShadow: 'none' },
    },
  };
}
