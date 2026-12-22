// Studio, client : vue d'ensemble (à traiter, ce que décrit le modèle, qui fait quoi, capacités du projet).
import { cellule, echapper, entete, lienLigne, page, pluriel } from './commun.js';
import { etat, sansAssistant } from './etat.js';
import { carteBon, reservesOuvertes } from './vue-bon.js';
import { lienCellule, lienElement } from './modele.js';

/** Noms montrés par tuile de la vue d'ensemble. */
const TUILE = 3;

// ---- Vue d'ensemble -----------------------------------------------------------------------------

export function vueAccueil() {
  const p = etat.projet;
  const tous = (f) => p.modules.flatMap(f);
  const enAttente = etat.propositions.filter((x) => x.statut === 'en attente');
  const v = p.validation;
  const demande = etat.projetWeb?.droit === 'responsable' ? etat.projetWeb.demande : null;
  const aTraiter = [
    ...(demande ? [lienLigne('#/publier', 'inbox', `${demande.par.nom} demande la publication`, `« ${demande.phrase} »`, true)] : []),
    ...enAttente.map((x) => lienLigne(`#/propositions/${x.id}`, 'inbox', `Relire la proposition ${x.id}`, [x.demande, x.aTrancher ? `${pluriel(x.aTrancher, 'point')} à trancher` : 'aucun point à trancher', x.introduites ? pluriel(x.introduites, 'anomalie introduite', 'anomalies introduites') : ''].filter(Boolean).join(' · '), true)),
    ...(v.erreurs ? [lienLigne('#/anomalies', 'warning', `Corriger ${pluriel(v.erreurs, 'erreur')}`, 'Le modèle ne peut pas être publié tant qu\'il en reste.')] : []),
    ...(p.bon?.conforme && !p.bon.perime && !p.bon.enCours && p.bon.lues < p.bon.total ? [lienLigne('#/bon', 'check', `${pluriel(p.bon.total - p.bon.lues, 'réserve')} à lire`, 'La signature du bon de livraison attend cette lecture.')] : []),
    ...(p.brouillon ? [lienLigne('#/brouillon', 'git-branch', `Brouillon « ${p.brouillon.nom} »`, `${pluriel(p.brouillon.etapes ?? 0, 'étape')} · à essayer, puis publier ou abandonner`)] : []),
    ...(p.besoin?.aConfirmer ? [lienLigne('#/besoin', 'list-check', `${pluriel(p.besoin.aConfirmer, 'hypothèse')} à confirmer`, 'Ce que l\'assistant a supposé : à confirmer ou à rejeter.')] : []),
    ...(etat.conversation?.statut === 'en cours' ? [lienLigne('#/assistant', 'message', 'L\'assistant travaille', etat.conversation.demande ?? '')] : []),
  ];
  const entites = tous((m) => m.entites.map((e) => ({ ...e, element: { sorte: 'entite', module: m.nom, nom: e.nom } })));
  const fcts = tous((m) => m.fonctionnalites.map((f) => ({ ...f, module: m.nom })));
  const cycles = tous((m) => (m.cycles ?? []).map((c) => ({ ...c, element: { sorte: 'cycle', module: m.nom, fonctionnalite: c.fonctionnalite, nom: c.nom } })));
  // Rôles : les rôles applicatifs du projet s'il en déclare, sinon les rôles de module (comme le compteur du menu).
  const applicatifs = (p.rolesApplicatifs ?? []).map((r) => ({ ...r, element: { sorte: 'roleApplicatif', nom: r.nom } }));
  const roles = applicatifs.length ? applicatifs : tous((m) => m.roles.map((r) => ({ ...r, element: { sorte: 'role', module: m.nom, nom: r.nom } })));
  const titreRoles = applicatifs.length ? (roles.length > 1 ? 'Rôles applicatifs' : 'Rôle applicatif') : (roles.length > 1 ? 'Rôles' : 'Rôle');
  // Tuile bornée (décision 2) : le nombre, trois noms en liens, puis « et N autres » vers la vue (jamais la liste entière).
  const tuile = (nombre, titre, items, vue, texte = (x) => x.label) => {
    const premiers = items.slice(0, TUILE).map((x) => (x.element ? lienElement(x.element, texte(x)) : echapper(texte(x)))).join(', ');
    const reste = items.length - TUILE;
    return `<div class="studio-tuile" data-tuile="${echapper(vue ?? titre)}"><span class="studio-nombre">${nombre}</span><strong>${vue ? `<a href="#/modele/${vue}">${echapper(titre)}</a>` : echapper(titre)}</strong><span class="studio-petit">${premiers || '—'}${reste > 0 ? `${premiers ? ', ' : ''}${vue ? `<a href="#/modele/${vue}">${echapper(`et ${pluriel(reste, 'autre')}`)}</a>` : echapper(`et ${pluriel(reste, 'autre')}`)}` : ''}</span></div>`;
  };
  // Qui fait quoi : un tableau par module ; avec plusieurs modules, chacun replié (le premier ouvert), pour que la
  // vue d'ensemble reste bornée quelle que soit la taille du modèle.
  const tableQui = (m) => `<wf-table columns="Fonctionnalité|Écrans|Rôles qui y ont accès" empty="Aucune fonctionnalité">
${m.fonctionnalites.map((f) => `  ${cellule(f.label)} | ${f.ecrans} | ${m.roles.filter((r) => r.fonctionnalites.includes(f.nom)).map((r) => lienCellule({ sorte: 'role', module: m.nom, nom: r.nom }, r.label)).join(', ') || '—'}`).join('\n')}
</wf-table>${m.enumerations.length ? `<p class="studio-petit">Listes de valeurs : ${echapper(m.enumerations.join(', '))}</p>` : ''}`;
  const quiFaitQuoi = p.modules.length > 1
    ? p.modules.map((m, i) => `<wf-accordion title="${echapper(`Module ${m.label}`)}" subtitle="${echapper(`${pluriel(m.fonctionnalites.length, 'fonctionnalité')}, ${pluriel(m.roles.length, 'rôle')}`)}"${i === 0 ? ' open' : ''} data-qui-module="${echapper(m.nom)}">${tableQui(m)}</wf-accordion>`).join('\n')
    : p.modules.map(tableQui).join('\n');
  const sousTitre = [p.modules.length > 1 ? `Modules ${p.modules.map((m) => m.label).join(', ')}` : `Module ${p.modules[0]?.label ?? '—'}`, p.app.version && `version ${p.app.version}`, p.app.catalogue.length && `catalogue ${p.app.catalogue.join(', ')}`].filter(Boolean).join(' · ');
  const arrivee = etat.projetWeb && !etat.projetWeb.version && !etat.projetWeb.archive ? parOuCommencer(etat.projetWeb, cycles.length > 0) : '';
  return page(`${entete(p.app.label ?? p.app.nom ?? 'Projet', arrivee ? 'Nouveau projet, jamais publié' : sousTitre)}
${etat.projetWeb?.archive ? '<section class="studio-note" aria-labelledby="studio-archive"><h2 id="studio-archive">Ce projet est archivé</h2><p>Vous pouvez le lire, l\'essayer et exporter ses versions. Pour le modifier, demandez à l\'administrateur du studio de le rouvrir.</p></section>\n' : ''}${arrivee || `${carteBon(p)}
`}<section class="studio-section" aria-labelledby="studio-a-traiter"><h2 id="studio-a-traiter">À traiter</h2>
${aTraiter.length ? `<div class="studio-liste">${aTraiter.join('')}</div>` : `<p class="studio-petit">Rien à traiter : aucune proposition en attente, aucune erreur. ${etat.projetWeb?.archive ? '' : sansAssistant() ? 'Les fiches du groupe « Modèle » se modifient directement.' : 'Écrivez une demande à l\'assistant pour faire évoluer l\'application.'}</p>`}
</section>
${reservesOuvertes(p)}<section class="studio-section" aria-labelledby="studio-modele"><h2 id="studio-modele">Ce que décrit le modèle</h2>
<div class="studio-tuiles">
  ${tuile(entites.length, entites.length > 1 ? 'Objets gérés' : 'Objet géré', entites, 'objets')}
  ${tuile(fcts.length, fcts.length > 1 ? 'Fonctionnalités' : 'Fonctionnalité', fcts, null)}
  ${tuile(cycles.length, cycles.length > 1 ? 'Cycles de vie' : 'Cycle de vie', cycles, 'cycles', (c) => `${c.label} (${pluriel(c.etats, 'état')})`)}
  ${tuile(roles.length, titreRoles, roles, 'droits')}
</div>
</section>
<section class="studio-section" aria-labelledby="studio-qui"><h2 id="studio-qui">Qui fait quoi</h2>
${quiFaitQuoi}
</section>
${carteCapacites(p)}`);
}

/** Studio Web : un projet jamais publié dit par où commencer, selon son point de départ (maquette UX-E). */
function parOuCommencer({ depart, droit }, aUnCycle) {
  const vide = depart === 'vide';
  const lignes = vide
    ? [['#/besoin', 'list-check', 'Écrire le besoin', 'Ce que l\'application doit permettre, en quelques phrases.'], ['#/modele/objets', 'box', 'Créer un premier objet géré', 'Ce que l\'on suit : une demande, un matériel, un dossier.'], ['#/modele/ecrans', 'monitor', 'Créer un écran', 'Une liste ou une fiche, à partir de l\'objet.']]
    : [['#/modele/objets', 'box', 'Relire les objets gérés', 'Renommez-les et ajustez leurs attributs.'], aUnCycle ? ['#/modele/cycles', 'flow', 'Relire le cycle de vie', 'Les états, et qui valide.'] : ['#/modele/ecrans', 'monitor', 'Relire les écrans', 'Ce que chacun voit et saisit.'], ['#/modele/droits', 'shield', 'Relire les droits', 'Qui voit et fait quoi dans l\'application.']];
  return `<section class="studio-section" aria-labelledby="studio-commencer" data-arrivee><h2 id="studio-commencer">Par où commencer</h2>
<p>${vide ? 'Le projet est vide. Voici dans quel ordre commencer ; rien n\'est obligatoire.' : `Le contenu ${depart === 'importe' ? 'du fichier importé' : 'du modèle de départ'} est copié dans votre brouillon. Il est à vous : adaptez-le librement.`}</p>
<div class="studio-liste">${lignes.map((l) => lienLigne(...l)).join('')}</div>
<p class="studio-petit">Tout s'enregistre dans le brouillon. Quand il vous convient, publiez une première version.${droit === 'responsable' ? ' Vous êtes responsable du projet.' : ''}</p></section>
`;
}

const NIVEAUX_CAPACITE = { default: 'par défaut', onDemand: 'au besoin', core: 'cœur' };
/**
 * Carte « Capacités du projet » (docs/conception-capacites.md, section 9) : chaque capacité disponible, son
 * niveau, son origine, son état et ses usages ; une capacité s'active ou se désactive sur la page « Application »,
 * ou par une proposition, jamais ici.
 */
function carteCapacites(p) {
  const capacites = p.capacites ?? [];
  if (!capacites.length) return '';
  const etatCapacite = (c) => {
    if (!c.verifiee) return 'déclarée, non vérifiée (sans le catalogue)';
    if (c.origine === 'catalogue') return c.activee ? 'activée' : 'disponible, non activée';
    if (c.activee) return c.source === 'activations' ? 'activée (écrit dans le manifeste)' : 'activée (par défaut)';
    return c.source === 'activations' ? 'désactivée : interdite dans le modèle ; l\'application garde ses routes' : 'non activée (au besoin)';
  };
  const lignes = capacites.map((c) => `  ${cellule(c.label ?? c.capacite)} <span class="studio-petit">${cellule(c.capacite)}</span> | ${cellule(NIVEAUX_CAPACITE[c.level] ?? '—')} | ${c.origine === 'noyau' ? 'plateforme' : 'catalogue'} | ${c.activee ? '<wf-badge variant="success">' : '<wf-badge variant="neutral">'}${cellule(etatCapacite(c))}</wf-badge> | ${c.usages ? pluriel(c.usages, 'usage') : '—'}`);
  return `<section class="studio-section" aria-labelledby="studio-capacites" data-capacites><h2 id="studio-capacites">Capacités du projet</h2>
<wf-table columns="Capacité|Niveau|Origine|État|Usages">
${lignes.join('\n')}
</wf-table>
<p class="studio-petit">Une capacité s'active ou se désactive sur la page <a href="#/modele/application">Application</a>, ou par une proposition de l'assistant que vous acceptez ; une capacité « au besoin » demande quelque chose à l'exploitation (le bon de livraison le dit).${p.differees ? ` ${pluriel(p.differees, 'notion acceptée sans effet', 'notions acceptées sans effet')} dans l'application de référence : voir les informations du validateur.` : ''}</p>
${porteesSansEffet(p)}</section>`;
}

/**
 * Portées sans effet (relevé du validateur, cloisonnement par structure) : un rôle qui a une portée sans lire,
 * écrire ni être désigné sur aucune entité cloisonnée ; elle demande pourtant dataScope/1 à la cible.
 */
function porteesSansEffet(p) {
  const liste = p.porteesSansEffet ?? [];
  if (!liste.length) return '';
  const texte = (x) => (typeof x.scope === 'object' && x.scope ? `niveau ${x.scope.level}` : String(x.scope));
  return `<wf-alert variant="info" title="${echapper(pluriel(liste.length, 'portée sans effet', 'portées sans effet'))}" data-portees-sans-effet>${echapper(liste.map((x) => `rôle ${x.role} (${texte(x)})`).join(', '))} : aucune entité cloisonnée n'est lue, écrite ni désignée par ${liste.length > 1 ? 'ces rôles' : 'ce rôle'}, mais une portée demande quand même la capacité d'exécution dataScope/1 à la cible. Retirez-la (definirPortee, portée null) si elle n'a pas lieu d'être.</wf-alert>
`;
}
