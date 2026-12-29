// Apparence de l'application, telle que la fiche « Application » la sert.
import type { Fiche } from '../api/types';

/** Thème que l'application aura : celui qu'elle nomme s'il existe, sinon celui par défaut de l'installation. */
export const themeApplique = (f: Fiche): any => { const { theme, themes } = f.apparence; return themes.liste.find((t: any) => t.nom === theme) ?? themes.liste.find((t: any) => t.nom === themes.defaut) ?? null; };
