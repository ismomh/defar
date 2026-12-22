// Main sur un projet (W5) : une personne à la fois modifie ; les autres lisent et essaient. La première écriture prend la
// main ; elle se rend, ou se libère après un temps sans écriture. Un responsable peut la reprendre : le brouillon reste.
import { Refus } from './registre.js';

export function creerMains({ limites, maintenant = Date.now }) {
  const mains = new Map(); // projet → { id, nom, depuis, vu }
  const courante = (projet) => {
    const m = mains.get(projet);
    if (m && maintenant() - m.vu >= limites.mainInactive) { mains.delete(projet); return null; }
    return m ?? null;
  };
  return {
    lire: (projet) => { const m = courante(projet); return m ? { id: m.id, nom: m.nom, depuis: new Date(m.depuis).toISOString() } : null; },
    /** Prend ou garde la main pour une écriture ; 409 si une autre personne l'a. */
    prendre(projet, personne) {
      const m = courante(projet);
      if (m && m.id !== personne.id) throw new Refus(409, `${m.nom} modifie ce projet en ce moment : vous pouvez le lire et l'essayer`, 'main-prise');
      if (m) m.vu = maintenant(); else mains.set(projet, { id: personne.id, nom: personne.nom, depuis: maintenant(), vu: maintenant() });
      return !m;
    },
    /** Reprise par un responsable, même si quelqu'un l'a ; rend la personne qui l'avait. */
    reprendre(projet, personne) {
      const avant = courante(projet);
      mains.set(projet, { id: personne.id, nom: personne.nom, depuis: maintenant(), vu: maintenant() });
      return avant && avant.id !== personne.id ? avant.id : null;
    },
    rendre(projet, id) { if (courante(projet)?.id === id) mains.delete(projet); },
    rendreTout(id) { for (const [projet, m] of mains) if (m.id === id) mains.delete(projet); },
  };
}
