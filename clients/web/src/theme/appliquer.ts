// Pose le thème choisi sur la page : variables --df-* pour les feuilles de style, jetons pour Ant Design.
import { useLayoutEffect, useMemo } from 'react';
import type { ThemeConfig } from 'antd';
import { useApparence, useThemeEffectif } from './apparence';
import { themeAntd, variablesCss } from './jetons';

export function useThemeApplique(couleur: string, police: string): ThemeConfig {
  const { densite } = useApparence();
  const themeEffectif = useThemeEffectif();
  // Avant le premier affichage : les feuilles de style ne lisent que ces variables.
  useLayoutEffect(() => {
    const racine = document.documentElement;
    for (const [nom, valeur] of Object.entries(variablesCss(themeEffectif, couleur, densite))) racine.style.setProperty(nom, valeur);
    racine.style.setProperty('--df-police', police);
    racine.style.colorScheme = themeEffectif === 'sombre' ? 'dark' : 'light';
    racine.dataset.theme = themeEffectif;
    racine.dataset.densite = densite;
  }, [couleur, densite, police, themeEffectif]);
  return useMemo(() => themeAntd(themeEffectif, couleur, densite, police), [couleur, densite, police, themeEffectif]);
}
