// Étiquettes « Réservé à » et « Affiché sous condition » des écrans (docs/conception-studio-echelle.md, décision 11
// et section 9) : un composant ou une étape d'assistant qui porte `roles` ou `when` reçoit une étiquette dans le
// rendu (« Réservé à : Chef sécurité, Administrateur » ; « Affiché sous condition : » suivi du libellé de la règle,
// sa description en info-bulle), et l'écran dit ses conditions en clair sous le rendu, la règle en lien vers sa
// fiche. `when` n'est pas une expression : c'est le nom d'une règle `usage: condition` (ruleRef), qui a son
// libellé ; une règle sans libellé est désignée par son nom.
//
// Les libellés sont lus dans les fichiers de l'espace (rôles de module, règles des fonctionnalités), jamais dans
// le modèle résolu, qui donne à une règle sans libellé un libellé tiré de son nom.
import { libelles } from '../lieux.js';

const separer = (module, ref) => (String(ref).includes(':') ? String(ref).split(':') : [module, String(ref)]);

/**
 * Règle citée par `when` (nom, ou « module:nom » d'une règle exportée) : son module, sa fonctionnalité, son nom, son
 * libellé (celui de rules.json, sinon son nom) et sa description (sinon son message), ou null si introuvable.
 */
export function regleCitee(lire, module, ref) {
  if (typeof ref !== 'string' || !ref) return null;
  const [m, nom] = separer(module, ref);
  for (const f of lire(`modules/${m}/module.json`)?.features ?? []) {
    const r = lire(`modules/${m}/features/${f}/rules.json`)?.rules?.[nom];
    if (r && typeof r === 'object') {
      const info = typeof r.description === 'string' && r.description ? r.description : typeof r.message === 'string' && r.message ? r.message : null;
      return { module: m, fonctionnalite: f, nom, label: typeof r.label === 'string' && r.label ? r.label : nom, description: info };
    }
  }
  return null;
}

/**
 * Lecteur d'étiquettes pour un espace (`lire` : fichiers de l'espace, lecteurEspace). Rend
 * `(corps, module) → { etiquettes: [{ texte, info }], conditions: [...] }` : les étiquettes à poser sur le rendu
 * du composant, et ses conditions en données (rôles et règle, pour la légende liée de l'écran).
 */
export function lecteurEtiquettes(lire) {
  const L = libelles(lire);
  return (corps, module) => {
    const etiquettes = [];
    const conditions = [];
    if (Array.isArray(corps?.roles) && corps.roles.length) {
      const roles = corps.roles.filter((r) => typeof r === 'string').map((r) => {
        const [m, nom] = separer(module, r);
        return { module: m, nom, label: L.role(m, nom) };
      });
      if (roles.length) {
        etiquettes.push({ texte: `Réservé à : ${roles.map((r) => r.label).join(', ')}` });
        conditions.push({ sorte: 'roles', texte: `Réservé à : ${roles.map((r) => r.label).join(', ')}`, roles });
      }
    }
    if (typeof corps?.when === 'string' && corps.when) {
      const r = regleCitee(lire, module, corps.when);
      const [m, nom] = separer(module, corps.when);
      const regle = r ?? { module: m, fonctionnalite: null, nom, label: nom, description: null };
      etiquettes.push({ texte: `Affiché sous condition : ${regle.label}`, info: regle.description });
      conditions.push({ sorte: 'when', texte: `Affiché sous condition : ${regle.label}`, regle });
    }
    return { etiquettes, conditions };
  };
}

/** Clé d'une condition (une seule fois par écran dans la légende). */
const cleCondition = (c) => (c.sorte === 'roles' ? `roles|${c.roles.map((r) => `${r.module}:${r.nom}`).sort().join(',')}` : `when|${c.regle.module}:${c.regle.nom}`);

/** Ajoute des conditions à une liste, sans doublon. */
export function ajouterConditions(liste, conditions) {
  for (const c of conditions) if (!liste.some((x) => cleCondition(x) === cleCondition(c))) liste.push(c);
  return liste;
}

/**
 * Composants d'un écran (contenu du modèle résolu, rôles qualifiés) qu'un persona ne voit pas parce qu'ils sont
 * réservés à des rôles qu'il n'a pas : le nombre de composants retirés, comme le fait filtrerContenu du méta-modèle
 * (src/execution/meta.js) ; un composant retiré emporte ses enfants, qui ne comptent pas.
 */
export function reservesAAutrui(contenu, rolesDuPersona) {
  return composantsReserves(contenu, rolesDuPersona).length;
}

/** Nom en clair des composants qui portent le plus souvent `roles`. */
const NOMS_COMPOSANTS = {
  tab: 'Onglet', step: 'Étape', button: 'Bouton', alert: 'Alerte', card: 'Carte', section: 'Section', column: 'Colonne',
  table: 'Tableau', list: 'Liste', field: 'Champ', row: 'Ligne', heading: 'Titre', menu: 'Menu', kpi: 'Indicateur', chart: 'Graphique',
};

/** « Onglet « À traiter » », « Bouton « Clôturer » » : nature et libellé d'un composant. */
function nommerComposant(nom, corps) {
  const texte = [corps.label, corps.title, typeof corps.content === 'string' ? corps.content : null].find((t) => typeof t === 'string' && t.trim());
  const nature = NOMS_COMPOSANTS[nom] ?? `Composant ${nom}`;
  return texte ? `${nature} « ${texte.trim()} »` : nature;
}

/**
 * Les mêmes composants, chacun avec son nom en clair et les rôles qui le voient (références qualifiées) : la
 * légende de l'écran dit lesquels ne sont pas affichés, et pour qui ils le sont.
 * @returns {Array<{ composant: string, roles: string[] }>}
 */
export function composantsReserves(contenu, rolesDuPersona) {
  const roles = new Set(rolesDuPersona ?? []);
  const trouves = [];
  const visiter = (x) => {
    if (Array.isArray(x)) { x.forEach(visiter); return; }
    if (!x || typeof x !== 'object') return;
    const [nom] = Object.keys(x);
    const corps = x[nom];
    if (Array.isArray(corps)) { corps.forEach(visiter); return; }
    if (!corps || typeof corps !== 'object') return;
    if (Array.isArray(corps.roles) && !corps.roles.some((r) => roles.has(r))) {
      trouves.push({ composant: nommerComposant(nom, corps), roles: corps.roles.filter((r) => typeof r === 'string') });
      return;
    }
    visiter(corps.content);
    for (const s of Object.values(corps.slots ?? {})) visiter(s);
  };
  visiter(contenu);
  return trouves;
}
