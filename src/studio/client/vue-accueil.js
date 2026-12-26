// Studio, client : vue d'ensemble (à traiter, ce que décrit le modèle, qui fait quoi), et par où commencer tant que l'application
// n'est pas utilisable.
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
    ...(p.besoin?.aConfirmer ? [lienLigne('#/besoin', 'list-check', `${pluriel(p.besoin.aConfirmer, 'hypothèse')} à confirmer`, 'Ce qui a été supposé : à confirmer ou à rejeter.')] : []),
    ...(etat.conversation?.statut === 'en cours' ? [lienLigne('#/assistant', 'message', 'L\'assistant travaille', etat.conversation.demande ?? '')] : []),
  ];
  const entites = tous((m) => m.entites.map((e) => ({ ...e, element: { sorte: 'entite', module: m.nom, nom: e.nom } })));
  const fcts = tous((m) => m.fonctionnalites.map((f) => ({ ...f, element: { sorte: 'fonctionnalite', module: m.nom, nom: f.nom } })));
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
${m.fonctionnalites.map((f) => `  ${lienCellule({ sorte: 'fonctionnalite', module: m.nom, nom: f.nom }, f.label)} | ${f.ecrans} | ${m.roles.filter((r) => r.fonctionnalites.includes(f.nom)).map((r) => lienCellule({ sorte: 'role', module: m.nom, nom: r.nom }, r.label)).join(', ') || '—'}`).join('\n')}
</wf-table>${m.enumerations.length ? `<p class="studio-petit">Listes de valeurs : ${echapper(m.enumerations.join(', '))}</p>` : ''}`;
  const quiFaitQuoi = p.modules.length > 1
    ? p.modules.map((m, i) => `<wf-accordion title="${echapper(`Module ${m.label}`)}" subtitle="${echapper(`${pluriel(m.fonctionnalites.length, 'fonctionnalité')}, ${pluriel(m.roles.length, 'rôle')}`)}"${i === 0 ? ' open' : ''} data-qui-module="${echapper(m.nom)}">${tableQui(m)}</wf-accordion>`).join('\n')
    : p.modules.map(tableQui).join('\n');
  const sousTitre = [p.modules.length > 1 ? `Modules ${p.modules.map((m) => m.label).join(', ')}` : `Module ${p.modules[0]?.label ?? '—'}`, p.app.version && `version ${p.app.version}`, p.app.catalogue.length && `catalogue ${p.app.catalogue.join(', ')}`].filter(Boolean).join(' · ');
  const nouveau = Boolean(etat.projetWeb && !etat.projetWeb.version);
  const etapes = etapesDeDepart(p);
  const incomplet = etapes.some((x) => !x.fait);
  const arrivee = etat.projetWeb?.archive ? ''
    : nouveau && etat.projetWeb.depart !== 'vide' ? quoiRelire(etat.projetWeb, cycles.length > 0)
      : incomplet || nouveau ? parOuCommencer(p, etapes) : '';
  return page(`${entete(p.app.label ?? p.app.nom ?? 'Projet', nouveau && arrivee ? 'Nouveau projet, jamais publié' : sousTitre)}
${etat.projetWeb?.archive ? '<section class="studio-note" aria-labelledby="studio-archive"><h2 id="studio-archive">Ce projet est archivé</h2><p>Vous pouvez le lire, l\'essayer et exporter ses versions. Pour le modifier, demandez à l\'administrateur du studio de le rouvrir.</p></section>\n' : ''}${arrivee}${!arrivee || (p.bon && !nouveau) ? `${carteBon(p)}
` : ''}<section class="studio-section" aria-labelledby="studio-a-traiter"><h2 id="studio-a-traiter">À traiter</h2>
${aTraiter.length ? `<div class="studio-liste">${aTraiter.join('')}</div>` : `<p class="studio-petit">Rien à traiter : aucune proposition en attente, aucune erreur. ${etat.projetWeb?.archive ? '' : sansAssistant() ? 'Les fiches du groupe « Modèle » se modifient directement.' : 'Écrivez une demande à l\'assistant pour faire évoluer l\'application.'}</p>`}
</section>
${reservesOuvertes(p)}<section class="studio-section" aria-labelledby="studio-modele"><h2 id="studio-modele">Ce que décrit le modèle</h2>
<div class="studio-tuiles">
  ${tuile(entites.length, entites.length > 1 ? 'Objets gérés' : 'Objet géré', entites, 'objets')}
  ${tuile(fcts.length, fcts.length > 1 ? 'Fonctionnalités' : 'Fonctionnalité', fcts, 'regles')}
  ${tuile(cycles.length, cycles.length > 1 ? 'Cycles de vie' : 'Cycle de vie', cycles, 'cycles', (c) => `${c.label} (${pluriel(c.etats, 'état')})`)}
  ${tuile(roles.length, titreRoles, roles, 'droits')}
</div>
</section>
<section class="studio-section" aria-labelledby="studio-qui"><h2 id="studio-qui">Qui fait quoi</h2>
${quiFaitQuoi}
</section>`);
}

/**
 * Ce qu'il faut pour qu'une application s'ouvre et serve à quelqu'un, dans l'ordre : { cle, titre, detail, href, icone, fait }.
 * `p.manques` (serveur) dit ce que les vues ne montrent pas : menu, connexion, personnes d'essai.
 */
export function etapesDeDepart(p) {
  const tous = (f) => p.modules.flatMap(f);
  const sans = (cle) => !(p.manques ?? []).includes(cle);
  const objets = tous((m) => m.entites).length;
  const fonctionnalites = tous((m) => m.fonctionnalites);
  const ecrans = fonctionnalites.reduce((n, f) => n + (f.ecrans ?? 0), 0);
  const roles = (p.rolesApplicatifs ?? []).length;
  return [
    { cle: 'module', icone: 'folder', titre: 'Créer un module', detail: 'Il réunit des objets, des fonctionnalités et des rôles qui vont ensemble.', href: '#/modele/application', fait: p.modules.length > 0, compte: pluriel(p.modules.length, 'module') },
    { cle: 'objet', icone: 'box', titre: 'Créer un premier objet géré', detail: 'Ce que l\'on suit : une demande, un matériel, un dossier.', href: '#/modele/objets', fait: objets > 0, compte: pluriel(objets, 'objet') },
    { cle: 'fonctionnalite', icone: 'list-check', titre: 'Créer une fonctionnalité', detail: 'Ce que l\'application permet de faire ; elle porte les écrans et le cycle de vie.', href: '#/modele/regles', fait: fonctionnalites.length > 0, compte: pluriel(fonctionnalites.length, 'fonctionnalité') },
    { cle: 'ecran', icone: 'monitor', titre: 'Créer un écran', detail: 'Une liste ou une fiche, à partir de l\'objet.', href: '#/modele/ecrans', fait: ecrans > 0, compte: pluriel(ecrans, 'écran') },
    { cle: 'droits', icone: 'shield', titre: 'Donner les droits', detail: 'Un rôle applicatif réunit ce qu\'une personne peut voir et faire.', href: '#/modele/droits', fait: roles > 0, compte: pluriel(roles, 'rôle applicatif', 'rôles applicatifs') },
    { cle: 'menu', icone: 'home', titre: 'Composer le menu', detail: 'Sans menu, personne n\'ouvre les écrans.', href: '#/modele/application', fait: sans('menu'), compte: 'le menu a ses entrées' },
    { cle: 'connexion', icone: 'user', titre: 'Dire qui se connecte', detail: 'L\'objet qui décrit les utilisateurs de l\'application.', href: '#/modele/application', fait: sans('connexion'), compte: 'la connexion est réglée' },
    { cle: 'personnes', icone: 'users', titre: 'Ajouter une personne d\'essai', detail: 'Elle ouvre l\'application quand vous l\'essayez.', href: '#/modele/essai', fait: sans('personnes'), compte: 'le jeu d\'essai a ses personnes' },
  ];
}

/** Par où commencer : les étapes, faites ou à faire, d'un projet qui n'est pas encore une application utilisable. */
function parOuCommencer(p, etapes) {
  const reste = etapes.filter((e) => !e.fait);
  const lignes = etapes.map((e) => `<li data-depart="${e.cle}" data-fait="${e.fait}">${lienLigne(e.href, e.fait ? 'check' : e.icone, e.titre, e.fait ? `Fait : ${e.compte}` : e.detail, e === reste[0])}</li>`);
  return `<section class="studio-section" aria-labelledby="studio-commencer" data-arrivee><h2 id="studio-commencer">Par où commencer</h2>
<p>${reste.length === etapes.length ? 'Le projet est vide. Voici dans quel ordre commencer.' : reste.length ? echapper(`${pluriel(etapes.length - reste.length, 'étape faite', 'étapes faites')} sur ${etapes.length}. La suite :`) : 'L\'application est prête à être essayée.'}</p>
<ol class="studio-liste studio-depart">${p.besoin ? '' : `<li data-depart="besoin">${lienLigne('#/besoin', 'edit', 'Écrire le besoin', 'Facultatif : ce que l\'application doit permettre, en quelques phrases.')}</li>`}${lignes.join('')}</ol>
<p class="studio-petit">Tout s'enregistre dans le brouillon.${etat.projetWeb ? ` Quand il vous convient, publiez une première version.${etat.projetWeb.droit === 'responsable' ? ' Vous êtes responsable du projet.' : ''}` : ''}</p></section>
`;
}

/** Studio Web : un projet jamais publié, parti d'un modèle ou d'un fichier, dit quoi relire (maquette UX-E). */
function quoiRelire({ depart, droit }, aUnCycle) {
  const lignes = [['#/modele/objets', 'box', 'Relire les objets gérés', 'Renommez-les et ajustez leurs attributs.'], aUnCycle ? ['#/modele/cycles', 'flow', 'Relire le cycle de vie', 'Les états, et qui valide.'] : ['#/modele/ecrans', 'monitor', 'Relire les écrans', 'Ce que chacun voit et saisit.'], ['#/modele/droits', 'shield', 'Relire les droits', 'Qui voit et fait quoi dans l\'application.']];
  return `<section class="studio-section" aria-labelledby="studio-commencer" data-arrivee><h2 id="studio-commencer">Par où commencer</h2>
<p>${`Le contenu ${depart === 'importe' ? 'du fichier importé' : 'du modèle de départ'} est copié dans votre brouillon. Il est à vous : adaptez-le librement.`}</p>
<div class="studio-liste">${lignes.map((l) => lienLigne(...l)).join('')}</div>
<p class="studio-petit">Tout s'enregistre dans le brouillon. Quand il vous convient, publiez une première version.${droit === 'responsable' ? ' Vous êtes responsable du projet.' : ''}</p></section>
`;
}
