// Studio Web : thème choisi par la personne (menu du compte), gardé dans son navigateur ; sans choix, celui de son
// système. Les feuilles de style ne connaissent que « prefers-color-scheme » : leurs règles sombres sont forcées ou
// éteintes ici, si bien que le studio local et ses feuilles ne changent pas. Chargé sans « defer », avant le dessin.
(() => {
  const CLE = 'defar-theme';
  const systeme = matchMedia('(prefers-color-scheme: dark)');
  let choix = null;
  // La page d'essai a sa propre adresse, donc son propre stockage : le studio lui transmet le choix par l'ancre.
  const recu = location.pathname === '/__essai' ? /[#&]theme=(clair|sombre|auto)/.exec(location.hash)?.[1] : null;
  try { if (recu === 'auto') localStorage.removeItem(CLE); else if (recu) localStorage.setItem(CLE, recu); } catch { /* stockage refusé */ }
  try { choix = localStorage.getItem(CLE); } catch { /* stockage refusé */ }
  const regles = [];
  const sombre = () => (choix ? choix === 'sombre' : systeme.matches);
  function appliquer() {
    for (const feuille of document.styleSheets) {
      let liste;
      try { liste = feuille.cssRules; } catch { continue; } // feuille d'un autre site
      for (const r of liste) if (r instanceof CSSMediaRule && r.media.mediaText.includes('prefers-color-scheme: dark') && !regles.includes(r)) regles.push(r);
    }
    for (const r of regles) r.media.mediaText = !choix ? '(prefers-color-scheme: dark)' : sombre() ? 'all' : 'not all';
    document.documentElement.style.colorScheme = choix ? (sombre() ? 'dark' : 'light') : '';
  }
  appliquer();
  window.defarTheme = {
    sombre,
    choix: () => choix ?? 'auto',
    basculer() {
      choix = sombre() ? 'clair' : 'sombre';
      try { localStorage.setItem(CLE, choix); } catch { /* le choix vaut pour cette page */ }
      appliquer();
    },
  };
})();
