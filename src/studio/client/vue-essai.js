// Studio, client : vue « Jeu d'essai » du groupe « Modèle » (studio utilisable sans l'assistant). Colonne d'objet : les
// personnes, puis les objets du projet dont on peut saisir des enregistrements (ceux d'un module du catalogue compris).
// Dans le détail : la date du jeu d'essai et ses personnes (qui se connecte, avec quels rôles applicatifs), ou les
// enregistrements d'un objet, saisis par des champs de leur type ; une relation se choisit parmi les enregistrements qui
// existent, les lignes d'une composition se saisissent sous leur enregistrement. Rien de cette page ne part en
// production, sauf les données de référence, dites comme telles. Composants : saisie.js.
import { cellule, echapper, elementListe, pluriel } from './commun.js';
import { etat, route } from './etat.js';
import { cleFiche, colonneObjets, enteteFiche, ficheDe, ficheIntrouvable, lienElement, ligneObjet, listeEtFiche, selonFiche } from './modele.js';
import { bandeauGarde, boutonGeste, champ, confirmation, constructeurs, derivations, enCellule, formulaire, statutSaisie } from './saisie.js';
import { boutonPanneau, casesDe, nomTechnique } from './surfaces-application.js';

const ESSAI = { sorte: 'jeuEssai' };
const ouvert = (id) => etat.panneau === id;
const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export const fichesEssai = (r) => (r.element?.sorte === 'donnees' ? [ESSAI, { sorte: 'donnees', module: r.element.module, nom: r.element.nom }] : [ESSAI]);

export function vueEssai() {
  const r = route();
  const e = r.element;
  const f = ficheDe(ESSAI);
  const groupes = [];
  for (const o of f?.objets ?? []) {
    let g = groupes.find((x) => x.cle === o.module);
    if (!g) { g = { cle: o.module, titre: o.moduleLabel, lignes: [], catalogue: o.catalogue }; groupes.push(g); }
    g.lignes.push({ html: ligneObjet({ element: { sorte: 'donnees', module: o.module, nom: o.nom }, titre: o.label, detail: o.nombre ? pluriel(o.nombre, 'enregistrement') : 'vide', actif: e?.module === o.module && e?.nom === o.nom }) });
  }
  const personas = f?.personas ?? [];
  const personnes = { cle: 'personnes', titre: 'Personnes', nombre: String(personas.length), lignes: [{ html: ligneObjet({ element: { ...ESSAI, nom: 'essai' }, titre: 'Personnes et date', detail: pluriel(personas.length, 'personne'), actif: !e }) }] };
  const colonne = colonneObjets({
    vue: 'essai', titre: 'Jeu d\'essai', compte: pluriel(personas.length, 'personne'), ouvert: e?.module ?? 'personnes',
    groupes: [personnes, ...groupes.map((g) => ({ ...g, nombre: String(g.lignes.length) }))], vide: '',
  });
  const detail = r.adresseInvalide ? ficheIntrouvable('Cette adresse ne désigne aucun élément.')
    : e?.sorte === 'donnees' ? selonFiche({ sorte: 'donnees', module: e.module, nom: e.nom }, ficheDonnees) : selonFiche(ESSAI, fichePersonnes);
  return listeEtFiche('essai', colonne, detail, 'Personnes ou données d\'essai');
}

// ---- Personas ------------------------------------------------------------------------------------------------------

// Persona ajouté : son nom technique et, à défaut de libellé, son nom viennent de la personne choisie.
derivations.push((lues, _element, contexte) => {
  const p = contexte?.persona;
  if (!p) return {};
  const personne = p.personnes?.find((x) => x.login === lues.login);
  const label = lues.label ?? personne?.label;
  if (!label) return { erreurDerivee: 'Choisissez une personne, ou donnez un nom.' };
  return { label, persona: nomTechnique(label.split(',')[0], p.pris) };
});

/** Rôles d'un persona après une case cochée ou décochée, sur la fiche que la page tient. */
constructeurs.rolesDuPersona = (f, { persona, role }, coche) => {
  const p = f?.personas?.find((x) => x.nom === persona);
  if (!p) return { erreur: 'cette personne n\'existe plus' };
  return { op: 'modifierPersona', persona, changements: { roles: coche ? [...p.roles, role] : p.roles.filter((r) => r !== role) } };
};

const champPersonne = (f, reste) => (f.personnes
  ? champ({ type: 'choix', label: 'Personne qui se connecte', requis: true, placeholder: 'Choisir une personne', options: f.personnes.map((p) => ({ valeur: p.login, libelle: `${p.label} (${p.login})` })), ...reste })
  : champ({ label: 'Identifiant de connexion', ...reste }));

function fichePersonnes(f) {
  const id = 'persona-nouveau';
  const roles = f.rolesApplicatifs;
  const sansRole = roles.length ? '' : `<p class="studio-petit" data-sans-role-applicatif>Aucun rôle applicatif : ${lienElement({ sorte: 'droitsApplication' }, 'créez-en un dans « Droits »')} pour donner des droits à une personne.</p>`;
  const sansPersonnes = f.personnes === null ? '<p class="studio-petit">L\'application ne dit pas encore <a href="#/modele/application">qui se connecte</a> : l\'identifiant s\'écrit à la main en attendant.</p>'
    : !f.personnes.length ? `<p class="studio-petit">Aucune personne enregistrée : ${lienElement({ sorte: 'donnees', ...f.objetDesPersonnes }, 'ajoutez-en une')} pour la choisir ici.</p>`
      : `<p class="studio-petit">Il manque quelqu'un ? ${lienElement({ sorte: 'donnees', ...f.objetDesPersonnes }, 'Ajoutez son enregistrement')}, puis choisissez-le ici.</p>`;
  const ajout = ouvert(id) ? formulaire({
    id, titre: 'Ajouter une personne', element: ESSAI, bouton: 'Ajouter la personne', rester: true,
    aide: 'Une personne fictive qui essaie l\'application, avec ses rôles.',
    champs: [
      champPersonne(f, { cle: `${id}:login`, nom: 'login' }),
      champ({ cle: `${id}:label`, nom: 'label', label: 'Qui est-ce', aide: f.personnes?.length ? 'Vide : le nom de la personne. Ex. Awa Diop, agent du service des études' : 'Ex. Awa Diop, agent du service des études' }),
      ...(roles.length ? [casesDe({ cle: id, prefixe: 'r_', legende: 'Rôles applicatifs', options: roles.map((r) => ({ libelle: r.label })) })] : []),
    ],
    contexte: { persona: { personnes: f.personnes, pris: f.personas.map((p) => p.nom) }, listes: { roles: { prefixe: 'r_', valeurs: roles.map((r) => r.nom) } } },
    op: { op: 'ajouterPersona', persona: '$persona', label: '$label', login: '$login', roles: '$roles' },
  }) : `<div class="studio-actions">${boutonPanneau(id, 'Ajouter une personne')}</div>`;
  const cartes = f.personas.map((p) => {
    const cle = `persona:${p.nom}`;
    const op = (changements) => ({ element: ESSAI, op: { op: 'modifierPersona', persona: p.nom, changements } });
    // Un identifiant que l'annuaire d'essai ne connaît pas reste choisi, et dit.
    const personnes = p.login && f.personnes && !f.personnes.some((x) => x.login === p.login) ? [{ login: p.login, label: 'Identifiant inconnu' }, ...f.personnes] : f.personnes;
    return `<section class="studio-surface studio-surface-membre" data-persona-essai="${echapper(p.nom)}" aria-label="${echapper(p.label)}">
<div class="studio-surface-tete"><h3>${echapper(p.label)}</h3>${boutonGeste({ libelle: 'Supprimer', sujet: p.label, cle, element: ESSAI, op: { op: 'supprimerPersona', persona: p.nom }, titre: `Supprimer la personne « ${p.label} » ?`, sansUtilise: true })}</div>
${confirmation(cle)}
<div class="studio-formulaire-champs">
${champ({ cle: `${cle}:label`, label: 'Qui est-ce', valeur: p.label, vide: 'refus', saisie: op({ label: '$' }) })}
${champPersonne({ ...f, personnes }, { cle: `${cle}:login`, valeur: p.login, vide: 'refus', saisie: op({ login: '$' }) })}
${roles.length ? `<fieldset class="studio-groupe-cases est-colonnes"><legend>Rôles applicatifs</legend>
${roles.map((r) => champ({ cle: `${cle}:role:${r.nom}`, type: 'case', label: r.label, valeur: p.roles.includes(r.nom), saisie: { element: ESSAI, construire: 'rolesDuPersona', args: { persona: p.nom, role: r.nom } } })).join('\n')}
</fieldset>` : ''}
</div></section>`;
  }).join('\n');
  return `<div class="studio-fiche" data-fiche-essai>
${enteteFiche('Personnes du jeu d\'essai', 'Qui essaie l\'application dans l\'aperçu et les scénarios')}
${bandeauGarde()}${statutSaisie(cleFiche(ESSAI))}
<div class="studio-formulaire-champs">
${champ({ cle: 'essai:horloge', type: 'dateHeure', label: 'Date et heure du jeu d\'essai', valeur: f.horloge ?? '', vide: 'refus', motif: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$', messageMotif: 'Donnez la date et l\'heure, sans les secondes.', aide: 'L\'aperçu et les scénarios démarrent à cet instant.', saisie: { element: ESSAI, op: { op: 'definirHorloge', horloge: '$' } } })}
</div>
${sansRole}${sansPersonnes}
${cartes || '<wf-empty title="Aucune personne" icon="users">Ajoutez la première personne : l\'aperçu et les scénarios en ont besoin.</wf-empty>'}
${ajout}
</div>`;
}

// ---- Enregistrements d'un objet --------------------------------------------------------------------------------------

/** Champ de chaque type de date ou d'heure : [type du champ, motif, message]. */
export const FORMES = {
  date: ['date', '^\\d{4}-\\d{2}-\\d{2}$', 'Une date s\'écrit AAAA-MM-JJ.'],
  datetime: ['dateHeure', '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}(:\\d{2})?$', 'Écrivez la date et l\'heure ainsi : 2027-01-11T09:00'],
  time: ['heure', '^\\d{2}:\\d{2}(:\\d{2})?$', 'Une heure s\'écrit HH:MM.'],
};
export const OUI_NON = [{ valeur: true, libelle: 'Oui' }, { valeur: false, libelle: 'Non' }];

/** Choix d'une liste ; la valeur actuelle y est prise (même référence d'objet), ou ajoutée si elle n'y est plus. */
export function avecActuelle(options, valeur) {
  if (valeur === undefined || valeur === null) return { options, valeur: null };
  const o = options.find((x) => egal(x.valeur, valeur));
  return o ? { options, valeur: o.valeur } : { options: [{ valeur, libelle: `${typeof valeur === 'object' ? valeur.ref ?? '?' : valeur} (introuvable)` }, ...options], valeur };
}

/** Champ d'une valeur d'un enregistrement, selon son type ; vide pour ce qui se saisit ailleurs. */
function champDeValeur(c, cle, actuelle) {
  const base = { cle: `${cle}:${c.nom}`, nom: `v_${c.nom}`, label: c.label, requis: Boolean(c.requis) };
  if (c.lecture || c.type === 'lignes') return '';
  if (c.type === 'relations') {
    const choisies = Array.isArray(actuelle) ? actuelle : [];
    return c.options.length ? `<fieldset class="studio-groupe-cases est-colonnes"><legend>${echapper(c.label)}</legend>
${c.options.map((o, i) => champ({ cle: `${cle}:${c.nom}:${i}`, nom: `m_${c.nom}_${i}`, type: 'case', label: o.libelle, valeur: choisies.some((x) => egal(x, o.valeur)) })).join('\n')}
</fieldset>` : '';
  }
  if (c.type === 'enum' || c.type === 'relation' || c.type === 'boolean') {
    const x = avecActuelle(c.type === 'boolean' ? OUI_NON : c.options, actuelle);
    return champ({ ...base, type: 'choix', valeur: x.valeur, options: x.options, placeholder: x.options.length ? 'Non renseigné' : 'Aucun enregistrement à choisir', ...(c.type === 'relation' && !x.options.length ? { aide: 'Ajoutez d\'abord un enregistrement de cet objet.' } : {}) });
  }
  if (['integer', 'decimal', 'amount'].includes(c.type)) return champ({ ...base, type: 'nombre', valeur: actuelle });
  const [type = c.long ? 'zone' : 'texte', motif, messageMotif] = FORMES[c.type] ?? [];
  return champ({ ...base, type, valeur: actuelle, motif, messageMotif });
}

/** Valeurs lues d'un formulaire d'enregistrement : { nom: valeur | null (champ vide) }. */
function valeursLues(lues, champs) {
  const v = {};
  for (const c of champs) {
    if (c.type === 'relations') {
      const liste = c.options.filter((_o, i) => lues[`m_${c.nom}_${i}`] === true);
      v[c.nom] = liste.length ? liste : null;
    } else v[c.nom] = lues[`v_${c.nom}`] ?? null;
  }
  return v;
}
/** Ce qu'il faut des champs pour relire un formulaire (gardé dans son contexte). */
const relisibles = (champs) => champs.filter((c) => !c.lecture && c.type !== 'lignes' && !(c.type === 'relations' && !c.options.length)).map((c) => ({ nom: c.nom, type: c.type, ...(c.type === 'relations' ? { options: c.options.map((o) => o.valeur) } : {}) }));
const presentes = (v) => Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null));

// Enregistrement ajouté (valeurs, et un nom de renvoi quand l'objet n'a pas de clé métier), modifié (les seules valeurs
// changées), ou ligne ajoutée à une composition (la liste entière, avec elle).
derivations.push((lues, _element, contexte) => {
  const c = contexte?.enregistrement;
  if (!c) return {};
  const v = valeursLues(lues, c.champs);
  if (c.actuel) return { changements: Object.fromEntries(Object.entries(v).filter(([k, x]) => !egal(x, c.actuel[k] ?? null))) };
  const valeurs = presentes(v);
  if (!Object.keys(valeurs).length) return { erreurDerivee: 'Remplissez au moins un champ.' };
  if (c.relation) return { changements: { [c.relation]: [...c.lignes, valeurs] } };
  if (c.renvois) valeurs._ref = nomTechnique(valeurs[c.nommant] ?? c.objet, c.renvois);
  return { valeurs: c.renvois ? { _ref: valeurs._ref, ...presentes(v) } : valeurs, jeu: c.jeux?.[lues.sorte ?? 'sample'] };
});

/** Texte d'une valeur dans la table : le libellé d'un choix, sinon la valeur. */
function texteValeur(c, v) {
  if (v === undefined || v === null) return '—';
  if (c.type === 'boolean') return v ? 'Oui' : 'Non';
  if (c.type === 'lignes') return pluriel(v.length, 'ligne');
  if (Array.isArray(v)) return v.map((x) => texteValeur({ ...c, type: 'relation' }, x)).join(', ');
  if (c.options) return c.options.find((o) => egal(o.valeur, v))?.libelle ?? String(v?.ref ?? v);
  return typeof v === 'object' ? 'fichier' : String(v);
}

const cleEnregistrement = (e) => `${e.origine === 'essai' ? 'essai' : e.jeu}:${e.position}`;
const DEPUIS = { catalogue: 'catalogue', essai: 'jeu d\'essai', sample: 'essai', seed: 'référence' };

function ficheDonnees(f) {
  const element = { sorte: 'donnees', module: f.module, nom: f.nom };
  const designation = (e) => (e.origine === 'essai' ? { entite: `${f.module}:${f.nom}` } : { module: f.module, jeu: e.jeu });
  const nomDe = (e) => String(e.valeurs[f.nommant] ?? e.valeurs[f.cleMetier] ?? e.valeurs._ref ?? `n° ${e.position + 1}`);
  const colonnes = [...f.champs].filter((c) => !c.lecture && !c.long).slice(0, 5);
  const lignes = f.enregistrements.map((e) => {
    const k = cleEnregistrement(e);
    const gestes = e.origine === 'catalogue' ? '' : enCellule(`${boutonPanneau(`enregistrement:${k}`, 'Modifier', 'edit', nomDe(e))}${boutonGeste({
      libelle: 'Supprimer', sujet: nomDe(e), cle: `enregistrement:${k}`, element, op: { op: 'supprimerEnregistrement', ...designation(e), position: e.position, attendu: e.valeurs }, titre: `Supprimer « ${nomDe(e)} » ?`, sansUtilise: true,
    })}`);
    return `  ${colonnes.map((c) => cellule(texteValeur(c, e.valeurs[c.nom]))).join(' | ')} | ${DEPUIS[e.origine === 'module' ? e.sorte : e.origine]} | ${gestes}`;
  });
  const surfaces = f.enregistrements.filter((e) => e.origine !== 'catalogue').map((e) => surfaceEnregistrement(f, element, e, nomDe(e), designation(e))).join('');
  const id = `enregistrement-nouveau:${f.module}:${f.nom}`;
  const fichiers = f.champs.filter((c) => c.lecture);
  const lignesDe = f.champs.filter((c) => c.type === 'lignes');
  const ajout = ouvert(id) ? formulaire({
    id, titre: `Ajouter : ${f.label}`, element, bouton: 'Ajouter l\'enregistrement', rester: true,
    aide: lignesDe.length ? `Les lignes de « ${lignesDe.map((c) => c.label).join(' », « ')} » s'ajoutent ensuite, sur l'enregistrement créé.` : undefined,
    champs: [
      ...f.champs.map((c) => champDeValeur(c, id)).filter(Boolean),
      ...(f.jeux ? [champ({ cle: `${id}:sorte`, nom: 'sorte', type: 'choix', label: 'À quoi il sert', requis: true, valeur: f.listeDeReference && !f.enregistrements.some((e) => e.sorte === 'sample') ? 'seed' : 'sample', options: [{ valeur: 'sample', libelle: 'À essayer seulement' }, { valeur: 'seed', libelle: 'Donnée de référence, livrée avec l\'application' }] })] : []),
    ],
    contexte: { enregistrement: { champs: relisibles(f.champs), nommant: f.nommant, objet: f.label, ...(f.cleMetier ? {} : { renvois: f.enregistrements.map((e) => e.valeurs._ref).filter(Boolean) }), ...(f.jeux ? { jeux: f.jeux } : {}) } },
    op: { op: 'ajouterEnregistrement', ...(f.jeux ? { module: f.module, jeu: '$jeu', entite: f.nom, sorte: '$sorte' } : { entite: `${f.module}:${f.nom}` }), valeurs: '$valeurs' },
  }) : `<div class="studio-actions">${boutonPanneau(id, 'Ajouter un enregistrement')}</div>`;
  return `<div class="studio-fiche" data-fiche-donnees="${echapper(`${f.module}:${f.nom}`)}">
${enteteFiche(f.label, `Données d'essai · ${f.catalogue ? echapper(f.nom) : lienElement({ sorte: 'entite', module: f.module, nom: f.nom }, 'définition de l\'objet')}`)}
${bandeauGarde()}${statutSaisie(cleFiche(element))}
${f.catalogue ? '<p class="studio-petit">Cet objet vient du catalogue : ce qu\'il livre se lit seulement, et vos ajouts vont au jeu d\'essai du projet.</p>' : ''}
<wf-table columns="${echapper([...colonnes.map((c) => elementListe(c.label)), 'Origine', ''].join('|'))}" empty="Aucun enregistrement" data-table-enregistrements>
${lignes.join('\n')}
</wf-table>
${surfaces}
${fichiers.length ? `<p class="studio-petit">${echapper(`${fichiers.map((c) => `« ${c.label} »`).join(', ')} : un fichier d'essai se dépose par la commande « npm run deposer ».`)}</p>` : ''}
${ajout}
</div>`;
}

/** Enregistrement ouvert : ses champs, puis les lignes de ses compositions ; ou la confirmation de sa suppression. */
function surfaceEnregistrement(f, element, e, nom, designation) {
  const k = cleEnregistrement(e);
  const id = `enregistrement:${k}`;
  const conf = confirmation(id);
  const lignesDe = f.champs.filter((c) => c.type === 'lignes');
  const idLigne = (c) => `ligne:${k}:${c.nom}`;
  const surLigne = lignesDe.some((c) => ouvert(idLigne(c)));
  if (!ouvert(id) && !surLigne) return conf;
  const op = { op: 'modifierEnregistrement', ...designation, position: e.position, attendu: e.valeurs };
  const edition = ouvert(id) ? formulaire({
    id, titre: `Modifier « ${nom} »`, element, bouton: 'Enregistrer', rester: true,
    champs: f.champs.map((c) => champDeValeur(c, id, e.valeurs[c.nom])).filter(Boolean),
    contexte: { enregistrement: { champs: relisibles(f.champs), actuel: e.valeurs } },
    op: { ...op, changements: '$changements' },
  }) : '';
  const compositions = lignesDe.map((c) => {
    const lignes = e.valeurs[c.nom] ?? [];
    const cols = c.champs.filter((x) => !x.lecture).slice(0, 5);
    const table = `<wf-table columns="${echapper([...cols.map((x) => elementListe(x.label)), ''].join('|'))}" empty="Aucune ligne">
${lignes.map((l, i) => `  ${cols.map((x) => cellule(texteValeur(x, l[x.nom]))).join(' | ')} | ${enCellule(boutonGeste({ libelle: 'Retirer', sujet: `la ligne ${i + 1}`, cle: idLigne(c), element, op: { ...op, changements: { [c.nom]: lignes.length > 1 ? lignes.filter((_x, j) => j !== i) : null } }, titre: `Retirer la ligne ${i + 1} de « ${c.label} » ?`, verbe: 'Retirer', sansUtilise: true }))}`).join('\n')}
</wf-table>`;
    const ajout = ouvert(idLigne(c)) ? formulaire({
      id: idLigne(c), titre: `Ajouter une ligne : ${c.label}`, element, bouton: 'Ajouter la ligne', rester: true,
      champs: c.champs.map((x) => champDeValeur(x, idLigne(c))).filter(Boolean),
      contexte: { enregistrement: { champs: relisibles(c.champs), relation: c.nom, lignes } },
      op: { ...op, changements: '$changements' },
    }) : boutonPanneau(idLigne(c), 'Ajouter une ligne', 'plus', c.label);
    return `<h4>${echapper(`${c.label} (${lignes.length})`)}</h4>${confirmation(idLigne(c))}${table}${ajout}`;
  }).join('\n');
  return `${conf}<section class="studio-surface" data-enregistrement="${echapper(k)}" aria-label="${echapper(`Enregistrement « ${nom} »`)}">${edition}${compositions}</section>`;
}
