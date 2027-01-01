// L'application à l'essai, vue du studio : la lancer, et au retour proposer d'en faire un scénario.
import { useEffect } from 'react';
import { pluriel } from '../atelier/base';
import { appeler, PROJET_WEB } from '../api/client';
import { message } from '../api/etat';
import { apresLesSaisies, direEchec, statut } from '../api/saisies';
import { ecouterLOnglet } from './demandesEssai';
import { voletOuvert } from './Volet';
import { adresseNouveau } from '../metier/scenarios';

/** Lance l'application à l'essai : sur l'état du brouillon, la dernière saisie comprise. */
export async function essayer() {
  const avant = statut.lire();
  // Dans le studio local, l'onglet s'ouvre pendant le geste, sans quoi le navigateur le bloquerait.
  const onglet = PROJET_WEB ? null : window.open('', '_blank');
  await apresLesSaisies();
  const apres = statut.lire();
  if (apres !== avant && apres?.etat === 'refus') { onglet?.close(); message.poser({ ton: 'attention', titre: 'L\'essai n\'est pas lancé', texte: 'Votre dernière saisie n\'est pas enregistrée. Corrigez-la, ou cliquez encore sur « Essayer » pour partir sans elle.' }); return; }
  message.poser({ ton: 'info', titre: 'Démarrage de l\'essai…' });
  try {
    const r = await appeler('POST', '/api/essayer', { base: location.pathname, ...(voletOuvert.lire() ? { garder: true } : {}) });
    sessionStorage.setItem(ESSAI_LANCE, '1');
    if (PROJET_WEB) { location.assign(`${r.url}#${new URLSearchParams({ theme: window.defarTheme?.choix() ?? 'auto', retour: location.hash })}`); return; }
    if (onglet) { ecouterLOnglet(onglet, r.url); onglet.location.href = r.url; }
    message.poser({ ton: 'succes', titre: 'L\'application est ouverte à l\'essai', texte: 'Elle tourne sur les données d\'essai, dans un autre onglet. Ce que vous y ferez pourra devenir un scénario, dans « Scénarios ».', liens: [{ libelle: 'Ouvrir l\'essai', href: r.url }] });
  } catch (e) { onglet?.close(); direEchec('L\'essai n\'a pas démarré')(e); }
}

const ESSAI_LANCE = 'defar.essai-lance';
/** Au retour de l'essai : ce qu'on vient d'y faire peut devenir un scénario, on le propose une fois, là où l'on revient. */
export function useRetourDEssai() {
  useEffect(() => {
    const voir = async () => {
      if (!sessionStorage.getItem(ESSAI_LANCE) || document.visibilityState === 'hidden') return;
      const e = await appeler<{ gestes: number; module?: string; fonctionnalite?: string }>('GET', '/api/scenarios/essai').catch(() => null);
      if (!e?.gestes || !e.module || !sessionStorage.getItem(ESSAI_LANCE)) return;
      sessionStorage.removeItem(ESSAI_LANCE);
      if (location.hash.startsWith('#/modele/scenarios')) return; // la page le propose déjà
      message.poser({ ton: 'info', titre: `Votre essai compte ${pluriel(e.gestes, 'geste')}`, texte: 'Gardez-le comme scénario : il se rejouera seul après chaque changement.', liens: [{ libelle: 'En faire un scénario', href: `${adresseNouveau(e.module, e.fonctionnalite!)}&essai=1` }] });
    };
    void voir();
    window.addEventListener('focus', voir);
    return () => window.removeEventListener('focus', voir);
  }, []);
}

