// Vues refaites et ce qu'elles ajoutent au cadre (panneaux, actions de la recherche). Chaque lot ajoute les siennes, et
// leur nom à PAGES_REFAITES (src/studio/refonte.js).
import { inscrireVue } from '../App';
import { inscrirePanneau } from '../cadre/Panneau';
import { inscrireActions } from '../cadre/Palette';
import { aller, route } from '../cadre/route';
import { clientRequetes, CLES } from '../api/requetes';
import type { Index } from '../api/types';
import { fenetre } from './objets/commun';

// ---- Objets gérés (lot S2) ----------------------------------------------------------------------------------------
inscrireVue('objets', () => import('./objets/index'));
const panneaux = () => import('./objets/Panneaux');
inscrirePanneau('entite', () => panneaux().then((m) => ({ default: m.PanneauObjet })), { paresseux: true });
inscrirePanneau('membre', () => panneaux().then((m) => ({ default: m.PanneauMembre })), { paresseux: true });
inscrirePanneau('enumeration', () => panneaux().then((m) => ({ default: m.PanneauListe })), { paresseux: true });
inscrireActions({
  libelle: 'Créer un objet', mots: 'entité nouveau nouvelle', icone: 'plus', ecrit: true,
  faire: () => {
    const r = route.lire();
    const module = r.element?.module ?? clientRequetes.getQueryData<Index>(CLES.index)?.modules[0]?.nom;
    if (!module) { aller('#/modele/application'); return; }
    if (r.vue !== 'objets') aller(`#/modele/objets/${module}`);
    fenetre.poser({ sorte: 'objet', module });
  },
});
