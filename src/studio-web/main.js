// Main sur un projet (W5) : une personne à la fois modifie ; les autres lisent et essaient. La première écriture prend la
// main ; elle se rend, ou se libère après un temps sans écriture. Un responsable peut la reprendre : le brouillon reste.
import { Refus } from './registre.js';

/**
 * `surChangement(projet, { cause, main, de })` : la main a changé. `cause` : prise, rendue, reprise ou liberee (temps
 * écoulé) ; `de` : la personne qui l'avait, ou null.
 */
export function creerMains({ limites, maintenant = Date.now, surChangement = () => {} }) {
  const mains = new Map(); // projet → { id, nom, depuis, vu, minuterie }
  const vue = (m) => (m ? { id: m.id, nom: m.nom, depuis: new Date(m.depuis).toISOString(), derniere: new Date(m.vu).toISOString() } : null);
  const quitter = (projet, m, cause) => {
    clearTimeout(m.minuterie);
    mains.delete(projet);
    if (cause) surChangement(projet, { cause, main: null, de: { id: m.id, nom: m.nom } });
  };
  const courante = (projet) => {
    const m = mains.get(projet);
    if (m && maintenant() - m.vu >= limites.mainInactive) { quitter(projet, m, 'liberee'); return null; }
    return m ?? null;
  };
  // Libération à l'heure dite, sans attendre une lecture : les pages ouvertes l'apprennent aussitôt.
  const surveiller = (projet, m) => {
    clearTimeout(m.minuterie);
    m.minuterie = setTimeout(() => { if (mains.get(projet) === m && courante(projet)) surveiller(projet, m); }, Math.max(1, m.vu + limites.mainInactive - maintenant()));
    m.minuterie.unref();
  };
  const donner = (projet, personne, cause, de = null) => {
    const t = maintenant();
    const m = { id: personne.id, nom: personne.nom, depuis: t, vu: t };
    mains.set(projet, m);
    surveiller(projet, m);
    surChangement(projet, { cause, main: vue(m), de });
  };
  return {
    lire: (projet) => vue(courante(projet)),
    /** Prend ou garde la main pour une écriture ; 409 si une autre personne l'a. */
    prendre(projet, personne) {
      const m = courante(projet);
      if (m && m.id !== personne.id) throw new Refus(409, `${m.nom} modifie ce projet en ce moment : vous pouvez le lire et l'essayer`, 'main-prise');
      if (m) { m.vu = maintenant(); surveiller(projet, m); } else donner(projet, personne, 'prise');
      return !m;
    },
    /** Reprise par un responsable, même si quelqu'un l'a ; rend la personne qui l'avait. */
    reprendre(projet, personne) {
      const avant = courante(projet);
      if (avant?.id === personne.id) return null;
      if (avant) quitter(projet, avant, null);
      donner(projet, personne, avant ? 'reprise' : 'prise', avant && { id: avant.id, nom: avant.nom });
      return avant?.id ?? null;
    },
    rendre(projet, id) { const m = courante(projet); if (m?.id === id) quitter(projet, m, 'rendue'); },
    rendreTout(id) { for (const [projet, m] of [...mains]) if (m.id === id) quitter(projet, m, 'rendue'); },
    fermer() { for (const m of mains.values()) clearTimeout(m.minuterie); mains.clear(); },
  };
}
