// Studio, client : vue « Anomalies » (erreurs et points d'attention du validateur, détail technique replié),
// filtrée par gravité, module et fonctionnalité (GET /api/anomalies ; filtres gardés dans l'adresse,
// #/anomalies?gravite=&module=&fonctionnalite=) ; l'élément concerné est un lien vers sa fiche quand il en a une.
import { cellule, echapper, elementFil, entete, page, pluriel, technique } from './commun.js';
import { etat, route } from './etat.js';
import { lienCellule, moduleIndex, modulesIndex } from './modele.js';

export const lieuAnomalie = (a) => a.lieu ?? a.fichier;

/** Tableau des anomalies ; `liens` : l'élément concerné mène à sa fiche (anomalies du modèle actuel seulement). */
export const tableAnomalies = (anomalies, vide, { liens = false } = {}) => `<wf-table columns="Gravité|Message|Élément concerné|Détail technique" empty="${echapper(vide)}"${liens ? ' data-anomalies' : ''}>
${anomalies.map((a) => `  ${a.gravite === 'erreur' ? '<wf-badge variant="error">Erreur</wf-badge>' : '<wf-badge variant="warning">Point d\'attention</wf-badge>'} | ${cellule(a.message)} | ${liens && a.element ? lienCellule(a.element, lieuAnomalie(a)) : cellule(lieuAnomalie(a))} | ${technique([`${a.fichier}${a.chemin ? ` ${a.chemin}` : ''}`, `code ${a.code}`], 'Voir').replace(/[|@]/g, (c) => `\\${c}`)}`).join('\n')}
</wf-table>`;

const GRAVITES = [[null, 'Toutes'], ['erreur', 'Erreurs'], ['avertissement', 'Points d\'attention']];

/** Adresse de la vue pour des filtres donnés. */
export function adresseAnomalies(filtres) {
  const q = new URLSearchParams(Object.entries(filtres).filter(([, v]) => v));
  const s = q.toString();
  return `#/anomalies${s ? `?${s}` : ''}`;
}

/** Valeurs des listes de filtres, dans l'ordre de leurs options (le choix fait se lit à son rang). */
export function optionsFiltres(filtres) {
  const modules = [[null, 'Tous les modules'], ...modulesIndex().map((m) => [m.nom, m.label])];
  const fcts = filtres.module ? [[null, 'Toutes les fonctionnalités'], ...(moduleIndex(filtres.module)?.fonctionnalites ?? []).map((f) => [f.nom, f.label])] : [];
  return { gravite: GRAVITES, module: modules, fonctionnalite: fcts };
}

const liste = (cle, libelle, options, choisi) => `<wf-select data-filtre-anomalies="${cle}" label="${echapper(libelle)}" options="${echapper(options.map(([v, l]) => `${v === choisi ? '*' : ''}${elementFil(l)}`).join('|'))}"></wf-select>`;

export function vueAnomalies() {
  const { filtres } = route();
  const v = etat.projet.validation;
  const a = etat.anomalies;
  const options = optionsFiltres(filtres);
  const filtre = Object.values(filtres).some(Boolean);
  const tri = [...(a?.anomalies ?? [])].sort((x, y) => (x.gravite === y.gravite ? 0 : x.gravite === 'erreur' ? -1 : 1));
  if (a && !a.total && !filtre) return page(`${entete('Anomalies', etat.projet.brouillon ? `Brouillon ${etat.projet.brouillon.id}` : 'Ce que le contrôle du modèle signale')}
<wf-empty title="Aucune anomalie" icon="check" data-sans-anomalie>Le modèle est valide. Il est contrôlé de nouveau à chaque changement.</wf-empty>`);
  return page(`${entete('Anomalies', `${pluriel(v.erreurs, 'erreur')}, ${pluriel(v.avertissements, 'point')} d'attention${etat.projet.brouillon ? ` · brouillon ${etat.projet.brouillon.id}` : ''}`)}
<div class="studio-filtres" role="group" aria-label="Filtrer les anomalies">
  ${liste('gravite', 'Gravité', options.gravite, filtres.gravite)}
  ${liste('module', 'Module', options.module, filtres.module)}
  ${filtres.module ? liste('fonctionnalite', 'Fonctionnalité', options.fonctionnalite, filtres.fonctionnalite) : ''}
  ${filtre ? '<a class="studio-petit" href="#/anomalies">Retirer les filtres</a>' : ''}
</div>
<p class="studio-petit" role="status" data-anomalies-compte>${echapper(a ? (filtre ? `${pluriel(a.total, 'anomalie retenue', 'anomalies retenues')} par les filtres` : pluriel(a.total, 'anomalie')) : 'Lecture des anomalies…')}</p>
${tableAnomalies(tri, filtre ? 'Aucune anomalie ne correspond aux filtres.' : 'Aucune anomalie : le modèle est valide.', { liens: true })}`);
}
