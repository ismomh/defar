// Ce que fait une action, étape par étape, en phrases (docs/conception-actions-metier.md) : pour la comparaison, la
// relecture et le bon de livraison. Module pur : `x` est un lecteur d'espace (src/lexique.js), qui porte les libellés
// et la lecture des expressions.
import { lireEtape } from './actions.js';
import { guillemets } from './lieux.js';

const tab = (v) => (Array.isArray(v) ? v : []);

/** Libellé d'une transition du cycle de vie d'un objet (« module:Objet » ou objet du module). */
function transition(x, module, entite, id) {
  const [m, nom] = String(entite).includes(':') ? entite.split(':') : [module, entite];
  const cycles = [...x.espace.fichiers].filter(([f, d]) => f.startsWith(`modules/${m}/features/`) && d?.type === 'workflow' && d.entity === nom);
  return cycles.flatMap(([, d]) => tab(d.transitions)).find((t) => t?.id === id)?.label ?? id;
}

/** Étapes de l'action en phrases, dans l'ordre : ['trouver la fiche…', …]. */
export function phrasesDeLAction(x, module, action) {
  const fiches = { depart: action?.entity, trouvees: {} };
  const objet = (e) => guillemets(x.L.entite(module, e));
  const suite = (s) => (s === 'stop' ? 's\'arrêter là' : `refuser avec ${guillemets(s?.refuse ?? '…')}`);
  return tab(action?.steps).map((etape) => {
    const { sorte, corps } = lireEtape(etape);
    const visee = corps.on === undefined ? corps.entity ?? corps.exists : corps.on === 'self' ? fiches.depart : fiches.trouvees[corps.on];
    const dire = (expr, entite = visee ?? null) => x.dire(expr, module, entite, fiches);
    const valeurs = (set) => Object.entries(set ?? {}).map(([c, v]) => `${x.L.membre(module, visee, c)} : ${dire(v)}`).join(', ');
    const qui = corps.on === 'self' ? 'la fiche de départ' : corps.on !== undefined ? `la fiche ${objet(visee ?? corps.on)} trouvée` : `chaque fiche ${objet(visee)} où ${dire(corps.where ?? null)}`;
    if (sorte === 'check') return `si ${corps.exists ? `une fiche ${objet(corps.exists)} existe où ${dire(corps.where)}` : dire(corps.if, fiches.depart)}, ${suite(corps.then)}`;
    if (sorte === 'find') {
      const haut = corps.upward ? `, pour ${x.L.membre(module, fiches.depart, corps.upward.from)} de la fiche de départ ou au-dessus` : '';
      const dit = `trouver la fiche ${objet(corps.entity)} où ${dire(corps.where)}${haut} ; sinon, ${suite(corps.orElse)}`;
      fiches.trouvees[corps.as] = corps.entity;
      return dit;
    }
    if (sorte === 'create') return `créer une fiche ${objet(corps.entity)} (${valeurs(corps.set)})`;
    if (sorte === 'update') return `modifier ${qui} (${valeurs(corps.set)})`;
    if (sorte === 'advance') return `faire ${guillemets(transition(x, module, visee, corps.transition))} sur ${qui}${corps.set ? ` (${valeurs(corps.set)})` : ''}`;
    if (sorte === 'delete') return `supprimer ${qui}`;
    return 'une étape que le studio ne sait pas encore dire';
  });
}

const VERBES = { create: 'créer', update: 'modifier', advance: 'faire avancer', delete: 'supprimer' };

/** Ce qu'une action peut écrire : ['créer des fiches « Engagement »', …], sans doublon. */
export function pouvoirsDeLAction(x, module, action) {
  const trouvees = {};
  const dits = new Set();
  for (const etape of tab(action?.steps)) {
    const { sorte, corps } = lireEtape(etape);
    if (sorte === 'find') trouvees[corps.as] = corps.entity;
    if (!VERBES[sorte]) continue;
    const entite = corps.entity ?? (corps.on === 'self' ? action.entity : trouvees[corps.on]);
    dits.add(`${VERBES[sorte]} des fiches ${guillemets(x.L.entite(module, entite ?? corps.on))}`);
  }
  return [...dits];
}
