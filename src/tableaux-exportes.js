// Tableaux d'un écran que le serveur sait exporter (docs/conception-rapports.md, décision R1). Fonctions pures,
// partagées par le validateur, la résolution, le moteur de référence et les contrôles dérivés. Le contenu est celui
// d'un écran au format wf : nœud = objet à une clé.
import { estAgrege } from './agregats.js';

const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Appelle visite(nom, corps) pour chaque composant d'un contenu, dans l'ordre du document. */
function parcourir(contenu, visite) {
  if (Array.isArray(contenu)) { contenu.forEach((n) => parcourir(n, visite)); return; }
  if (!estObjet(contenu)) return;
  const [nom] = Object.keys(contenu);
  const corps = contenu[nom];
  if (!estObjet(corps)) { parcourir(corps, visite); return; }
  visite(nom, corps);
  parcourir(corps.content, visite);
  for (const c of Object.values(corps.slots ?? {})) parcourir(c, visite);
}

/** Tableaux exportables d'un contenu : listes liées (bind) et synthèses (measure), sans relation. Rend leurs corps. */
export function tableauxExportables(contenu) {
  const trouves = [];
  parcourir(contenu, (nom, corps) => {
    if (nom.replace(/^wf-/, '') !== 'table' || corps.relation !== undefined) return;
    if (estAgrege(corps) || Array.isArray(corps.bind)) trouves.push(corps);
  });
  return trouves;
}

/** Tableau exporté : celui d'id donné, sinon la première liste, à défaut la première synthèse ; null s'il n'y en a pas. */
export function tableauAExporter(contenu, id) {
  const tableaux = tableauxExportables(contenu);
  if (id !== undefined && id !== null) return tableaux.find((t) => t.id !== undefined && String(t.id) === String(id)) ?? null;
  return tableaux.find((t) => !estAgrege(t)) ?? tableaux[0] ?? null;
}

/** Un contenu a-t-il un bouton d'export (operation: "export") qui désigne son tableau par target ? */
export function designeUnTableauAExporter(contenu) {
  let trouve = false;
  parcourir(contenu, (_nom, corps) => { if (corps.operation === 'export' && corps.target !== undefined) trouve = true; });
  return trouve;
}
