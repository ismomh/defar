// Groupe « Modèle » du studio (docs/studio.md, « Ce qui est fait ») : le modèle actuel — le projet, ou le
// brouillon ouvert — vu par ses objets gérés, ses cycles de vie, ses écrans et ses droits. Les vues sont celles
// d'une proposition (src/studio/vues.js) calculées sur l'état seul ; ce fichier ajoute l'élément visé par
// « Proposer un changement » : l'analyste désigne un élément, le studio le retrouve dans le modèle et en tire
// le libellé de la puce et le texte joint à la demande transmise à l'assistant. Rien n'est inventé : un
// élément introuvable est refusé.
import { lecteurEspace, libelles } from '../lieux.js';

export class ElementInconnu extends Error {
  constructor(message) { super(message); this.name = 'ElementInconnu'; }
}

const SORTES = ['entite', 'cycle', 'transition', 'ecran', 'role', 'droits', 'automatisme'];
const NOM = /^[A-Za-z0-9_-]{1,120}$/;

/**
 * Élément du modèle désigné par l'analyste, retrouvé dans l'espace.
 * @param {object} espace l'espace courant (projet ou brouillon)
 * @param {{ sorte, module, nom, fonctionnalite?, cycle? }} element
 *   entite : module, nom (entité) ; cycle : module, fonctionnalite, nom (fichier du workflow, sans .json) ;
 *   transition : module, fonctionnalite, cycle, nom (identifiant de la transition) ; ecran : module,
 *   fonctionnalite, nom ; role : module, nom ; droits : module, nom (entité dont on vise les droits).
 * @returns {{ sorte, module, nom, fonctionnalite?, cycle?, libelle, texte }} libelle : texte court de la puce ;
 *   texte : ce qui est joint à la demande transmise au moteur.
 */
export function decrireElement(espace, element) {
  if (!element || typeof element !== 'object' || Array.isArray(element)) throw new ElementInconnu('élément visé illisible : un objet { sorte, module, nom } est attendu');
  const { sorte, module, nom, fonctionnalite, cycle } = element;
  if (!SORTES.includes(sorte)) throw new ElementInconnu(`sorte d'élément inconnue : ${String(sorte)} (attendu : ${SORTES.join(', ')})`);
  for (const [cle, v] of Object.entries({ module, nom, ...(['cycle', 'transition', 'ecran', 'automatisme'].includes(sorte) ? { fonctionnalite } : {}), ...(sorte === 'transition' ? { cycle } : {}) })) {
    if (typeof v !== 'string' || !NOM.test(v)) throw new ElementInconnu(`élément visé : « ${cle} » manquant ou illisible`);
  }
  const lire = lecteurEspace(espace);
  const L = libelles(lire);
  if (!lire(`modules/${module}/module.json`)) throw new ElementInconnu(`le module « ${module} » n'existe pas`);
  const mod = L.module(module);
  const base = { sorte, module, nom, ...(fonctionnalite && sorte !== 'entite' && sorte !== 'role' && sorte !== 'droits' ? { fonctionnalite } : {}) };
  const entite = (n) => {
    const def = lire(`modules/${module}/domain.json`)?.entities?.[n];
    if (!def) throw new ElementInconnu(`l'entité « ${n} » n'existe pas dans le module « ${module} »`);
    return def.label?.singular ?? n;
  };
  const workflow = (f, n) => {
    const w = lire(`modules/${module}/features/${f}/${n}.json`);
    if (!w || w.type !== 'workflow') throw new ElementInconnu(`le cycle de vie « ${n} » n'existe pas dans la fonctionnalité « ${f} »`);
    return w;
  };
  if (sorte === 'entite') {
    const l = entite(nom);
    return { ...base, libelle: l, texte: `l'entité « ${l} » (module « ${mod} », nom technique ${module}:${nom})` };
  }
  if (sorte === 'droits') {
    const l = entite(nom);
    return { ...base, libelle: `Droits sur ${l}`, texte: `les droits des rôles sur l'entité « ${l} » (roles.json du module « ${mod} », entité ${module}:${nom})` };
  }
  if (sorte === 'role') {
    const r = lire(`modules/${module}/roles.json`)?.roles?.[nom];
    if (!r) throw new ElementInconnu(`le rôle « ${nom} » n'existe pas dans le module « ${module} »`);
    const l = r.label ?? nom;
    return { ...base, libelle: `Rôle ${l}`, texte: `le rôle « ${l} » et ses droits (roles.json du module « ${mod} », rôle ${nom})` };
  }
  if (sorte === 'cycle') {
    const w = workflow(fonctionnalite, nom);
    const l = w.label ?? nom;
    return { ...base, libelle: l, texte: `le cycle de vie « ${l} » (fonctionnalité « ${L.fonctionnalite(module, fonctionnalite)} », fichier modules/${module}/features/${fonctionnalite}/${nom}.json)` };
  }
  if (sorte === 'transition') {
    const w = workflow(fonctionnalite, cycle);
    const t = (w.transitions ?? []).find((x) => x.id === nom);
    if (!t) throw new ElementInconnu(`la transition « ${nom} » n'existe pas dans le cycle de vie « ${w.label ?? cycle} »`);
    const l = t.label ?? nom;
    return { ...base, cycle, libelle: `${l} (${w.label ?? cycle})`, texte: `la transition « ${l} » du cycle de vie « ${w.label ?? cycle} » (fichier modules/${module}/features/${fonctionnalite}/${cycle}.json, transition ${nom})` };
  }
  if (sorte === 'automatisme') {
    // Élément typé autre qu'un workflow (traitement planifié, service externe…) : désigné par son fichier.
    const d = lire(`modules/${module}/features/${fonctionnalite}/${nom}.json`);
    if (!d || typeof d.type !== 'string' || d.type === 'workflow') throw new ElementInconnu(`l'automatisme « ${nom} » n'existe pas dans la fonctionnalité « ${fonctionnalite} »`);
    const l = d.label ?? nom;
    return { ...base, libelle: l, texte: `l'élément « ${l} » de type ${d.type} (fonctionnalité « ${L.fonctionnalite(module, fonctionnalite)} », fichier modules/${module}/features/${fonctionnalite}/${nom}.json ; il se modifie par les opérations de son type)` };
  }
  // ecran
  const e = lire(`modules/${module}/features/${fonctionnalite}/screens/${nom}.json`);
  if (!e) throw new ElementInconnu(`l'écran « ${nom} » n'existe pas dans la fonctionnalité « ${fonctionnalite} »`);
  const l = typeof e.title === 'string' ? e.title : nom;
  return { ...base, libelle: `Écran ${l}`, texte: `l'écran « ${l} » (fonctionnalité « ${L.fonctionnalite(module, fonctionnalite)} », fichier modules/${module}/features/${fonctionnalite}/screens/${nom}.json)` };
}
