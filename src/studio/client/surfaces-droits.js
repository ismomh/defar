// Studio, client : surfaces de saisie des droits et des paramètres (docs/conception-edition-directe.md, section 6 ;
// chantier 13, étape 7) : matrice d'un module (cases rôle × fonctionnalité, portée, droit sur un paramètre, ajouter un
// rôle), droits d'un rôle sur un objet (accès, création, modification, suppression, données visibles par une règle
// nommée, exceptions par champ ; retirer), rôle de module (libellé, description, portée, condition de rattachement,
// fonctionnalités, paramètres, accès aux objets ; renommer, supprimer), rôle applicatif (libellé, description, rôles de
// module réunis ; créer depuis la matrice des rôles applicatifs, supprimer) et paramètre (libellé, description,
// défaut, bornes, unité, qui peut le modifier ; créer depuis le module, supprimer). Composants : saisie.js.
import { echapper } from './commun.js';
import { etat } from './etat.js';
import { cleFiche, ficheDe } from './modele.js';
import { bandeauGarde, boutonGeste, champ, confirmation, constructeurs, derivations, enCellule, enLecture, formulaire, menuActions, optionsDeRegles, statutSaisie, valeurDuPanneau } from './saisie.js';
import { zoneNouvelleRegle } from './surfaces-regles.js';

const MOTIF_ROLE = '^[a-z][a-z0-9]*(-[a-z0-9]+)*$';
const MESSAGE_ROLE = 'Un nom technique de rôle s\'écrit en minuscules, mots séparés par des tirets, sans accent (ex. chef-de-service).';
const MOTIF_PARAMETRE = '^[a-z][A-Za-z0-9]*$';
const MESSAGE_PARAMETRE = 'Un nom technique de paramètre commence par une minuscule, sans espace ni accent (ex. seuilValidation).';
const ACCES = [['read', 'Consultation'], ['write', 'Consultation et modification'], ['none', 'Aucun accès']];
const ACCES_CHAMP = [['read', 'Consultation seule'], ['write', 'Modifiable'], ['none', 'Masqué']];
export const TYPES_PARAMETRE = [['integer', 'Nombre entier'], ['decimal', 'Nombre décimal'], ['amount', 'Montant'], ['boolean', 'Oui ou non'], ['date', 'Date']];

const ouvert = (id) => etat.panneau === id;
/** Un rôle applicatif ne réunit que des rôles exportés par leur module : l'export part dans la même saisie. */
const exportDuRole = (module, role) => ({ op: 'exporter', module, genre: 'role', element: role });
derivations.push((v, element, contexte) => {
  if (!contexte?.rolesAExporter?.includes(v.premier)) return null;
  const [moduleAExporter, roleAExporter] = v.premier.split(':');
  return { moduleAExporter, roleAExporter };
});
const boutonPanneau = (id, libelle, icone = 'plus', sujet = '') => `<wf-button ghost icon="${icone}" data-action="panneau-ouvrir" data-panneau="${echapper(id)}"${enLecture() ? ' disabled' : ''}>${echapper(libelle)}${sujet ? `<span class="wf-sr"> ${echapper(sujet)}</span>` : ''}</wf-button>`;
const boutonFermer = '<wf-button ghost icon="x" data-action="panneau-fermer">Fermer</wf-button>';
const optionsDe = (paires) => paires.map(([valeur, libelle]) => ({ valeur, libelle }));
const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Ce que donne la lecture du journal des modifications, dit là où elle s'accorde. */
export const AIDE_MODIFICATIONS = 'Lire les modifications, c\'est lire les anciennes valeurs, erreurs corrigées comprises. Ce droit s\'ajoute à la lecture de la fiche.';

/** Options de la portée d'un rôle, avec ses niveaux ; la valeur actuelle prise parmi elles (ou ajoutée). */
function portee(organisation, actuelle) {
  const options = [
    { valeur: 'structure', libelle: 'Sa structure' },
    { valeur: 'descendants', libelle: 'Sa structure et en dessous' },
    ...(organisation?.niveaux ?? []).map((n) => ({ valeur: { level: n.code }, libelle: `Son ${n.label.toLowerCase()} et en dessous` })),
    { valeur: 'all', libelle: 'Toutes les structures' },
  ];
  if (actuelle === undefined) return { options, valeur: null };
  const o = options.find((x) => egal(x.valeur, actuelle));
  if (o) return { options, valeur: o.valeur };
  const autre = { valeur: actuelle, libelle: typeof actuelle === 'object' ? `Niveau ${actuelle.level}` : String(actuelle) };
  return { options: [autre, ...options], valeur: autre.valeur };
}

/** Choix de la portée d'un rôle (definirPortee ; « Aucune » la retire). */
function champPortee({ cle, element, module, role, definition, organisation, cache = false, label }) {
  const p = portee(organisation, definition?.scope);
  return champ({ cle, type: 'choix', cache, label, valeur: p.valeur, placeholder: 'Aucune portée', options: p.options, saisie: { element, op: { op: 'definirPortee', module, role, portee: '$' } } });
}

// ---- Constructeurs ------------------------------------------------------------------------------------------------

/** Condition de rattachement d'un rôle : la structure et « en dessous » vont ensemble (conditionnerRole). */
constructeurs.conditionRole = (f, { module, role, partie }, valeur) => {
  const d = f?.definition?.roles ? f.definition.roles[role] : f?.definition;
  if (!d) return { erreur: 'ce rôle n\'existe plus' };
  if (partie === 'structure') return { op: 'conditionnerRole', module, role, structure: valeur, ...(valeur === null ? {} : { includeDescendants: d.for?.includeDescendants ?? false }) };
  if (!d.for?.structure) return { erreur: 'choisissez d\'abord la structure' };
  return { op: 'conditionnerRole', module, role, structure: d.for.structure, includeDescendants: valeur === true };
};

// ---- Droits d'un rôle sur un objet (matrice d'un module et fiche d'un rôle) ---------------------------------------

/**
 * Surface d'un accès (modifierDroits, retirerDroits) : `definition` est ce que le rôle déclare sur l'objet (texte
 * court ou objet), `entite` le choix de l'objet { nom, label, membres }. Chaque champ s'enregistre à sa sortie.
 */
function surfaceAcces({ id, element, module, role, roleLabel, definition, entite, reglesFiltre }) {
  const d = typeof definition === 'string' ? { access: definition } : definition ?? {};
  const k = `acces:${module}:${role}:${entite.nom}`;
  const op = (o) => ({ element, op: { op: 'modifierDroits', module, role, entite: entite.nom, ...o } });
  const filtres = optionsDeRegles((reglesFiltre ?? []).filter((r) => !r.entite || r.entite === entite.nom || r.entite.endsWith(`:${entite.nom}`)));
  let filtre = d.filter ?? null;
  const trouve = filtre ? filtres.find((o) => egal(o.valeur, filtre)) : null;
  if (filtre && !trouve) filtres.unshift({ valeur: filtre, libelle: filtre.description ?? 'Filtre écrit par l\'assistant' });
  if (trouve) filtre = trouve.valeur;
  const exceptions = Object.keys(d.attributes ?? {}).length;
  const champs = (entite.membres ?? []).map((m) => champ({
    cle: `${k}:attr:${m.nom}`, type: 'choix', label: m.label, valeur: d.attributes?.[m.nom] ?? null, placeholder: 'Comme l\'objet', options: optionsDe(ACCES_CHAMP), saisie: op({ attributs: { [m.nom]: '$' } }),
  })).join('\n');
  const ecrit = d.access === 'write';
  return `<section class="studio-surface studio-surface-acces" data-surface-acces="${echapper(`${role}:${entite.nom}`)}" aria-label="${echapper(`Droits de « ${roleLabel} » sur « ${entite.label} »`)}">
<div class="studio-surface-tete"><h4>${echapper(`« ${roleLabel} » sur « ${entite.label} »`)}</h4><span class="studio-actions">
${definition !== undefined ? boutonGeste({ libelle: 'Retirer ce droit', cle: id, element, op: { op: 'retirerDroits', module, role, entite: entite.nom }, titre: `Retirer les droits de « ${roleLabel} » sur « ${entite.label} » ?`, verbe: 'Retirer', sansUtilise: true }) : ''}
${boutonFermer}</span></div>
${confirmation(id)}
<div class="studio-formulaire-champs">
${champ({ cle: `${k}:access`, type: 'choix', label: 'Accès', valeur: d.access ?? null, placeholder: 'Pas de droit déclaré', options: optionsDe(ACCES), vide: 'refus', saisie: op({ acces: '$' }) })}
${ecrit ? `<fieldset class="studio-groupe-cases"><legend>Opérations permises</legend>
${champ({ cle: `${k}:create`, type: 'case', label: 'Créer', valeur: d.create !== false, saisie: op({ creation: '$' }) })}
${champ({ cle: `${k}:update`, type: 'case', label: 'Modifier', valeur: d.update !== false, saisie: op({ modification: '$' }) })}
${champ({ cle: `${k}:delete`, type: 'case', label: 'Supprimer', valeur: d.delete !== false, saisie: op({ suppression: '$' }) })}
</fieldset>` : ''}
${entite.suivie && ['read', 'write'].includes(d.access) ? champ({ cle: `${k}:history`, type: 'case', label: 'Lit les modifications', valeur: d.history === true, defaut: false, saisie: op({ modifications: '$' }), aide: AIDE_MODIFICATIONS }) : ''}
${d.access ? champ({ cle: `${k}:filter`, type: 'choix', label: 'Données visibles', valeur: filtre, placeholder: 'Toutes les fiches', options: filtres, saisie: op({ filtre: '$' }), aide: filtres.length ? 'Un filtre est une règle nommée du module (usage « filtre »).' : 'Aucune règle de filtre dans le module : créez-en une ci-dessous.' }) : ''}
${d.access ? zoneNouvelleRegle({ id: `regle:acces:${role}:${entite.nom}`, module, usage: 'filter', entite: entite.nom, element, sujet: `les données que voit « ${roleLabel} »`, suite: { op: 'modifierDroits', module, role, entite: entite.nom, filtre: { rule: '$nomRegle' } } }) : ''}
</div>
${d.access && champs ? `<details class="studio-proprietes" data-exceptions-acces${exceptions ? ' open' : ''}><summary>${echapper(`Exceptions par champ (${exceptions})`)}</summary><div class="studio-formulaire-champs">${champs}</div></details>` : ''}
</section>`;
}

// ---- Matrice d'un module (fiche `droits`) -------------------------------------------------------------------------

/**
 * Surfaces de la matrice d'un module : cases de la table « Rôles et fonctionnalités » (accorder, retirer), portée de
 * chaque rôle, droits sur les paramètres, ajouter un rôle, et l'accès d'un rôle à un objet (bouton « Modifier » de
 * chaque ligne des tables d'accès). Rend null sans définition (rôles du catalogue).
 */
export function surfacesDroits(d) {
  if (!d.saisissable) return null;
  const element = { sorte: 'droits', module: d.module };
  const cle = cleFiche(element);
  const m = d.fonctionnalites;
  const org = d.organisation?.active ? d.organisation : null;
  const caseFonctionnalite = (l, c, i) => {
    const col = m.colonnes[i];
    return enCellule(champ({
      cle: `matrice:${d.module}:${l.role}:${col.nom}`, type: 'case', cache: true, label: `${l.label} : ${col.label}`, valeur: Boolean(c.apres),
      saisie: { element, siCoche: { op: 'accorderFonctionnalite', module: d.module, role: l.role, fonctionnalite: col.nom }, siDecoche: { op: 'retirerFonctionnalite', module: d.module, role: l.role, fonctionnalite: col.nom } },
    }));
  };
  const casePortee = (l) => enCellule(champPortee({ cle: `matrice:${d.module}:${l.role}:portee`, element, module: d.module, role: l.role, definition: l, organisation: org, cache: true, label: `Portée de « ${l.label} »` }));
  // Case « Lit les modifications » d'un objet suivi, avec ce que le rôle en lit (docs/conception-journal-probant.md, J6).
  const caseModifications = (entite, l) => (['—', undefined].includes(l.apres?.modifications) ? '—' : `<span class="studio-case-texte">${enCellule(champ({
    cle: `matrice:${d.module}:${l.role}:journal:${entite.entite}`, type: 'case', cache: true, label: `${l.label} lit les modifications de ${entite.label}`, valeur: l.apres.modifications !== 'Non',
    saisie: { element, op: { op: 'modifierDroits', module: d.module, role: l.role, entite: entite.entite, modifications: '$' } }, defaut: false,
  }))} ${echapper(l.apres.modifications)}</span>`);
  const idR = `role-nouveau:${d.module}`;
  const ajout = ouvert(idR) ? formulaire({
    id: idR, titre: 'Ajouter un rôle', element, bouton: 'Ajouter le rôle',
    aide: 'Le rôle se crée sans droit : ses fonctionnalités se cochent ensuite dans la matrice ou sur sa fiche.',
    champs: [
      champ({ cle: `${idR}:nom`, nom: 'nom', label: 'Nom technique', requis: true, motif: MOTIF_ROLE, messageMotif: MESSAGE_ROLE, aide: 'Ex. chef-de-service' }),
      champ({ cle: `${idR}:label`, nom: 'label', label: 'Libellé', requis: true }),
      champ({ cle: `${idR}:description`, nom: 'description', type: 'zone', label: 'Description' }),
    ],
    op: { op: 'ajouterRole', module: d.module, role: '$nom', label: '$label', description: '$description' },
  }) : '';
  const menu = menuActions({ cle: `droits:${d.module}`, sujet: `droits du module ${d.label}`, actions: [{ action: 'panneau-ouvrir', libelle: 'Ajouter un rôle', icone: 'plus', donnees: { panneau: idR } }] });
  const params = d.parametresModule ?? [];
  const tableParametres = params.length && m.lignes.length ? `<wf-heading level="3" title="Droit de modifier les paramètres" subtitle="Les valeurs se lisent par tout utilisateur connecté"></wf-heading>
<wf-table columns="${echapper(['Rôle', ...params.map((p) => p.label)].join('|'))}" data-matrice-parametres>
${m.lignes.map((l) => `    ${l.label.replace(/\|/g, '\\|')} | ${params.map((p) => enCellule(champ({
    cle: `matrice:${d.module}:${l.role}:parametre:${p.nom}`, type: 'case', cache: true, label: `${l.label} peut modifier « ${p.label} »`, valeur: (l.reglages ?? []).includes(p.nom),
    saisie: { element, siCoche: { op: 'accorderParametre', module: d.module, role: l.role, parametre: p.nom }, siDecoche: { op: 'retirerParametre', module: d.module, role: l.role, parametre: p.nom } },
  }))).join(' | ')}`).join('\n')}
</wf-table>` : '';
  return {
    menu,
    // Bouton direct d'une matrice encore vide : le premier rôle ne se cherche pas dans un menu.
    premierRole: ouvert(idR) ? '' : boutonPanneau(idR, 'Ajouter le premier rôle'),
    tete: `${bandeauGarde()}${statutSaisie(cle)}${ajout}`,
    caseFonctionnalite,
    caseModifications,
    casePortee: org ? casePortee : null,
    tableParametres,
    /** Bouton « Modifier » d'une ligne d'une table d'accès, et la surface ouverte sous la table. */
    boutonAcces: (entite, l) => enCellule(boutonPanneau(`acces:${l.role}:${entite}`, 'Modifier', 'edit', `les droits de « ${l.label} »`)),
    // L'accès se lit sur la fiche du rôle (sa définition, les champs des objets, les filtres), que la page lit à
    // l'ouverture de la surface (roleDeLaSurfaceAcces) ; la saisie reste gardée par la matrice.
    surfaceAcces: (entite) => {
      const id = etat.panneau?.startsWith('acces:') ? etat.panneau : null;
      if (!id) return '';
      const [, role, nomEntite] = id.split(':');
      const ligne = m.lignes.find((l) => l.role === role);
      if (nomEntite !== entite || !ligne) return '';
      const f = ficheDe({ sorte: 'role', module: d.module, nom: role });
      if (!f || f.erreur || !f.definition) return `<p class="studio-petit" data-surface-acces-chargement>${f?.erreur ? echapper(f.erreur) : 'Lecture des droits du rôle…'}</p>`;
      const e = (f.entitesModule ?? []).find((x) => x.nom === entite);
      if (!e) return '';
      return surfaceAcces({ id, element, module: d.module, role, roleLabel: ligne.label, definition: f.definition.entities?.[entite], entite: e, reglesFiltre: f.reglesFiltre });
    },
  };
}

// ---- Rôle de module (fiche `role`) --------------------------------------------------------------------------------

/** Surfaces de la fiche d'un rôle de module. Rend null sans définition. */
export function surfacesRole(f) {
  const def = f.definition;
  if (!def) return null;
  const element = { sorte: 'role', module: f.module, nom: f.nom };
  const cle = cleFiche(element);
  const k = `role:${f.module}:${f.nom}`;
  const op = (o) => ({ element, op: { module: f.module, role: f.nom, ...o } });
  const libelle = def.label ?? f.nom;
  const menu = menuActions({
    cle: k, sujet: libelle,
    actions: [
      { action: 'panneau-ouvrir', libelle: 'Donner accès à un objet', icone: 'plus', donnees: { panneau: 'acces-nouveau' } },
      { action: 'panneau-ouvrir', libelle: 'Renommer le rôle…', icone: 'edit', donnees: { panneau: `renommer-role:${f.nom}` } },
      { action: 'saisie-geste', libelle: 'Supprimer le rôle…', icone: 'trash', danger: true, donnees: { geste: JSON.stringify({ cle: `role:${f.nom}`, element, op: { op: 'supprimerRole', module: f.module, role: f.nom }, titre: `Supprimer le rôle « ${libelle} » ?`, ouvrir: { sorte: 'droits', module: f.module } }) } },
    ],
  });
  const panneaux = [];
  if (ouvert('acces-nouveau')) {
    const libres = (f.entitesModule ?? []).filter((e) => def.entities?.[e.nom] === undefined).map((e) => ({ valeur: e.nom, libelle: e.label }));
    panneaux.push(formulaire({
      id: 'acces-nouveau', titre: 'Donner accès à un objet', element, bouton: 'Donner l\'accès',
      aide: libres.length ? 'Les opérations, les données visibles et les exceptions se règlent ensuite.' : 'Le rôle a déjà un droit déclaré sur chaque objet du module.',
      champs: [
        champ({ cle: 'acces-nouveau:entite', nom: 'entite', type: 'choix', label: 'Objet', requis: true, placeholder: 'Choisir un objet', options: libres }),
        champ({ cle: 'acces-nouveau:acces', nom: 'acces', type: 'choix', label: 'Accès', requis: true, valeur: 'read', options: optionsDe(ACCES) }),
      ],
      op: { op: 'modifierDroits', module: f.module, role: f.nom, entite: '$entite', acces: '$acces' },
    }));
  }
  const idN = `renommer-role:${f.nom}`;
  if (ouvert(idN)) {
    panneaux.push(formulaire({
      id: idN, titre: `Renommer le rôle « ${libelle} »`, element, bouton: 'Voir ce qui change',
      aide: 'Le nom technique change partout où le rôle est cité (transitions, écrans, rôles applicatifs, personas) ; le libellé, lui, se change ci-dessous.',
      champs: [champ({ cle: `${idN}:nouveau`, nom: 'nouveau', label: 'Nouveau nom technique', valeur: f.nom, requis: true, motif: MOTIF_ROLE, messageMotif: MESSAGE_ROLE })],
      op: { op: 'renommer', module: f.module, genre: 'role', ancien: f.nom, nouveau: '$nouveau' },
      suite: { geste: { cle: `role:${f.nom}`, titre: `Renommer le rôle « ${libelle} » ?`, verbe: 'Renommer', icone: 'edit' } },
    }));
  }
  const id = etat.panneau?.startsWith('acces:') ? etat.panneau : null;
  const enCours = id ? id.split(':')[2] : null;
  const ouverte = enCours ? (f.entitesModule ?? []).find((e) => e.nom === enCours) : null;
  const acces = ouverte && def.entities?.[enCours] !== undefined
    ? surfaceAcces({ id, element, module: f.module, role: f.nom, roleLabel: libelle, definition: def.entities[enCours], entite: ouverte, reglesFiltre: f.reglesFiltre })
    : '';
  // Cloisonnement : portée et condition de rattachement, si un module déclare l'organisation et que la capacité est activée.
  const org = f.organisation;
  let rattachement = '';
  if (org?.active) {
    const structures = org.structures.map((s) => ({ valeur: s.cle, libelle: s.libelle === s.cle ? s.cle : `${s.libelle} (${s.cle})` }));
    if (def.for?.structure && !structures.some((s) => s.valeur === def.for.structure)) structures.unshift({ valeur: def.for.structure, libelle: `${def.for.structure} (absente du jeu d'essai)` });
    const cond = (partie) => ({ element, construire: 'conditionRole', args: { module: f.module, role: f.nom, partie } });
    rattachement = `<fieldset class="studio-groupe-cases" data-rattachement-role><legend>Cloisonnement par structure</legend>
${champPortee({ cle: `${k}:portee`, element, module: f.module, role: f.nom, definition: def, organisation: org, label: 'Portée : les fiches qu\'il voit' })}
${champ({ cle: `${k}:for`, type: 'choix', label: 'Réservé aux personnes rattachées à', valeur: def.for?.structure ?? null, placeholder: 'Aucune condition', options: structures, saisie: cond('structure') })}
${def.for?.structure ? champ({ cle: `${k}:includeDescendants`, type: 'case', label: 'ou à une structure en dessous', valeur: def.for.includeDescendants === true, saisie: cond('includeDescendants') }) : ''}
</fieldset>`;
  } else if (org) {
    rattachement = '<p class="studio-petit" data-rattachement-role>Le cloisonnement par structure n\'est pas activé pour ce projet : portée et condition de rattachement s\'y règlent une fois la capacité activée.</p>';
  }
  const fonctionnalites = (f.fonctionnalitesModule ?? []).map((x) => champ({
    cle: `${k}:fct:${x.nom}`, type: 'case', label: x.label, valeur: (def.features ?? []).includes(x.nom),
    saisie: { element, siCoche: { op: 'accorderFonctionnalite', module: f.module, role: f.nom, fonctionnalite: x.nom }, siDecoche: { op: 'retirerFonctionnalite', module: f.module, role: f.nom, fonctionnalite: x.nom } },
  })).join('\n');
  const parametres = (f.parametresModule ?? []).map((x) => champ({
    cle: `${k}:param:${x.nom}`, type: 'case', label: x.label, valeur: Object.hasOwn(def.settings ?? {}, x.nom),
    saisie: { element, siCoche: { op: 'accorderParametre', module: f.module, role: f.nom, parametre: x.nom }, siDecoche: { op: 'retirerParametre', module: f.module, role: f.nom, parametre: x.nom } },
  })).join('\n');
  // Remplacements : la case ne se propose que si un circuit du module en admet, à un rôle qui vaut pour tout le module.
  const restreint = Boolean(def.for) || (def.scope !== undefined && def.scope !== 'all');
  const remplacements = !f.remplacementsAdmis && !def.replacements ? ''
    : restreint && !def.replacements ? '<p class="studio-petit" data-remplacements-role>Ce rôle ne vaut que pour une partie des structures : il ne peut pas nommer un remplaçant pour les autres.</p>'
      : `<div data-remplacements-role>${champ({
        cle: `${k}:replacements`, type: 'case', label: 'Peut nommer un remplaçant pour un approbateur absent du module', valeur: Boolean(def.replacements),
        saisie: { element, siCoche: { op: 'confierRemplacements', module: f.module, role: f.nom }, siDecoche: { op: 'retirerRemplacements', module: f.module, role: f.nom } },
      })}</div>`;
  return {
    menu,
    remplacements,
    tete: `${bandeauGarde()}${statutSaisie(cle)}${confirmation(`role:${f.nom}`)}${panneaux.join('\n')}`,
    proprietes: `<details class="studio-proprietes" data-proprietes-role open><summary>Propriétés du rôle</summary>
<div class="studio-formulaire-champs">
${champ({ cle: `${k}:label`, label: 'Libellé', valeur: def.label ?? '', vide: 'refus', saisie: op({ op: 'modifierRole', changements: { label: '$' } }) })}
${champ({ cle: `${k}:description`, type: 'zone', label: 'Description', valeur: def.description ?? '', saisie: op({ op: 'modifierRole', changements: { description: '$' } }) })}
</div>
${rattachement}
</details>`,
    fonctionnalites: fonctionnalites ? `<fieldset class="studio-groupe-cases est-colonnes" data-cases-fonctionnalites><legend>Fonctionnalités qu'il ouvre</legend>${fonctionnalites}</fieldset>` : '',
    parametres: parametres ? `<fieldset class="studio-groupe-cases" data-cases-parametres><legend>Paramètres qu'il peut modifier</legend>${parametres}</fieldset>` : '',
    boutonAcces: (entite) => (def.entities?.[entite] !== undefined ? enCellule(boutonPanneau(`acces:${f.nom}:${entite}`, 'Modifier', 'edit', `l'accès à ${(f.entitesModule ?? []).find((e) => e.nom === entite)?.label ?? entite}`)) : ''),
    acces,
  };
}

// ---- Rôles applicatifs --------------------------------------------------------------------------------------------

/** Surfaces de la fiche d'un rôle applicatif : libellé, description, rôles de module réunis ; supprimer. */
export function surfacesRoleApplicatif(f) {
  const def = f.definition;
  if (!def) return null;
  const element = { sorte: 'roleApplicatif', nom: f.nom };
  const cle = cleFiche(element);
  const k = `role-applicatif:${f.nom}`;
  const libelle = def.label ?? f.nom;
  const op = (changements) => ({ element, op: { op: 'modifierRoleApplication', role: f.nom, changements } });
  const menu = menuActions({
    cle: k, sujet: libelle,
    actions: [
      { action: 'panneau-ouvrir', libelle: 'Choisir les rôles de module réunis', icone: 'users', donnees: { panneau: `inclure:${f.nom}` } },
      { action: 'saisie-geste', libelle: 'Supprimer le rôle applicatif…', icone: 'trash', danger: true, donnees: { geste: JSON.stringify({ cle: k, element, op: { op: 'supprimerRoleApplication', role: f.nom }, titre: `Supprimer le rôle applicatif « ${libelle} » ?`, ouvrir: { sorte: 'droitsApplication' } }) } },
    ],
  });
  let inclure = '';
  if (ouvert(`inclure:${f.nom}`)) {
    const parModule = new Map();
    for (const r of f.rolesDisponibles ?? []) {
      if (!parModule.has(r.module)) parModule.set(r.module, { label: r.moduleLabel, roles: [] });
      parModule.get(r.module).roles.push(r);
    }
    const inclus = def.includes ?? [];
    inclure = `<section class="studio-surface" data-inclure-roles aria-label="Rôles de module réunis">
<div class="studio-surface-tete"><h4>Rôles de module réunis</h4>${boutonFermer}</div>
${[...parModule.values()].map((m) => `<fieldset class="studio-groupe-cases est-colonnes"><legend>${echapper(m.label)}</legend>
${m.roles.map((r) => champ({
    cle: `${k}:inclut:${r.cle}`, type: 'case', label: r.catalogue ? `${r.label} (catalogue)` : r.label, valeur: inclus.includes(r.cle),
    saisie: { element, siCoche: { operations: [{ op: 'modifierRoleApplication', role: f.nom, inclure: [r.cle] }, ...(r.aExporter ? [exportDuRole(r.module, r.nom)] : [])] }, siDecoche: { op: 'modifierRoleApplication', role: f.nom, retirer: [r.cle] } },
  })).join('\n')}
</fieldset>`).join('\n')}
</section>`;
  }
  return {
    menu,
    tete: `${bandeauGarde()}${statutSaisie(cle)}${confirmation(k)}${inclure}`,
    proprietes: `<details class="studio-proprietes" data-proprietes-role-applicatif open><summary>Propriétés du rôle applicatif</summary>
<div class="studio-formulaire-champs">
${champ({ cle: `${k}:label`, label: 'Libellé', valeur: def.label ?? '', vide: 'refus', saisie: op({ label: '$' }) })}
${champ({ cle: `${k}:description`, type: 'zone', label: 'Description', valeur: def.description ?? '', saisie: op({ description: '$' }) })}
</div>
</details>`,
  };
}

/** Surfaces de la matrice des rôles applicatifs : créer un rôle applicatif avec son premier rôle de module. */
export function surfacesRolesApplicatifs(d) {
  const element = { sorte: 'droitsApplication' };
  const cle = cleFiche(element);
  const id = 'role-applicatif-nouveau';
  const creer = ouvert(id) ? formulaire({
    id, titre: 'Créer un rôle applicatif', element, bouton: 'Créer le rôle applicatif',
    aide: 'Un rôle applicatif réunit des rôles de module ; les suivants se choisissent sur sa fiche.',
    champs: [
      champ({ cle: `${id}:nom`, nom: 'nom', label: 'Nom technique', requis: true, motif: MOTIF_ROLE, messageMotif: MESSAGE_ROLE, aide: 'Ex. gestionnaire' }),
      champ({ cle: `${id}:label`, nom: 'label', label: 'Libellé', requis: true }),
      champ({ cle: `${id}:premier`, nom: 'premier', type: 'choix', label: 'Premier rôle de module réuni', requis: true, placeholder: 'Choisir un rôle de module', options: (d.rolesDisponibles ?? []).map((r) => ({ valeur: r.cle, libelle: `${r.label} (${r.moduleLabel})` })) }),
    ],
    op: { op: 'ajouterRoleApplication', role: '$nom', label: '$label', inclut: ['$premier'] },
    contexte: { rolesAExporter: (d.rolesDisponibles ?? []).filter((r) => r.aExporter).map((r) => r.cle) },
    suite: exportDuRole('$moduleAExporter', '$roleAExporter'), suiteSi: 'roleAExporter',
  }) : `<div class="studio-actions">${boutonPanneau(id, 'Créer un rôle applicatif')}</div>`;
  return `${bandeauGarde()}${statutSaisie(cle)}${creer}`;
}

// ---- Paramètres ---------------------------------------------------------------------------------------------------

/** Champ de la valeur par défaut d'un paramètre, selon son type. */
function champDefaut(p, k, op) {
  const def = p.definition ?? {};
  if (def.type === 'boolean') return champ({ cle: `${k}:default`, type: 'choix', label: 'Valeur par défaut', valeur: def.default ?? null, options: [{ valeur: true, libelle: 'Oui' }, { valeur: false, libelle: 'Non' }], vide: 'refus', saisie: op({ default: '$' }) });
  if (def.type === 'enum') {
    const codes = Array.isArray(def.enum) ? def.enum.map((c) => ({ valeur: c, libelle: c })) : (p.valeursListe ?? []).map((v) => ({ valeur: v.code, libelle: v.label }));
    return champ({ cle: `${k}:default`, type: 'choix', label: 'Valeur par défaut', valeur: def.default ?? null, options: codes, vide: 'refus', saisie: op({ default: '$' }) });
  }
  if (def.type === 'date') return champ({ cle: `${k}:default`, label: 'Valeur par défaut', valeur: def.default ?? '', vide: 'refus', motif: '^\\d{4}-\\d{2}-\\d{2}$', messageMotif: 'Une date s\'écrit AAAA-MM-JJ.', saisie: op({ default: '$' }) });
  return champ({ cle: `${k}:default`, type: 'nombre', label: 'Valeur par défaut', valeur: def.default ?? '', vide: 'refus', saisie: op({ default: '$' }) });
}

/** Surfaces de la fiche d'un paramètre. Rend null sans définition. */
export function surfacesParametre(p) {
  const def = p.definition;
  if (!def) return null;
  const element = { sorte: 'parametre', module: p.module, nom: p.nom };
  const cle = cleFiche(element);
  const k = `parametre:${p.module}:${p.nom}`;
  const op = (changements) => ({ element, op: { op: 'modifierParametre', module: p.module, parametre: p.nom, changements } });
  const libelle = def.label ?? p.nom;
  const menu = menuActions({
    cle: k, sujet: libelle,
    actions: [{ action: 'saisie-geste', libelle: 'Supprimer le paramètre…', icone: 'trash', danger: true, donnees: { geste: JSON.stringify({ cle: k, element, op: { op: 'supprimerParametre', module: p.module, parametre: p.nom }, titre: `Supprimer le paramètre « ${libelle} » ?`, ouvrir: { sorte: 'module', module: p.module, vue: 'parametres' } }) } }],
  });
  const numerique = ['integer', 'decimal', 'amount'].includes(def.type);
  const roles = (p.rolesModule ?? []).map((r) => champ({
    cle: `${k}:role:${r.nom}`, type: 'case', label: r.label, valeur: (p.modifiablePar ?? []).some((x) => x.role === r.nom),
    saisie: { element, siCoche: { op: 'accorderParametre', module: p.module, role: r.nom, parametre: p.nom }, siDecoche: { op: 'retirerParametre', module: p.module, role: r.nom, parametre: p.nom } },
  })).join('\n');
  return {
    menu,
    tete: `${bandeauGarde()}${statutSaisie(cle)}${confirmation(k)}`,
    proprietes: `<div class="studio-formulaire-champs" data-proprietes-parametre>
${champ({ cle: `${k}:label`, label: 'Libellé', valeur: def.label ?? '', vide: 'refus', saisie: op({ label: '$' }) })}
${champ({ cle: `${k}:description`, type: 'zone', label: 'Description', valeur: def.description ?? '', saisie: op({ description: '$' }) })}
${champDefaut(p, k, op)}
${numerique ? champ({ cle: `${k}:min`, type: 'nombre', label: 'Minimum', valeur: def.min ?? '', saisie: op({ min: '$' }) }) : ''}
${numerique ? champ({ cle: `${k}:max`, type: 'nombre', label: 'Maximum', valeur: def.max ?? '', saisie: op({ max: '$' }) }) : ''}
${numerique ? champ({ cle: `${k}:unit`, label: 'Unité affichée', valeur: def.unit ?? '', saisie: op({ unit: '$' }) }) : ''}
</div>`,
    roles: roles ? `<fieldset class="studio-groupe-cases est-colonnes" data-cases-roles-parametre><legend>Qui peut le modifier</legend>${roles}</fieldset>` : '<p class="studio-petit">Le module n\'a aucun rôle.</p>',
  };
}

/** Surface du résumé d'un module dans la vue « Paramètres » : ajouter un paramètre. */
export function surfaceModuleParametres(module, fiche) {
  if (!fiche || fiche.erreur || fiche.incomplet) return '';
  const element = { sorte: 'module', module };
  const cle = cleFiche(element);
  const id = `parametre-nouveau:${module}`;
  const listes = (fiche.enumerations ?? []).map((l) => ({ valeur: { type: 'enum', enum: l.nom }, libelle: `Liste : ${l.label}` }));
  const v = (nom, defaut) => valeurDuPanneau(id, nom, defaut);
  const type = v('typeParametre', { type: 'integer' });
  const numerique = ['integer', 'decimal', 'amount'].includes(type?.type);
  const creer = ouvert(id) ? formulaire({
    id, titre: 'Ajouter un paramètre', element, bouton: 'Ajouter le paramètre',
    aide: 'Une valeur unique pour toute l\'application, qu\'un rôle change en service. Bornes, unité et rôles se règlent ensuite sur sa fiche.',
    champs: [
      champ({ cle: `${id}:nom`, nom: 'nom', label: 'Nom technique', requis: true, valeur: v('nom', ''), motif: MOTIF_PARAMETRE, messageMotif: MESSAGE_PARAMETRE, aide: 'Ex. seuilValidation' }),
      champ({ cle: `${id}:label`, nom: 'label', label: 'Libellé', requis: true, valeur: v('label', '') }),
      champ({ cle: `${id}:type`, nom: 'typeParametre', type: 'choix', label: 'Type', requis: true, valeur: type, options: [...TYPES_PARAMETRE.map(([t, libelle]) => ({ valeur: { type: t }, libelle })), ...listes], recharger: true }),
      champ({ cle: `${id}:defaut`, nom: 'defautTexte', label: 'Valeur par défaut', requis: true, valeur: v('defautTexte', ''), aide: 'Un nombre, oui ou non, une date (AAAA-MM-JJ) ou le code d\'une valeur de la liste.' }),
      // Un nombre ou un montant a ses bornes dès sa création (relecture de l'étape 9 du chantier 13, remarque 4).
      ...(numerique ? [
        champ({ cle: `${id}:min`, nom: 'min', type: 'nombre', label: 'Minimum', requis: true, valeur: v('min', '') }),
        champ({ cle: `${id}:max`, nom: 'max', type: 'nombre', label: 'Maximum', requis: true, valeur: v('max', '') }),
      ] : []),
    ],
    op: { op: 'ajouterParametre', module, parametre: '$nom', definition: { label: '$label', '...$typeParametre': true, '...$bornes': true, default: '$defautValeur' } },
  }) : `<div class="studio-actions">${boutonPanneau(id, 'Ajouter un paramètre')}</div>`;
  return `<section class="studio-surface" data-surface-parametres="${echapper(module)}" aria-label="Saisies des paramètres du module">${bandeauGarde()}${statutSaisie(cle)}${creer}</section>`;
}
