// Studio, client : vue « Droits » du groupe « Modèle » (décision 8 de docs/conception-studio-echelle.md, forme 8a).
// Colonne d'objet : les rôles applicatifs (groupe « Application », adresses @application) puis les rôles de chaque
// module. Dans le détail, sans élément choisi : la matrice des rôles applicatifs (fonctionnalités en lignes,
// repliées par module, un seul module déplié à la fois ; rôles applicatifs en colonnes ; chaque case dit l'accès et
// le rôle de module qui le donne) ; un projet sans rôle applicatif s'ouvre sur la matrice de son premier module.
// Sinon la fiche d'un rôle, celle d'un rôle applicatif (sa colonne, puis la portée et la condition de chacun de ses
// rôles de module), ou la matrice d'un module (rôles et fonctionnalités, avec « Portée » et « Paramètres » quand un
// rôle du module en porte, puis niveaux d'accès aux objets). Surfaces de saisie : surfaces-droits.js (chantier 13,
// étape 7) : cases de la matrice d'un module, portée, droits sur les paramètres et sur les objets, rôles et rôles
// applicatifs.
import { APPLICATION } from '../adresses.js';
import { cellule, echapper, elementListe, pluriel } from './commun.js';
import { etat, route, sansAssistant } from './etat.js';
import {
  blocUtilisePar, boutonProposer, colonneObjets, enteteFiche, erreurDeFiche, ficheDe, ficheEnChargement, ficheIntrouvable, libelleModule, lienCellule, lienElement, ligneObjet, listeEtFiche,
  listeLiens, modulesIndex,
} from './modele.js';
import { AIDE_MODIFICATIONS, surfacesDroits, surfacesRole, surfacesRoleApplicatif, surfacesRolesApplicatifs } from './surfaces-droits.js';
import { lienExpliquer, ongletsDroits, vueExplication } from './vue-explication.js';
import { badgeReserve, caseParametres, caseReprises, caseRemplacements, casePortee, colonnesDroits } from './vues-metier.js';

const applicatifs = () => etat.index?.rolesApplicatifs ?? [];

export function fichesDroits(r) {
  const e = r.element;
  if (e?.sorte === 'explication') return [];
  if (e?.sorte === 'role') return [{ sorte: 'role', module: e.module, nom: e.nom }];
  if (e?.sorte === 'roleApplicatif') return [{ sorte: 'roleApplicatif', nom: e.nom }];
  if (e?.sorte === 'droits') return [{ sorte: 'droits', module: e.module }];
  if (r.adresseInvalide) return [];
  if (applicatifs().length) return [{ sorte: 'droitsApplication' }];
  // Sans rôle nulle part, le premier module local : sa matrice, vide, offre « Ajouter un rôle ».
  const m = modulesIndex().find((x) => x.roles.length) ?? modulesIndex().find((x) => !x.catalogue);
  return m ? [{ sorte: 'droits', module: m.nom }] : [];
}

/**
 * Fiches que lit la vue : celles de fichesDroits, plus, quand la surface de l'accès d'un rôle à un objet est ouverte
 * sur la matrice d'un module, la fiche de ce rôle (sa définition, les champs des objets, les filtres), relue comme
 * les autres après chaque écriture.
 */
export function fichesDroitsALire(r) {
  const fiches = fichesDroits(r);
  const droits = fiches.find((f) => f.sorte === 'droits');
  const [, role] = etat.panneau?.startsWith('acces:') ? etat.panneau.split(':') : [];
  // Sans rôle applicatif, la matrice d'un module offre de créer le premier : la fiche de leur matrice donne ses choix.
  if (droits && !applicatifs().length) fiches.push({ sorte: 'droitsApplication' });
  return droits && role ? [...fiches, { sorte: 'role', module: droits.module, nom: role }] : fiches;
}

export function vueDroits() {
  const r = route();
  const e = r.element;
  if (e?.sorte === 'explication') return vueExplication();
  const app = applicatifs();
  const groupes = [
    ...(app.length ? [{
      cle: APPLICATION, titre: 'Application (rôles applicatifs)', nombre: String(app.length),
      lignes: app.map((x) => ({ html: ligneObjet({ element: { sorte: 'roleApplicatif', nom: x.nom }, titre: x.label, detail: x.label !== x.nom ? x.nom : '', actif: e?.sorte === 'roleApplicatif' && e.nom === x.nom }) })),
    }] : []),
    ...modulesIndex().filter((m) => m.roles.length).map((m) => ({
      cle: m.nom, titre: m.label, nombre: String(m.roles.length),
      lignes: m.roles.map((x) => ({ html: ligneObjet({ element: { sorte: 'role', module: m.nom, nom: x.nom }, titre: x.label, detail: pluriel((x.fonctionnalites ?? []).length, 'fonctionnalité'), actif: e?.sorte === 'role' && e.module === m.nom && e.nom === x.nom }) })),
    })),
  ];
  const roles = modulesIndex().reduce((n, m) => n + m.roles.length, 0);
  const ouvert = e?.sorte === 'roleApplicatif' ? APPLICATION : e?.module ?? (app.length ? APPLICATION : modulesIndex()[0]?.nom);
  const colonne = colonneObjets({
    vue: 'droits', titre: 'Droits', compte: `${app.length ? `${pluriel(app.length, 'rôle applicatif', 'rôles applicatifs')}, ` : ''}${pluriel(roles, 'rôle')} de module`, groupes, ouvert,
    vide: '<wf-empty title="Aucun rôle" icon="shield">Le modèle ne déclare encore aucun rôle : ajoutez le premier depuis la matrice du module.</wf-empty>',
  });
  return listeEtFiche('droits', colonne, `${ongletsDroits('matrice')}${detailDroits(r)}`, 'Droits choisis');
}

function detailDroits(r) {
  if (r.adresseInvalide) return ficheIntrouvable('Cette adresse ne désigne aucun élément.');
  const fiches = fichesDroits(r);
  if (!fiches.length) return '<wf-empty title="Aucun rôle" icon="shield">Le modèle ne déclare encore aucun rôle.</wf-empty>';
  const rendu = (f) => {
    const x = ficheDe(f);
    if (!x) return ficheEnChargement();
    if (x.erreur) return erreurDeFiche(x);
    return { role: ficheRole, roleApplicatif: ficheRoleApplicatif, droits: carteDroits, droitsApplication: matriceApplication }[f.sorte](x);
  };
  return fiches.length > 1 ? `<div class="studio-vues">${fiches.map(rendu).join('\n')}</div>` : rendu(fiches[0]);
}

/** Modules locaux sans rôle, où en ajouter un : la colonne ne liste que ceux qui en ont. */
function autresModules(module) {
  const autres = modulesIndex().filter((x) => x.nom !== module && !x.roles.length && !x.catalogue);
  return autres.length ? `<p class="studio-petit" data-autres-modules-droits>Modules encore sans rôle : ${autres.map((x) => lienElement({ sorte: 'droits', module: x.nom }, x.label)).join(', ')}.</p>` : '';
}

/** Section « Rôles applicatifs » d'un projet qui n'en a pas encore : ce qu'ils sont, et de quoi créer le premier. */
function premierRoleApplicatif(d) {
  if (!d || d.erreur) return '';
  return `<wf-heading level="3" title="Rôles applicatifs" subtitle="Ce que porte une personne : un rôle applicatif réunit des rôles de module"></wf-heading>
  <p class="studio-petit">Aucun pour l'instant : sans eux, aucune personne du jeu d'essai n'a de droit.</p>
  ${surfacesRolesApplicatifs(d)}`;
}

/** Module déplié dans la matrice des rôles applicatifs : celui que l'analyste a choisi, sinon le premier. */
export function moduleDeplie(modules) {
  return modules.find((m) => m.module === etat.matriceDepliee)?.module ?? modules[0]?.module ?? null;
}

/** Case de la matrice des rôles applicatifs : l'accès, et le rôle de module qui le donne. */
const caseAcces = (rangs, roles) => (rangs.length ? cellule(`Oui : ${rangs.map((i) => roles[i]?.label ?? '?').join(', ')}`) : '—');

/**
 * Matrice des rôles applicatifs (décision 8, forme 8a) : fonctionnalités en lignes, repliées par module, un seul
 * module déplié à la fois (bouton aria-expanded par module) ; rôles applicatifs en colonnes. La table défile en
 * largeur dans son cadre, nommé et atteignable au clavier (cadre.js, nommerReperes). Ni portée ni paramètres : ce
 * sont des propriétés d'un rôle de module, lues dans la matrice du module et la fiche du rôle applicatif.
 */
function matriceApplication(d) {
  const deplie = moduleDeplie(d.modules);
  const colonnes = ['Fonctionnalité', ...d.colonnes.map((c) => c.label)];
  const modules = d.modules.map((m) => {
    const ouvert = m.module === deplie;
    const id = `studio-matrice-${m.module.replace(/[^\w-]/g, '_')}`;
    const tete = `<button type="button" class="studio-matrice-bascule" data-action="deplier-matrice" data-module="${echapper(m.module)}" aria-expanded="${ouvert}"${ouvert ? ` aria-controls="${id}"` : ''}><span class="studio-matrice-chevron" aria-hidden="true"></span><strong>${echapper(m.label)}</strong> <span class="studio-petit">${echapper(pluriel(m.fonctionnalites.length, 'fonctionnalité'))}</span></button>`;
    const table = ouvert ? `<div id="${id}" class="studio-matrice-corps">
  <wf-table columns="${echapper(colonnes.map(elementListe).join('|'))}" data-matrice-application-table>
${m.fonctionnalites.map((f) => `    ${cellule(f.label)} | ${f.cases.map((c) => caseAcces(c, m.roles)).join(' | ')}`).join('\n')}
  </wf-table>
  <p class="studio-petit">${m.catalogue ? echapper(`Rôles du module du catalogue ${m.module}.`) : `${lienElement({ sorte: 'droits', module: m.module }, `Matrice du module ${m.label}`)} : rôles de module, portée, paramètres et accès aux objets.`}</p>
</div>` : '';
    return `<div class="studio-matrice-module" data-matrice-module="${echapper(m.module)}"${ouvert ? ' data-deplie' : ''}>${tete}${table}</div>`;
  }).join('\n');
  const sans = d.sansRoleApplicatif?.length
    ? `<p class="studio-petit" data-sans-role-applicatif>${echapper(`Rôles de module qu'aucun rôle applicatif ne réunit : ${d.sansRoleApplicatif.map((x) => `${x.label} (${libelleModule(x.module)})`).join(', ')}.`)}</p>` : '';
  return `<div class="studio-fiche" data-matrice-application>
${enteteFiche('Qui fait quoi', echapper(`${pluriel(d.colonnes.length, 'rôle applicatif', 'rôles applicatifs')} en colonnes, fonctionnalités en lignes`))}
${surfacesRolesApplicatifs(d)}
${proposerRolesApplicatifs(d.colonnes)}
<p class="studio-petit">Chaque case dit si le rôle applicatif ouvre la fonctionnalité, et par quel rôle de module. Dépliez un module pour lire ses fonctionnalités.</p>
<div class="studio-matrice">${modules}</div>
${sans}
</div>`;
}

/**
 * « Proposer un changement » pour chaque rôle applicatif de la matrice transverse (section 14 de la conception de
 * l'édition directe) : un bouton par colonne, nommé par le rôle.
 */
function proposerRolesApplicatifs(colonnes) {
  if (!colonnes?.length || sansAssistant()) return '';
  const boutons = colonnes.map((c) => {
    const element = { sorte: 'roleApplicatif', nom: c.nom, libelle: `Rôle applicatif ${c.label}` };
    return `<button type="button" class="studio-proposer" data-action="proposer" data-element="${echapper(JSON.stringify(element))}" aria-label="${echapper(`Proposer un changement : ${element.libelle}`)}"><wf-icon name="message"></wf-icon><span>${echapper(c.label)}</span></button>`;
  }).join('');
  return `<div class="studio-proposer-roles" role="group" aria-label="Proposer un changement à un rôle applicatif" data-proposer-roles><span class="studio-petit">Proposer un changement :</span>${boutons}</div>`;
}

/** Matrice d'un module : rôles et fonctionnalités (avec « Portée » et « Paramètres » si un rôle en porte), puis niveaux d'accès de chaque rôle à chaque objet. */
function carteDroits(d) {
  const m = d.fonctionnalites;
  const s = surfacesDroits(d);
  // Portée : une liste par rôle quand le cloisonnement est activé (sinon, la phrase de la portée écrite).
  const avecPortee = m.avecPortee || Boolean(s?.casePortee);
  const colonnes = ['Rôle', ...(avecPortee ? ['Portée'] : []), ...(m.avecParametres ? ['Paramètres'] : []), ...(m.avecReprises ? ['Reprises'] : []), ...(m.avecRemplacements ? ['Remplacements'] : []), ...m.colonnes.map((c) => c.label), ''];
  const portee = (l) => (s?.casePortee ? s.casePortee(l) : casePortee(l));
  const cases = (l) => l.cases.map((c, i) => (s ? s.caseFonctionnalite(l, c, i) : (c.apres ? 'Oui' : '—'))).join(' | ');
  const matrice = m.lignes.map((l) => `    ${lienCellule({ sorte: 'role', module: d.module, nom: l.role }, l.label)}${avecPortee ? `${l.reserve ? badgeReserve(l) : ''} | ${portee(l)}` : ''}${m.avecParametres ? ` | ${caseParametres(l)}` : ''}${m.avecReprises ? ` | ${caseReprises(l)}` : ''}${m.avecRemplacements ? ` | ${caseRemplacements(l)}` : ''} | ${cases(l)} | ${boutonProposer({ sorte: 'role', module: d.module, nom: l.role, libelle: `Rôle ${l.label}` }).replace(/\|/g, '\\|')}`);
  const entites = d.entites.map((e) => `<div class="studio-droits-entite" data-modele-droits-entite="${echapper(`${d.module}:${e.entite}`)}">
  <div class="studio-detail-modele-tete"><wf-heading level="3" title="${echapper(`Accès à ${e.label}`)}" subtitle="${echapper(`${d.module}:${e.entite} · par rôle`)}"></wf-heading>${boutonProposer({ sorte: 'droits', module: d.module, nom: e.entite, libelle: `Droits sur ${e.label}` })}</div>
  <wf-table columns="${echapper(['Rôle', ...colonnesDroits(e.suivie).map(([, t]) => t), ''].join('|'))}">
${e.lignes.map((l) => `    ${cellule(l.label)} | ${colonnesDroits(e.suivie).map(([k]) => (k === 'modifications' && s ? s.caseModifications(e, l) : cellule(l.apres?.[k] ?? '—'))).join(' | ')}  | ${l.apres ? `${s ? s.boutonAcces(e.entite, l) : ''}${lienExpliquer(`${d.module}:${l.role}`, `${d.module}:${e.entite}`, `${l.label}, ${e.label}`)}` : ''}`).join('\n')}
  </wf-table>
  ${e.suivie ? `<p class="studio-petit" data-note-modifications>${echapper(AIDE_MODIFICATIONS)}</p>` : ''}
  ${s ? s.surfaceAcces(e.entite) : ''}
</div>`).join('\n');
  const retour = applicatifs().length ? `<p class="studio-petit">${lienElement({ sorte: 'droitsApplication' }, 'Qui fait quoi : matrice des rôles applicatifs')}</p>` : '';
  // Le premier rôle applicatif se crée ici, tant que la matrice qui les réunit n'a pas de quoi s'ouvrir.
  const premier = !applicatifs().length && m.lignes.length && s ? premierRoleApplicatif(ficheDe({ sorte: 'droitsApplication' })) : '';
  return `<wf-card title="${echapper(`Droits : ${d.label}`)}" subtitle="${echapper(`module ${d.module} : rôles de module et ce qu'ils ouvrent`)}" data-modele-droits="${echapper(d.module)}">
  ${retour}
  ${s ? `<div class="studio-actions-fiche est-droite">${s.menu}</div>${s.tete}` : ''}
  <wf-heading level="3" title="Rôles et fonctionnalités" subtitle="${s ? 'Cochez une case pour ouvrir une fonctionnalité à un rôle' : 'Qui accède à quoi'}"></wf-heading>
  <wf-table columns="${echapper(colonnes.map(elementListe).join('|'))}" data-matrice-modele>
${matrice.join('\n')}
  </wf-table>
  ${s && !m.lignes.length ? `<div class="studio-actions">${s.premierRole}</div>` : ''}
  ${premier}
  ${autresModules(d.module)}
  ${s?.tableParametres ?? ''}
  <wf-heading level="3" title="Niveaux d'accès aux objets" subtitle="Accès, opérations permises, données visibles et attributs masqués, pour chaque rôle"></wf-heading>
  ${entites || '<p class="studio-petit">Aucun objet dans ce module.</p>'}
</wf-card>`;
}

function ficheRole(f) {
  const element = { sorte: 'role', module: f.module, nom: f.nom, libelle: `Rôle ${f.label}` };
  const s = surfacesRole(f);
  const fcts = (f.fonctionnalites ?? []).map((x) => `<li>${echapper(x.label)} <span class="studio-petit">${echapper(x.nom)}</span></li>`).join('');
  // « Données visibles » filtrées par une règle nommée : la case mène à la fiche de la règle.
  const caseAcces = (x, k) => (k === 'filtre' && x.filtreRegle ? lienCellule({ sorte: 'regle', ...x.filtreRegle }, x.filtre ?? x.filtreRegle.label) : cellule(x[k] ?? '—'));
  const colonnes = colonnesDroits((f.entites ?? []).some((x) => x.modifications));
  const objets = (f.entites ?? []).map((x) => `    ${lienCellule({ sorte: 'entite', module: f.module, nom: x.entite }, x.label)} | ${colonnes.map(([k]) => caseAcces(x, k)).join(' | ')} | ${s ? s.boutonAcces(x.entite) : ''}${lienExpliquer(`${f.module}:${f.nom}`, `${f.module}:${x.entite}`, x.label)}`);
  const params = (f.parametres ?? []).map((x) => ({ element: { sorte: 'parametre', module: f.module, nom: x.nom }, titre: x.label }));
  const rattachement = [
    f.reserve && `<dt>Condition</dt><dd><span class="studio-etiquette est-neutre" data-reserve>${echapper(f.reserve)}</span></dd>`,
    f.portee && `<dt>Portée</dt><dd data-portee>${echapper(f.portee)}</dd>`,
  ].filter(Boolean).join('');
  return `<div class="studio-fiche" data-modele-role="${echapper(`${f.module}:${f.nom}`)}">
${enteteFiche(`Rôle « ${f.label} »`, `${echapper(`${f.module}:${f.nom}`)} · ${lienElement({ sorte: 'droits', module: f.module }, `droits du module ${libelleModule(f.module)}`)}`, s ? `<div class="studio-actions-fiche">${s.menu}${boutonProposer(element)}</div>` : boutonProposer(element))}
${s?.tete ?? ''}
${f.description ? `<p class="studio-phrase">${echapper(f.description)}</p>` : ''}
${rattachement ? `<dl class="studio-definitions">${rattachement}</dl>` : ''}
${s?.proprietes ?? ''}
<h3>Fonctionnalités</h3>
${s?.fonctionnalites || (fcts ? `<ul class="studio-liens" data-fonctionnalites-role>${fcts}</ul>` : '<p class="studio-petit">Aucune fonctionnalité.</p>')}
<h3>Accès aux objets</h3>
<wf-table columns="${echapper(['Objet', ...colonnes.map(([, t]) => t), ''].join('|'))}" empty="Aucun accès déclaré" data-acces-role>
${objets.join('\n')}
</wf-table>
${s?.acces ?? ''}
${s?.remplacements ? `<h3>Remplacements</h3>${s.remplacements}` : ''}
${s?.parametres ? `<h3>Paramètres</h3>${s.parametres}` : params.length ? `<h3>Paramètres qu'il modifie</h3>${listeLiens(params)}` : ''}
${blocUtilisePar(f.utilisePar)}
</div>`;
}

/**
 * Fiche d'un rôle applicatif : ses rôles de module, chacun avec sa condition de rattachement et sa portée en phrase
 * (aucune portée résumée pour le rôle applicatif), puis sa colonne de la matrice transverse.
 */
function ficheRoleApplicatif(f) {
  const s = surfacesRoleApplicatif(f);
  const roles = (f.roles ?? []).map((x) => `<li data-role-inclus="${echapper(`${x.module}:${x.nom}`)}">${x.catalogue ? echapper(x.label) : lienElement({ sorte: 'role', module: x.module, nom: x.nom }, x.label)} <span class="studio-petit">${echapper([x.catalogue ? `${x.module}, catalogue` : libelleModule(x.module), x.reserve, x.portee && `portée : ${x.portee}`].filter(Boolean).join(' · '))}</span></li>`).join('');
  const phrases = (f.roles ?? []).filter((x) => x.reserve || x.portee).map((x) => x.phrase);
  const colonne = (f.fonctionnalites ?? []).map((m) => `<div class="studio-colonne-role" data-colonne-role="${echapper(m.module)}">
  <wf-heading level="3" title="${echapper(m.label)}" subtitle="${echapper(m.catalogue ? `module du catalogue ${m.module}` : `module ${m.module}`)}"></wf-heading>
  <wf-table columns="Fonctionnalité|Par le rôle de module">
${m.fonctionnalites.map((x) => `    ${cellule(x.label)} | ${x.roles.map((r) => (m.catalogue ? cellule(r.label) : lienCellule({ sorte: 'role', module: m.module, nom: r.nom }, r.label))).join(', ')}`).join('\n')}
  </wf-table>
</div>`).join('\n');
  return `<div class="studio-fiche" data-modele-role-applicatif="${echapper(f.nom)}">
${enteteFiche(`Rôle applicatif « ${f.label} »`, `${echapper(`rôle applicatif ${f.nom}`)} · ${lienElement({ sorte: 'droitsApplication' }, 'qui fait quoi')}`, `<div class="studio-actions-fiche">${s?.menu ?? ''}${boutonProposer({ sorte: 'roleApplicatif', nom: f.nom, libelle: `Rôle applicatif ${f.label}` })}</div>`)}
${s?.tete ?? ''}
${f.description ? `<p class="studio-phrase">${echapper(f.description)}</p>` : ''}
${s?.proprietes ?? ''}
${phrases.length ? `<p class="studio-phrase" data-portees-role-applicatif>${echapper(`${phrases.join(' ; ')}.`)}</p>` : ''}
<h3>Rôles de module qu'il réunit</h3>
${roles ? `<ul class="studio-liens" data-roles-inclus>${roles}</ul>` : '<p class="studio-petit">Aucun rôle de module.</p>'}
<h3>Ce qu'il ouvre</h3>
${colonne || '<p class="studio-petit">Aucune fonctionnalité.</p>'}
</div>`;
}
