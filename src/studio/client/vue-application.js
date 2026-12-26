// Studio, client : page « Application » du groupe « Modèle » (studio utilisable sans l'assistant) : les modules du projet
// et de quoi en créer un, le menu, qui se connecte, les capacités. C'est d'ici que part un projet vide : chaque module y
// mène à ses objets, ses fonctionnalités, ses droits et ses paramètres. Saisies : surfaces-application.js.
import { cellule, echapper, entete, page, pluriel } from './commun.js';
import { etat } from './etat.js';
import { lienElement, selonFiche } from './modele.js';
import { APPLICATION, gestesCapacite, surfaceApparence, surfaceCapacite, surfaceConnexion, surfaceModuleDuCatalogue, surfaceNouveauModule, surfaceVersionsDuCatalogue, surfacesMenu, teteApplication } from './surfaces-application.js';

export const fichesApplication = () => [APPLICATION];

export function vueApplication() {
  const app = etat.projet.app;
  return page(`${entete('Application', `${app.label ?? app.nom ?? 'Projet'} : ses modules, son menu, sa connexion et ses capacités`)}
${selonFiche(APPLICATION, contenu)}`);
}

const section = (id, titre, corps) => `<section class="studio-section" aria-labelledby="studio-app-${id}" data-section-application="${id}"><h2 id="studio-app-${id}">${titre}</h2>${corps}</section>`;

function contenu(f) {
  const modules = f.modules.map((m) => {
    const liens = [['objets', 'objets'], ['regles', 'fonctionnalités'], ['parametres', 'paramètres']].map(([vue, texte]) => lienElement({ sorte: 'module', module: m.nom, vue }, texte));
    liens.splice(2, 0, lienElement({ sorte: 'droits', module: m.nom }, 'droits'));
    const utilise = m.utilise.map((u) => f.catalogue.find((c) => c.nom === u.module)?.label ?? f.modules.find((x) => x.nom === u.module)?.label ?? u.module);
    return `<li data-module-application="${echapper(m.nom)}"><strong>${echapper(m.label)}</strong> <span class="studio-petit">${echapper(m.nom)}</span> : ${liens.join(' · ')}${m.description ? `<br><span class="studio-petit">${echapper(m.description)}</span>` : ''}${utilise.length ? `<br><span class="studio-petit">${echapper(`Utilise : ${utilise.join(', ')}`)}</span>` : ''}</li>`;
  }).join('');
  const personne = f.personnes.find((p) => p.entite === f.connexion?.entite && p.login === f.connexion?.login);
  return `<div data-page-application>${teteApplication()}
${section('modules', 'Modules', `${modules ? `<ul class="studio-liens">${modules}</ul>` : '<p class="studio-petit">Aucun module : créez le premier, tout le reste s\'y range.</p>'}${surfaceNouveauModule(f)}${surfaceModuleDuCatalogue(f)}${surfaceVersionsDuCatalogue(f)}`)}
${section('menu', 'Menu de l\'application', surfacesMenu(f))}
${section('connexion', 'Qui se connecte', `<p class="studio-petit">${echapper(f.connexion?.entite ? personne?.label ?? `${f.connexion.entite}, par « ${f.connexion.login} »` : 'Pas encore dit : sans cela, aucune personne ne peut ouvrir l\'application.')}</p>${surfaceConnexion(f)}`)}
${section('apparence', 'Apparence', surfaceApparence(f))}
${section('capacites', 'Capacités', tableCapacites(f))}</div>`;
}

function tableCapacites(f) {
  const capacites = etat.projet.capacites ?? [];
  const lignes = capacites.map((c) => {
    const etatCapacite = !c.verifiee ? 'déclarée, non vérifiée' : c.activee ? 'activée' : 'non activée';
    return `  ${cellule(c.label ?? c.capacite)} | ${c.activee ? '<wf-badge variant="success">' : '<wf-badge variant="neutral">'}${etatCapacite}</wf-badge> | ${gestesCapacite(f, c)} | ${c.usages || '—'} | ${c.origine === 'noyau' ? 'plateforme' : 'catalogue'}`;
  });
  const { differees } = etat.projet;
  return `<p class="studio-petit">Ce que l'application sait faire de plus. Une capacité activée peut demander quelque chose à l'exploitation : le bon de livraison le dit.${differees ? ` ${pluriel(differees, 'notion acceptée sans effet', 'notions acceptées sans effet')} dans l'application : voir les anomalies.` : ''}</p>
${surfaceCapacite(f, capacites)}
<wf-table columns="Capacité|État|Action|Usages|Origine" data-table-capacites>
${lignes.join('\n')}
</wf-table>
${porteesSansEffet(etat.projet)}`;
}

/**
 * Portées sans effet (relevé du validateur, cloisonnement par structure) : un rôle qui a une portée sans lire,
 * écrire ni être désigné sur aucun objet cloisonné ; elle demande pourtant dataScope/1 à la cible.
 */
function porteesSansEffet(p) {
  const liste = p.porteesSansEffet ?? [];
  if (!liste.length) return '';
  const texte = (x) => (typeof x.scope === 'object' && x.scope ? `niveau ${x.scope.level}` : String(x.scope));
  return `<wf-alert variant="info" title="${echapper(pluriel(liste.length, 'portée sans effet', 'portées sans effet'))}" data-portees-sans-effet>${echapper(liste.map((x) => `rôle ${x.role} (${texte(x)})`).join(', '))} : aucun objet cloisonné n'est lu, écrit ni désigné par ${liste.length > 1 ? 'ces rôles' : 'ce rôle'}, mais une portée se demande quand même à la cible. Retirez-la dans <a href="#/modele/droits">Droits</a> si elle n'a pas lieu d'être.</wf-alert>
`;
}
