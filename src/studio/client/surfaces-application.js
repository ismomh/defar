// Studio, client : surfaces de saisie de la page « Application » (studio utilisable sans l'assistant) : créer un module,
// prendre un module du catalogue ou ce qu'il fournit, activer ou désactiver une capacité, composer le menu, dire qui se
// connecte ; et, sur la fiche d'une fonctionnalité, ses entrées de menu. Composants : saisie.js. Les noms techniques
// laissés vides sont tirés des libellés (dérivation `nommer`), et les cases d'un formulaire sont réunies en liste
// (dérivation `listes`) : l'opération typée n'est jamais montrée.
import { echapper } from './commun.js';
import { etat } from './etat.js';
import { cleFiche } from './modele.js';
import { bandeauGarde, boutonGeste, boutonSaisie, champ, confirmation, constructeurs, derivations, enCellule, enLecture, formulaire, statutSaisie, valeurDuPanneau } from './saisie.js';

export const APPLICATION = { sorte: 'application' };
const ouvert = (id) => etat.panneau === id;
export const boutonPanneau = (id, libelle, icone = 'plus', sujet = '') => `<wf-button ghost icon="${icone}" data-action="panneau-ouvrir" data-panneau="${echapper(id)}"${enLecture() ? ' disabled' : ''}>${echapper(libelle)}${sujet ? `<span class="wf-sr"> ${echapper(sujet)}</span>` : ''}</wf-button>`;

export const MOTIF_NOM = '^[a-z][a-z0-9]*(-[a-z0-9]+)*$';
export const MESSAGE_NOM = 'Un nom technique s\'écrit en minuscules, mots séparés par des tirets, sans accent (ex. notes-de-frais).';

/** Nom technique tiré d'un libellé (« Notes de frais » → notes-de-frais), sans reprendre un nom déjà pris. */
export function nomTechnique(libelle, pris = []) {
  let base = String(libelle ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '');
  if (!base) return null;
  if (!/^[a-z]/.test(base)) base = `n-${base}`;
  let nom = base;
  for (let i = 2; pris.includes(nom); i += 1) nom = `${base}-${i}`;
  return nom;
}

// contexte.nommer : { nom, depuis, pris } — le champ `nom` laissé vide prend le nom tiré du libellé `depuis`.
derivations.push((lues, _element, contexte) => {
  const n = contexte?.nommer;
  if (!n || lues[n.nom] !== undefined) return {};
  const nom = nomTechnique(lues[n.depuis], n.pris);
  return nom ? { [n.nom]: nom } : { erreurDerivee: 'Donnez un libellé : le nom technique en est tiré.' };
});
// contexte.listes : { nom: { prefixe, valeurs, vide? } } — les cases cochées `<prefixe><rang>` deviennent une liste ;
// `vide` : message quand aucune ne l'est.
derivations.push((lues, _element, contexte) => {
  const sortie = {};
  for (const [nom, l] of Object.entries(contexte?.listes ?? {})) {
    sortie[nom] = l.valeurs.filter((_v, i) => lues[`${l.prefixe}${i}`] === true);
    if (!sortie[nom].length && l.vide) return { erreurDerivee: l.vide };
  }
  return sortie;
});

/** Cases à cocher d'un formulaire, réunies en liste par la dérivation `listes` : [{ valeur, libelle, coche? }]. */
export const casesDe = ({ cle, prefixe, legende, options }) => `<fieldset class="studio-groupe-cases est-colonnes"><legend>${echapper(legende)}</legend>
${options.map((o, i) => champ({ cle: `${cle}:${prefixe}${i}`, nom: `${prefixe}${i}`, type: 'case', label: o.libelle, valeur: Boolean(o.coche) })).join('\n')}
</fieldset>`;

// ---- Icônes d'une entrée de menu -------------------------------------------------------------------------------------

const ICONES = [
  ['home', 'Maison'], ['list-check', 'Liste à cocher'], ['file', 'Document'], ['folder', 'Dossier'], ['inbox', 'Bac de réception'], ['calendar', 'Calendrier'], ['clock', 'Horloge'], ['user', 'Personne'], ['users', 'Groupe'],
  ['building', 'Bâtiment'], ['box', 'Colis'], ['chart', 'Graphique'], ['grid', 'Grille'], ['mail', 'Enveloppe'], ['shield', 'Bouclier'], ['settings', 'Réglages'], ['search', 'Loupe'], ['check', 'Coche'], ['menu', 'Liste'], ['download', 'Téléchargement'],
];
export const champIcone = ({ valeur = null, ...reste }) => {
  const options = ICONES.map(([v, libelle]) => ({ valeur: v, libelle }));
  if (valeur && !ICONES.some(([v]) => v === valeur)) options.unshift({ valeur, libelle: valeur });
  return champ({ type: 'choix', label: 'Icône', valeur, placeholder: 'Sans icône', options, ...reste });
};

// ---- Apparence -------------------------------------------------------------------------------------------------------

/** Thème de l'organisation, choisi par son nom, et couleur du projet (docs/conception-themes-organisation.md). */
export function surfaceApparence(f) {
  const { theme, couleur, themes } = f.apparence;
  const s = (cle) => ({ element: APPLICATION, op: { op: 'modifierSystemeDeDesign', changements: { [cle]: '$' } } });
  const options = themes.liste.map((t) => ({ valeur: t.nom, libelle: t.label }));
  if (theme && !options.some((o) => o.valeur === theme)) options.unshift({ valeur: theme, libelle: options.length ? `${theme} (absent de l'installation)` : theme });
  const defaut = themes.liste.find((t) => t.nom === themes.defaut)?.label;
  const aide = 'Ses couleurs sont fournies par l\'installation. Un nom qu\'elle ne connaît pas laisse son thème par défaut.';
  return `<div class="studio-formulaire-champs">
${themes.liste.length
    ? champ({ cle: 'apparence:theme', type: 'choix', label: 'Thème de l\'organisation', valeur: theme, placeholder: defaut ? `Celui par défaut : ${defaut}` : 'Le thème standard', options, aide, saisie: s('theme') })
    : champ({ cle: 'apparence:theme', label: 'Thème de l\'organisation', valeur: theme ?? '', motif: '^[a-z][a-z0-9-]{0,39}$', messageMotif: 'Le nom d\'un thème s\'écrit en minuscules, chiffres et tirets (ex. bceao).', aide: `Vide : celui par défaut. ${aide}`, saisie: s('theme') })}
${champ({ cle: 'apparence:couleur', label: 'Couleur principale', valeur: couleur ?? '', motif: '^#[0-9A-Fa-f]{6}$', messageMotif: 'Une couleur s\'écrit #RRGGBB (ex. #0B3D6E).', aide: 'Boutons et liens. Sans effet si le thème de l\'organisation fixe la sienne.', saisie: s('primaryColor') })}
</div>`;
}

// ---- Modules ---------------------------------------------------------------------------------------------------------

export function surfaceNouveauModule(f) {
  const id = 'module-nouveau';
  if (!ouvert(id)) return `<div class="studio-actions">${boutonPanneau(id, 'Créer un module')}</div>`;
  return formulaire({
    id, titre: 'Créer un module', element: APPLICATION, bouton: 'Créer le module',
    aide: 'Un module réunit des objets, des fonctionnalités et des rôles qui vont ensemble. Il naît vide.',
    champs: [
      champ({ cle: `${id}:label`, nom: 'label', label: 'Libellé', requis: true, aide: 'Ex. Notes de frais' }),
      champ({ cle: `${id}:nom`, nom: 'module', label: 'Nom technique', motif: MOTIF_NOM, messageMotif: MESSAGE_NOM, aide: 'Vide : tiré du libellé.' }),
      champ({ cle: `${id}:description`, nom: 'description', type: 'zone', label: 'Description (facultative)' }),
    ],
    contexte: { nommer: { nom: 'module', depuis: 'label', pris: [...f.modules.map((m) => m.nom), ...f.catalogue.map((c) => c.nom)] } },
    op: { op: 'ajouterModule', module: '$module', label: '$label', description: '$description' },
  });
}

/** Modules locaux qui n'ont pas encore tout ce que fournit un module du catalogue. */
const modulesSans = (f, nom, elements) => f.modules.filter((m) => { const u = m.utilise.find((x) => x.module === nom); return !u || elements.some((e) => !u.elements.includes(e)); });

/**
 * « Utiliser un module du catalogue » : un module de contenu (rh-socle) apporte ses objets et ses règles à un module du
 * projet ; on choisit lesquels.
 */
export function surfaceModuleDuCatalogue(f) {
  const contenus = f.catalogue.filter((c) => !c.capacite && c.version);
  if (!contenus.length || !f.modules.length) return '';
  const id = 'module-catalogue';
  if (!ouvert(id)) return `<div class="studio-actions">${boutonPanneau(id, 'Utiliser un module du catalogue')}</div>`;
  const nom = valeurDuPanneau(id, 'dependance', contenus[0].nom);
  const choisi = contenus.find((c) => c.nom === nom) ?? contenus[0];
  const libres = modulesSans(f, choisi.nom, choisi.exports.map((x) => x.cle));
  const module = libres.find((m) => m.nom === valeurDuPanneau(id, 'module', libres[0]?.nom)) ?? libres[0] ?? null;
  const deja = module?.utilise.find((x) => x.module === choisi.nom)?.elements ?? [];
  const options = choisi.exports.filter((x) => !deja.includes(x.cle)).map((x) => ({ valeur: x.cle, libelle: x.label, coche: true }));
  return formulaire({
    id, titre: 'Utiliser un module du catalogue', element: APPLICATION, bouton: 'Utiliser', rester: true,
    aide: module ? 'Ses objets et ses règles deviennent disponibles dans le module choisi : relations vers eux, approbateurs, droits.' : 'Chaque module du projet utilise déjà tout ce que celui-ci apporte.',
    champs: [
      champ({ cle: `${id}:dependance`, nom: 'dependance', type: 'choix', label: 'Module du catalogue', valeur: choisi.nom, options: contenus.map((c) => ({ valeur: c.nom, libelle: `${c.label} (${c.nom})` })), recharger: true }),
      champ({ cle: `${id}:module`, nom: 'module', type: 'choix', label: 'Dans le module', requis: true, valeur: module?.nom ?? null, options: libres.map((m) => ({ valeur: m.nom, libelle: m.label })), recharger: true }),
      ...(options.length ? [casesDe({ cle: `${id}:${choisi.nom}:${module?.nom}`, prefixe: 'u_', legende: 'Ce qu\'il apporte', options })] : []),
    ],
    contexte: { listes: { utilise: { prefixe: 'u_', valeurs: options.map((o) => o.valeur), vide: 'Cochez au moins un objet ou une règle à utiliser.' } } },
    op: { op: 'ajouterDependance', module: '$module', dependance: '$dependance', version: choisi.version, utilise: '$utilise' },
  });
}

/** Version suivie de chaque module du catalogue que le projet déclare. */
export function surfaceVersionsDuCatalogue(f) {
  const versions = f.catalogue.filter((c) => c.declare).map((c) => champ({
    cle: `version:${c.nom}`, label: `Version de « ${c.label} »`, valeur: c.version ?? '', vide: 'refus',
    aide: 'Vaut pour tout le projet, et pour chaque module qui en dépend.',
    saisie: { element: APPLICATION, op: { op: 'modifierVersionCatalogue', dependance: c.nom, version: '$' } },
  }));
  return versions.length ? `<details data-versions-catalogue><summary>Versions des modules du catalogue</summary><div class="studio-formulaire-champs">${versions.join('')}</div></details>` : '';
}

// ---- Capacités -------------------------------------------------------------------------------------------------------

/** Bouton de la ligne d'une capacité : l'activer, la désactiver, ou l'ouvrir à un autre module. */
export function gestesCapacite(f, c) {
  if (!c.verifiee || c.level === 'core') return '';
  const nom = c.label ?? c.capacite;
  const op = { op: c.activee ? 'desactiverCapacite' : 'activerCapacite', capacite: c.capacite };
  if (c.origine === 'noyau' && !c.activee) {
    return enCellule(boutonSaisie({ libelle: 'Activer', icone: 'check', element: APPLICATION, op, sujet: nom }));
  }
  if (!c.activee) return enCellule(boutonPanneau(`capacite:${c.capacite}`, 'Activer…', 'check', nom));
  const types = f.catalogue.find((x) => x.nom === c.capacite)?.types ?? [];
  const autre = c.origine === 'catalogue' && modulesSans(f, c.capacite, types).length ? boutonPanneau(`capacite:${c.capacite}`, 'Utiliser dans un module…', 'plus', nom) : '';
  return enCellule(`${autre}${boutonGeste({
    libelle: 'Désactiver', icone: 'x', danger: false, sujet: nom, cle: `capacite:${c.capacite}`, element: APPLICATION, op, titre: `Désactiver « ${nom} » ?`, verbe: 'Désactiver', sansUtilise: true,
  })}`);
}

/** Sous la table : le module qui se sert d'une capacité du catalogue, ou la confirmation d'une désactivation. */
export function surfaceCapacite(f, capacites) {
  const c = capacites.find((x) => etat.panneau === `capacite:${x.capacite}`);
  const conf = capacites.map((x) => confirmation(`capacite:${x.capacite}`)).join('');
  if (!c) return conf;
  const id = `capacite:${c.capacite}`;
  const types = f.catalogue.find((x) => x.nom === c.capacite)?.types ?? [];
  const libres = modulesSans(f, c.capacite, types);
  const version = f.catalogue.find((x) => x.nom === c.capacite)?.version ?? c.contrainte;
  if (!f.modules.length) return `${conf}<p class="studio-petit" data-capacite-sans-module>Créez d'abord un module : une capacité du catalogue s'active pour le module qui s'en sert.</p>`;
  return `${conf}${formulaire({
    id, titre: c.activee ? `Utiliser « ${c.label ?? c.capacite} » dans un module` : `Activer « ${c.label ?? c.capacite} »`, element: APPLICATION, bouton: c.activee ? 'Utiliser' : 'Activer', rester: true,
    aide: 'Le module choisi pourra créer les éléments que cette capacité apporte.',
    champs: [champ({ cle: `${id}:module`, nom: 'module', type: 'choix', label: 'Dans le module', requis: true, valeur: libres[0]?.nom ?? null, options: libres.map((m) => ({ valeur: m.nom, libelle: m.label })) })],
    op: c.activee ? { op: 'ajouterDependance', module: '$module', dependance: c.capacite, version, utilise: types } : { op: 'activerCapacite', capacite: c.capacite, module: '$module', version },
  })}`;
}

// ---- Menu de l'application -------------------------------------------------------------------------------------------

const cleGroupe = (g) => `menu:${g.groupe}`;

/** Entrées d'un groupe après le geste (monter, descendre, retirer), sur la fiche que la page tient. */
constructeurs.entreesDuGroupe = (f, { groupe, entree, geste }) => {
  const items = [...(f?.menu?.find((g) => g.groupe === groupe)?.entrees ?? [])];
  const i = items.indexOf(entree);
  if (i < 0) return { erreur: 'cette entrée n\'est plus dans le groupe' };
  items.splice(i, 1);
  if (geste !== 'retirer') items.splice(geste === 'monter' ? i - 1 : i + 1, 0, entree);
  return { op: 'modifierGroupeMenu', groupe, changements: { items } };
};

const boutonEntree = (libelle, icone, args, sujet) => boutonSaisie({ libelle, icone, element: APPLICATION, construire: 'entreesDuGroupe', args, sujet, sens: args.geste });

export function surfacesMenu(f) {
  const libelleEntree = (cle) => f.entrees.find((e) => e.cle === cle)?.label ?? cle;
  const groupes = f.menu.map((g) => {
    const cle = cleGroupe(g);
    const libres = g.entrees ? f.entrees.filter((e) => !g.entrees.includes(e.cle)) : [];
    const idA = `menu-entree:${g.groupe}`;
    const op = (changements) => ({ element: APPLICATION, op: { op: 'modifierGroupeMenu', groupe: g.groupe, changements } });
    const corps = g.depuis
      ? `<p class="studio-petit">${echapper(`Reprend toutes les entrées du module « ${g.depuisLabel} », au fur et à mesure qu'elles se créent.`)}</p>`
      : `<ul class="studio-liens studio-entrees-menu">${g.entrees.map((e, i) => `<li><span>${echapper(libelleEntree(e))}</span> <span class="studio-actions">${i ? boutonEntree('Monter', 'chevron-down', { groupe: g.groupe, entree: e, geste: 'monter' }, libelleEntree(e)) : ''}${i < g.entrees.length - 1 ? boutonEntree('Descendre', 'chevron-down', { groupe: g.groupe, entree: e, geste: 'descendre' }, libelleEntree(e)) : ''}${g.entrees.length > 1 ? boutonEntree('Retirer du groupe', 'x', { groupe: g.groupe, entree: e, geste: 'retirer' }, libelleEntree(e)) : ''}</span></li>`).join('')}</ul>`;
    const ajout = !libres.length ? '' : ouvert(idA) ? formulaire({
      id: idA, titre: `Ajouter une entrée à « ${g.groupe} »`, element: APPLICATION, bouton: 'Ajouter', rester: true,
      champs: [champ({ cle: `${idA}:entree`, nom: 'entree', type: 'choix', label: 'Entrée', requis: true, placeholder: 'Choisir une entrée', options: libres.map((e) => ({ valeur: e.cle, libelle: `${e.label} (${e.moduleLabel})` })) })],
      op: { op: 'ajouterGroupeMenu', groupe: g.groupe, entrees: ['$entree'] },
    }) : boutonPanneau(idA, 'Ajouter une entrée', 'plus', `au groupe ${g.groupe}`);
    return `<section class="studio-surface studio-surface-membre" data-groupe-menu="${echapper(g.groupe)}" aria-label="${echapper(`Groupe « ${g.groupe} »`)}">
<div class="studio-surface-tete"><h3>${echapper(g.groupe)}</h3>${boutonGeste({ libelle: 'Supprimer le groupe', cle, element: APPLICATION, op: { op: 'supprimerGroupeMenu', groupe: g.groupe }, titre: `Supprimer le groupe « ${g.groupe} » du menu ?`, sansUtilise: true, sujet: g.groupe })}</div>
${confirmation(cle)}
<div class="studio-formulaire-champs">
${champ({ cle: `${cle}:nom`, label: 'Nom du groupe', valeur: g.groupe, vide: 'refus', saisie: op({ group: '$' }) })}
${champIcone({ cle: `${cle}:icone`, valeur: g.icone, saisie: op({ icon: '$' }) })}
</div>
${corps}
${ajout}
</section>`;
  }).join('\n');
  const id = 'menu-nouveau';
  const pris = f.menu.map((g) => g.groupe);
  const repris = new Set(f.menu.map((g) => g.depuis).filter(Boolean));
  const depuis = f.modules.filter((m) => !repris.has(m.nom)).map((m) => ({ valeur: { depuis: m.nom }, libelle: `Tout le module « ${m.label} »` }));
  const seules = f.entrees.map((e) => ({ valeur: { entrees: [e.cle] }, libelle: `L'entrée « ${e.label} » (${e.moduleLabel})` }));
  const options = [...depuis, ...seules];
  const nouveau = !options.length ? '' : ouvert(id) ? formulaire({
    id, titre: 'Ajouter un groupe au menu', element: APPLICATION, bouton: 'Ajouter le groupe', rester: true,
    aide: 'Reprendre un module entier suffit souvent : ses entrées arrivent au menu dès qu\'elles existent.',
    champs: [
      champ({ cle: `${id}:groupe`, nom: 'groupe', label: 'Nom du groupe', requis: true, aide: pris.length ? `Déjà pris : ${pris.join(', ')}` : 'Ex. Mes demandes' }),
      champ({ cle: `${id}:contenu`, nom: 'contenu', type: 'choix', label: 'Ce qu\'il montre', requis: true, valeur: options[0].valeur, options }),
      champIcone({ cle: `${id}:icone`, nom: 'icone' }),
    ],
    op: { op: 'ajouterGroupeMenu', groupe: '$groupe', icone: '$icone', '...$contenu': true },
  }) : `<div class="studio-actions">${boutonPanneau(id, 'Ajouter un groupe au menu')}</div>`;
  const hors = f.entrees.filter((e) => !e.groupes.length && f.modules.some((m) => m.nom === e.module));
  const signal = hors.length ? `<wf-alert variant="info" title="Entrées qui n'apparaissent dans aucun groupe" data-entrees-hors-menu>${echapper(hors.map((e) => `${e.label} (${e.moduleLabel})`).join(', '))} : personne ne les verra dans le menu.</wf-alert>` : '';
  return `${groupes || '<p class="studio-petit">Le menu est vide : ajoutez un groupe pour que les écrans s\'ouvrent.</p>'}${signal}${nouveau}`;
}

// ---- Connexion -------------------------------------------------------------------------------------------------------

export function surfaceConnexion(f) {
  const c = f.connexion;
  if (c?.reglee) return '<p class="studio-petit">Des réglages particuliers du fournisseur sont écrits : ce choix ne se change pas ici.</p>';
  const id = 'connexion';
  if (!f.personnes.length) return '<p class="studio-petit" data-sans-personnes>Aucun objet ne décrit encore les personnes : utilisez un module du catalogue qui les apporte (rh-socle), ou créez un objet avec un identifiant unique et obligatoire et un courriel.</p>';
  if (!ouvert(id)) return `<div class="studio-actions">${boutonPanneau(id, c?.entite ? 'Changer' : 'Choisir qui se connecte', c?.entite ? 'edit' : 'plus')}</div>`;
  const options = f.personnes.map((p) => ({ valeur: { entite: p.entite, login: p.login, email: p.email }, libelle: p.label }));
  const actuel = f.personnes.findIndex((p) => p.entite === c?.entite && p.login === c?.login);
  return formulaire({
    id, titre: 'Qui se connecte', element: APPLICATION, bouton: 'Enregistrer', rester: true,
    aide: 'L\'objet qui décrit les utilisateurs, et le champ que reconnaît la connexion.',
    champs: [
      champ({ cle: `${id}:qui`, nom: 'qui', type: 'choix', label: 'Utilisateurs', requis: true, valeur: options[Math.max(actuel, 0)].valeur, options }),
      champ({ cle: `${id}:fournisseur`, nom: 'fournisseur', type: 'choix', label: 'Service de connexion', requis: true, valeur: c?.fournisseur ?? 'keycloak', options: [{ valeur: 'keycloak', libelle: 'Keycloak' }, { valeur: 'oidc', libelle: 'Autre service OpenID Connect' }, { valeur: 'ldap', libelle: 'Annuaire LDAP' }, { valeur: 'database', libelle: 'Comptes en base' }] }),
    ],
    op: { op: 'definirAuthentification', fournisseur: '$fournisseur', '...$qui': true },
  });
}

/** Tête de la page : garde pendant une conversation, et ce que la dernière saisie a écrit. */
export const teteApplication = () => `${bandeauGarde()}${statutSaisie(cleFiche(APPLICATION))}`;

// ---- Entrées de menu d'une fonctionnalité ------------------------------------------------------------------------------

/** Section « Au menu » de la fiche d'une fonctionnalité : ses entrées (libellé, écran, icône), en ajouter, en retirer. */
export function surfaceMenuDeLaFonctionnalite(f) {
  const element = { sorte: 'fonctionnalite', module: f.module, nom: f.nom };
  const ecrans = (f.ecrans ?? []).map((e) => ({ valeur: e.nom, libelle: e.label }));
  const entrees = (f.menu ?? []).map((e) => {
    const cle = `entree-menu:${f.module}:${e.id}`;
    const op = (changements) => ({ element, op: { op: 'modifierEntreeMenu', module: f.module, fonctionnalite: f.nom, entree: e.id, changements } });
    const ou = e.groupes?.length ? `Au menu, dans ${e.groupes.map((g) => `« ${g} »`).join(', ')}` : 'Dans aucun groupe : personne ne la voit au menu';
    return `<section class="studio-surface studio-surface-membre" data-entree-menu="${echapper(e.id)}" aria-label="${echapper(`Entrée de menu « ${e.label} »`)}">
<div class="studio-surface-tete"><span class="studio-petit">${echapper(ou)} · <a href="#/modele/application">menu de l'application</a></span>${boutonGeste({ libelle: 'Supprimer', sujet: `l'entrée ${e.label}`, cle, element, op: { op: 'supprimerEntreeMenu', module: f.module, fonctionnalite: f.nom, entree: e.id }, titre: `Supprimer l'entrée de menu « ${e.label} » ?`, sansUtilise: true })}</div>
${confirmation(cle)}
<div class="studio-formulaire-champs">
${champ({ cle: `${cle}:label`, label: 'Libellé', valeur: e.label ?? '', vide: 'refus', saisie: op({ label: '$' }) })}
${champ({ cle: `${cle}:ecran`, type: 'choix', label: 'Écran ouvert', valeur: e.screen, options: ecrans.some((x) => x.valeur === e.screen) ? ecrans : [{ valeur: e.screen, libelle: `${e.screen} (autre fonctionnalité)` }, ...ecrans], vide: 'refus', saisie: op({ screen: '$' }) })}
${champIcone({ cle: `${cle}:icone`, valeur: e.icon ?? null, saisie: op({ icon: '$' }) })}
</div></section>`;
  }).join('\n');
  const id = `entree-menu-nouvelle:${f.nom}`;
  const groupes = (f.groupesDuMenu ?? []).map((g) => ({ valeur: g, libelle: g }));
  const ajout = !ecrans.length ? '<p class="studio-petit">Une entrée de menu ouvre un écran : cette fonctionnalité n\'en a pas encore.</p>' : ouvert(id) ? formulaire({
    id, titre: 'Ajouter une entrée de menu', element, bouton: 'Ajouter l\'entrée', rester: true,
    champs: [
      champ({ cle: `${id}:ecran`, nom: 'ecran', type: 'choix', label: 'Écran ouvert', requis: true, valeur: ecrans[0].valeur, options: ecrans }),
      champ({ cle: `${id}:label`, nom: 'label', label: 'Libellé', requis: true, valeur: f.menu?.length ? '' : f.label }),
      champIcone({ cle: `${id}:icone`, nom: 'icone' }),
      ...(groupes.length ? [champ({ cle: `${id}:groupe`, nom: 'groupe', type: 'choix', label: 'Groupe du menu', placeholder: 'Aucun pour l\'instant', options: groupes, aide: 'Un groupe qui reprend tout le module la montre déjà.' })] : []),
    ],
    contexte: { nommer: { nom: 'entree', depuis: 'label', pris: (f.entreesDuModule ?? []) } },
    op: { op: 'ajouterEntreeMenu', module: f.module, fonctionnalite: f.nom, entree: { id: '$entree', label: '$label', icon: '$icone', screen: '$ecran' } },
    ...(groupes.length ? { suite: { op: 'ajouterGroupeMenu', groupe: '$groupe', entrees: ['$entreeDuMenu'] }, suiteSi: 'groupe' } : {}),
  }) : `<div class="studio-actions">${boutonPanneau(id, 'Ajouter une entrée de menu')}</div>`;
  return `<h3>${echapper(`Au menu (${(f.menu ?? []).length})`)}</h3>${entrees}${ajout}`;
}
// L'entrée citée par un groupe porte son module : elle se compose du nom technique, donné ou tiré du libellé.
derivations.push((lues, element, contexte) => {
  if (contexte?.nommer?.nom !== 'entree') return {};
  const nom = nomTechnique(lues.label, contexte.nommer.pris);
  return nom ? { entreeDuMenu: `${element.module}:${nom}` } : {};
});

