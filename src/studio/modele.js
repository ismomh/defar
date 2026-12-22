// Groupe « Modèle » du studio (docs/studio.md, « Ce qui est fait ») : le modèle actuel — le projet, ou le
// brouillon ouvert — vu par ses objets gérés, ses cycles de vie, ses écrans et ses droits. Les vues sont celles
// d'une proposition (src/studio/vues.js) calculées sur l'état seul ; ce fichier ajoute l'élément visé par
// « Proposer un changement » : l'analyste désigne un élément, le studio le retrouve dans le modèle et en tire
// le libellé de la puce et le texte joint à la demande transmise à l'assistant. Rien n'est inventé : un
// élément introuvable est refusé.
import { lecteurEspace, libelles } from '../lieux.js';
import { lecteurAvecCatalogue } from '../phrases-cloisonnement.js';

export class ElementInconnu extends Error {
  constructor(message) { super(message); this.name = 'ElementInconnu'; }
}

// Étendu au chantier 13, étape 8 (docs/conception-edition-directe.md, section 14) : paramètre, rôle applicatif,
// fonctionnalité, règle, module, et l'entité, la fonctionnalité ou l'écran d'un module du catalogue.
const SORTES = ['entite', 'cycle', 'transition', 'ecran', 'role', 'droits', 'automatisme', 'parametre', 'roleApplicatif', 'fonctionnalite', 'regle', 'module', 'scenario'];
const SANS_MODULE = new Set(['roleApplicatif']);
const NOM = /^[A-Za-z0-9_-]{1,120}$/;

/**
 * Élément du modèle désigné par l'analyste, retrouvé dans l'espace.
 * @param {object} espace l'espace courant (projet ou brouillon)
 * @param {{ sorte, module, nom, fonctionnalite?, cycle? }} element
 *   entite : module, nom (entité) ; cycle : module, fonctionnalite, nom (fichier du workflow, sans .json) ;
 *   transition : module, fonctionnalite, cycle, nom (identifiant de la transition) ; ecran : module,
 *   fonctionnalite, nom ; role : module, nom ; droits : module, nom (entité dont on vise les droits) ; parametre :
 *   module, nom ; roleApplicatif : nom ; fonctionnalite : module, nom ; regle : module, nom (fonctionnalite facultative) ;
 *   module : module (nom facultatif, égal au module).
 * @returns {{ sorte, module, nom, fonctionnalite?, cycle?, libelle, texte }} libelle : texte court de la puce ;
 *   texte : ce qui est joint à la demande transmise au moteur.
 */
export function decrireElement(espace, element) {
  if (!element || typeof element !== 'object' || Array.isArray(element)) throw new ElementInconnu('élément visé illisible : un objet { sorte, module, nom } est attendu');
  const { sorte, module, nom, fonctionnalite, cycle } = element;
  if (!SORTES.includes(sorte)) throw new ElementInconnu(`sorte d'élément inconnue : ${String(sorte)} (attendu : ${SORTES.join(', ')})`);
  const exigees = {
    ...(SANS_MODULE.has(sorte) ? {} : { module }),
    ...(sorte === 'module' ? {} : { nom }),
    ...(['cycle', 'transition', 'ecran', 'automatisme', 'scenario'].includes(sorte) ? { fonctionnalite } : {}),
    ...(sorte === 'transition' ? { cycle } : {}),
    ...(sorte === 'regle' && fonctionnalite !== undefined && fonctionnalite !== null ? { fonctionnalite } : {}),
  };
  for (const [cle, v] of Object.entries(exigees)) {
    if (typeof v !== 'string' || !NOM.test(v)) throw new ElementInconnu(`élément visé : « ${cle} » manquant ou illisible`);
  }
  const lire = lecteurEspace(espace);
  const L = libelles(lire);
  if (sorte === 'roleApplicatif') {
    const r = lire('app.json')?.roles?.[nom];
    if (!r) throw new ElementInconnu(`le rôle applicatif « ${nom} » n'existe pas`);
    const l = r.label ?? nom;
    return { sorte, nom, libelle: `Rôle applicatif ${l}`, texte: `le rôle applicatif « ${l} » et les rôles de module qu'il réunit (app.json, rôle ${nom})` };
  }
  if (!lire(`modules/${module}/module.json`)) return decrireDuCatalogue(espace, element);
  const mod = L.module(module);
  if (sorte === 'module') {
    return { sorte, module, nom: module, libelle: `Module ${mod}`, texte: `le module « ${mod} » (fichier modules/${module}/module.json : fonctionnalités, dépendances et exports)` };
  }
  const base = { sorte, module, nom, ...(fonctionnalite && !['entite', 'role', 'droits', 'parametre', 'fonctionnalite'].includes(sorte) ? { fonctionnalite } : {}) };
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
  if (sorte === 'parametre') {
    const p = lire(`modules/${module}/settings.json`)?.settings?.[nom];
    if (!p) throw new ElementInconnu(`le paramètre « ${nom} » n'existe pas dans le module « ${module} »`);
    const l = p.label ?? nom;
    return { ...base, libelle: `Paramètre ${l}`, texte: `le paramètre applicatif « ${l} » (settings.json du module « ${mod} », paramètre ${module}:${nom})` };
  }
  if (sorte === 'fonctionnalite') {
    const f = lire(`modules/${module}/features/${nom}/feature.json`);
    if (!f && !(lire(`modules/${module}/module.json`)?.features ?? []).includes(nom)) throw new ElementInconnu(`la fonctionnalité « ${nom} » n'existe pas dans le module « ${module} »`);
    const l = L.fonctionnalite(module, nom);
    return { ...base, libelle: `Fonctionnalité ${l}`, texte: `la fonctionnalité « ${l} » (module « ${mod} », dossier modules/${module}/features/${nom}/ : écrans, règles, cycle de vie)` };
  }
  if (sorte === 'regle') {
    // Une règle est nommée dans le module : sa fonctionnalité, si elle n'est pas donnée, est celle qui la déclare.
    const fcts = fonctionnalite ? [fonctionnalite] : (lire(`modules/${module}/module.json`)?.features ?? []);
    const f = fcts.find((x) => lire(`modules/${module}/features/${x}/rules.json`)?.rules?.[nom]);
    if (!f) throw new ElementInconnu(`la règle « ${nom} » n'existe pas dans le module « ${module} »`);
    const r = lire(`modules/${module}/features/${f}/rules.json`).rules[nom];
    const l = r.label ?? nom;
    return { ...base, fonctionnalite: f, libelle: `Règle ${l}`, texte: `la règle « ${l} » (fonctionnalité « ${L.fonctionnalite(module, f)} », fichier modules/${module}/features/${f}/rules.json, règle ${nom})` };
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
  if (sorte === 'scenario') {
    // Tenu à l'écart, il est inconnu ici : ce que rend cette fonction part vers l'assistant.
    const s = lire(`modules/${module}/features/${fonctionnalite}/scenarios.json`)?.scenarios?.find((x) => x?.id === nom && !x.holdout);
    if (!s) throw new ElementInconnu(`le scénario « ${nom} » n'existe pas dans la fonctionnalité « ${fonctionnalite} »`);
    const l = s.label ?? nom;
    return { ...base, libelle: `Scénario ${l}`, texte: `le scénario « ${l} » (fonctionnalité « ${L.fonctionnalite(module, fonctionnalite)} », fichier modules/${module}/features/${fonctionnalite}/scenarios.json, scénario ${nom} ; il se modifie par les opérations de scénario)` };
  }
  // ecran
  const e = lire(`modules/${module}/features/${fonctionnalite}/screens/${nom}.json`);
  if (!e) throw new ElementInconnu(`l'écran « ${nom} » n'existe pas dans la fonctionnalité « ${fonctionnalite} »`);
  const l = typeof e.title === 'string' ? e.title : nom;
  return { ...base, libelle: `Écran ${l}`, texte: `l'écran « ${l} » (fonctionnalité « ${L.fonctionnalite(module, fonctionnalite)} », fichier modules/${module}/features/${fonctionnalite}/screens/${nom}.json)` };
}

/**
 * Élément d'un module du catalogue (section 14) : il ne se modifie pas. Une entité n'a aucun point d'extension
 * applicable ; une fonctionnalité ou un écran n'en a qu'un, `hide` (le projet le masque dans customizations d'app.json).
 */
function decrireDuCatalogue(espace, { sorte, module, nom, fonctionnalite }) {
  const declare = (espace.fichiers.get('app.json')?.modules?.catalog ?? []).find((c) => c?.name === module);
  if (!declare) throw new ElementInconnu(`le module « ${module} » n'existe pas`);
  const lc = lecteurAvecCatalogue(espace);
  const desc = lc(`modules/${module}/module.json`);
  const version = declare.version ?? desc?.version ?? 'non précisée';
  const tete = `élément du module du catalogue « ${module} » (version ${version}) : il ne se modifie pas`;
  if (sorte === 'entite') {
    const def = lc(`modules/${module}/domain.json`)?.entities?.[nom];
    if (!def) throw new ElementInconnu(`l'entité « ${nom} » n'existe pas dans le module du catalogue « ${module} »`);
    const l = def.label?.singular ?? nom;
    return { sorte, module, nom, libelle: l, texte: `l'entité « ${l} » (${module}:${nom}), ${tete}, et aucun point d'extension ne s'applique à une entité ; seuls des éléments locaux qui la citent (relation, entité associée) sont possibles` };
  }
  if (sorte === 'fonctionnalite') {
    if (!(desc?.features ?? []).includes(nom)) throw new ElementInconnu(`la fonctionnalité « ${nom} » n'existe pas dans le module du catalogue « ${module} »`);
    const l = lc(`modules/${module}/features/${nom}/feature.json`)?.label ?? nom;
    return { sorte, module, nom, libelle: `Fonctionnalité ${l}`, texte: `la fonctionnalité « ${l} » (${module}:features.${nom}), ${tete} ; le seul point d'extension qui s'y applique est hide (la masquer dans customizations d'app.json)` };
  }
  if (sorte === 'ecran') {
    const e = typeof fonctionnalite === 'string' ? lc(`modules/${module}/features/${fonctionnalite}/screens/${nom}.json`) : null;
    if (!e) throw new ElementInconnu(`l'écran « ${nom} » n'existe pas dans le module du catalogue « ${module} »`);
    const l = typeof e.title === 'string' ? e.title : nom;
    return { sorte, module, nom, fonctionnalite, libelle: `Écran ${l}`, texte: `l'écran « ${l} » (${module}:screens.${nom}), ${tete} ; le seul point d'extension qui s'y applique est hide (le masquer dans customizations d'app.json)` };
  }
  throw new ElementInconnu(`le module « ${module} » est un module du catalogue : seuls une entité, une fonctionnalité ou un écran s'y désignent`);
}
