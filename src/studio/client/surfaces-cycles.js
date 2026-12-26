// Studio, client : surfaces de saisie de la vue « Cycles de vie » (docs/conception-edition-directe.md, section 6 ;
// chantier 13, étape 7) : cycle de vie (libellé, description, état initial ; états : libellé, final, modifiable ;
// ajouter un état, une transition), transition (dans la fiche de son cycle, à son adresse : libellé, de, vers, rôles,
// champs exigés, condition par une règle nommée, circuit ; supprimer), circuits d'approbation (créer par sa première
// étape ; mode, quorum, refus, sans approbateur, délégation, auto-approbation ; étapes : libellé, approbateur, condition,
// délai, relance ou escalade ; ajouter, retirer, déplacer ; supprimer le circuit), et la création d'un cycle depuis sa
// fonctionnalité. Toutes les saisies sont gardées par la fiche du cycle (son workflow) ; une saisie dont l'opération
// dépend de la fiche au moment où elle part (listes d'une transition, libellé attendu d'une étape) est construite dans
// la file (constructeurs de saisie.js).
import { echapper, pluriel } from './commun.js';
import { etat } from './etat.js';
import { cleFiche, lienElement } from './modele.js';
import {
  bandeauGarde, boutonGeste, boutonSaisie, champ, confirmation, constructeurs, enLecture, formulaire, menuActions, optionsDeRegles, remplir, statutSaisie,
} from './saisie.js';
import { zoneNouvelleRegle } from './surfaces-regles.js';

const MOTIF_ID = '^[a-z][a-z0-9]*(-[a-z0-9]+)*$';
const MESSAGE_ID = 'Un nom technique s\'écrit en minuscules, mots séparés par des tirets, sans accent (ex. valider-demande).';
const MODES = [['sequential', 'L\'une après l\'autre'], ['parallel', 'En même temps']];
const QUORUMS = [['all', 'Tous les approbateurs'], ['any', 'Un seul suffit']];
const SANS_APPROBATEUR = [['block', 'L\'étape attend'], ['skip', 'L\'étape est passée']];
const A_EXPIRATION = [['remind', 'Relancer l\'approbateur'], ['escalate', 'Escalader']];

const ouvert = (id) => etat.panneau === id;
const boutonPanneau = (id, libelle, icone = 'plus') => `<wf-button ghost icon="${icone}" data-action="panneau-ouvrir" data-panneau="${echapper(id)}"${enLecture() ? ' disabled' : ''}>${echapper(libelle)}</wf-button>`;
export const elementCycle = (w) => ({ sorte: 'cycle', module: w.module, fonctionnalite: w.fonctionnalite, nom: w.nom });
const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Options d'un choix dont les valeurs sont des objets (approbateur, condition) : la valeur actuelle est prise parmi
 * elles (même objet, pour que la liste la montre choisie), ou ajoutée en tête quand aucune option ne la dit (écrite par
 * l'assistant : elle se garde tant qu'on n'en choisit pas une autre).
 */
function avecActuelle(options, actuelle, libelleActuelle) {
  if (actuelle === undefined || actuelle === null) return { options, valeur: null };
  const trouvee = options.find((o) => egal(o.valeur, actuelle));
  if (trouvee) return { options, valeur: trouvee.valeur };
  const o = { valeur: actuelle, libelle: libelleActuelle };
  return { options: [o, ...options], valeur: o.valeur };
}
const optionsDe = (paires) => paires.map(([valeur, libelle]) => ({ valeur, libelle }));
const reglesDeCondition = (w) => optionsDeRegles((w.reglesModule ?? []).filter((r) => r.usage === 'condition'));
const approbateurs = (w) => [
  ...(w.rolesModule ?? []).map((r) => ({ valeur: { role: r.nom }, libelle: `Rôle : ${r.label}` })),
  ...optionsDeRegles((w.reglesModule ?? []).filter((r) => r.usage === 'approver')),
];

// ---- Constructeurs (opérations construites sur la fiche que la page tient quand la saisie part) ------------------

/** Case « de », « rôles » ou « champs exigés » d'une transition : la liste entière, la case cochée ou décochée. */
constructeurs.transitionListe = (f, { transition, cle, code }, coche) => {
  const t = (f?.definition?.transitions ?? []).find((x) => x.id === transition);
  if (!t) return { erreur: 'cette transition n\'existe plus' };
  const liste = [].concat(t[cle] ?? []).filter((x) => x !== code);
  if (coche) liste.push(code);
  if (cle === 'from' && !liste.length) return { erreur: 'une transition part d\'au moins un état' };
  const valeur = cle === 'from' ? (liste.length === 1 ? liste[0] : liste) : (liste.length ? liste : null);
  return { op: 'modifierTransition', module: f.module, fonctionnalite: f.fonctionnalite, transition, changements: { [cle]: valeur } };
};

/** Case « N'approuvent jamais » d'un circuit : la liste entière des relations écartées, la case cochée ou décochée. */
constructeurs.circuitExclusion = (f, { circuit, relation }, coche) => {
  const c = f?.definition?.approvals?.[circuit];
  if (!c) return { erreur: 'ce circuit n\'existe plus' };
  const liste = (c.excludeApprovers ?? []).filter((x) => x !== relation);
  if (coche) liste.push(relation);
  return { op: 'modifierCircuit', module: f.module, fonctionnalite: f.fonctionnalite, circuit, changements: { excludeApprovers: liste.length ? liste : null } };
};

/** Champ d'une étape d'approbation : l'étape est désignée par sa position et son libellé tels que la fiche les tient. */
constructeurs.etape = (f, { circuit, position, changements, jours, expiration }, valeur) => {
  const e = f?.definition?.approvals?.[circuit]?.steps?.[position];
  if (!e) return { erreur: 'cette étape n\'existe plus' };
  let ch;
  if (jours) {
    // Un délai en jours (P3D) ; le retirer retire aussi la relance ou l'escalade, qui n'ont plus d'objet.
    if (valeur === null) ch = { timeout: null, onTimeout: null, escalateTo: null };
    else if (!Number.isInteger(valeur) || valeur < 1) return { erreur: 'saisissez un nombre entier de jours (1 ou plus)' };
    else ch = { timeout: `P${valeur}D` };
  } else if (expiration) ch = valeur === 'escalate' ? { onTimeout: valeur } : { onTimeout: valeur, escalateTo: null };
  else ch = remplir(changements, { '': valeur });
  return { op: 'modifierEtapeApprobation', module: f.module, fonctionnalite: f.fonctionnalite, circuit, position, libelle: e.label, changements: ch };
};
constructeurs.etapeDeplacer = (f, { circuit, position, vers }) => {
  const e = f?.definition?.approvals?.[circuit]?.steps?.[position];
  if (!e) return { erreur: 'cette étape n\'existe plus' };
  return { op: 'deplacerEtapeApprobation', module: f.module, fonctionnalite: f.fonctionnalite, circuit, position, libelle: e.label, nouvellePosition: vers };
};
constructeurs.etapeRetirer = (f, { circuit, position }) => {
  const e = f?.definition?.approvals?.[circuit]?.steps?.[position];
  if (!e) return { erreur: 'cette étape n\'existe plus' };
  return { op: 'retirerEtapeApprobation', module: f.module, fonctionnalite: f.fonctionnalite, circuit, position, libelle: e.label };
};

// ---- Cycle de vie -------------------------------------------------------------------------------------------------

function menuCycle(w) {
  return menuActions({
    cle: `cycle:${w.module}:${w.fonctionnalite}`, sujet: w.label,
    actions: [
      { action: 'panneau-ouvrir', libelle: 'Ajouter un état', icone: 'plus', donnees: { panneau: 'etat-nouveau' } },
      { action: 'panneau-ouvrir', libelle: 'Ajouter une transition', icone: 'share', donnees: { panneau: 'transition-nouvelle' } },
      { action: 'panneau-ouvrir', libelle: 'Créer un circuit d\'approbation', icone: 'check', donnees: { panneau: 'circuit-nouveau' } },
    ],
  });
}

function panneauxCycle(w) {
  const element = elementCycle(w);
  const base = { module: w.module, fonctionnalite: w.fonctionnalite };
  const etats = (w.etats ?? []).map((e) => ({ valeur: e.code, libelle: e.label }));
  const sortie = [];
  if (ouvert('etat-nouveau')) {
    sortie.push(formulaire({
      id: 'etat-nouveau', titre: 'Ajouter un état', element, bouton: 'Ajouter l\'état',
      aide: 'Le code de l\'état est tiré de son libellé ; il s\'ajoute à la liste de valeurs de l\'attribut d\'état.',
      champs: [
        champ({ cle: 'etat-nouveau:label', nom: 'valeursTexte', label: 'Libellé', requis: true }),
        champ({ cle: 'etat-nouveau:final', nom: 'final', type: 'case', label: 'État final (le cycle s\'arrête là)', defaut: false }),
        champ({ cle: 'etat-nouveau:modifiable', nom: 'modifiable', type: 'case', label: 'La fiche reste modifiable dans cet état', defaut: false }),
      ],
      op: { op: 'ajouterEtat', ...base, code: '$premierCode', label: '$valeursTexte', final: '$final', modifiable: '$modifiable' },
    }));
  }
  if (ouvert('transition-nouvelle')) {
    sortie.push(formulaire({
      id: 'transition-nouvelle', titre: 'Ajouter une transition', element, bouton: 'Ajouter la transition',
      aide: 'Les autres réglages (états de départ supplémentaires, champs exigés, condition, circuit) se font ensuite sur la transition.',
      champs: [
        champ({ cle: 'transition-nouvelle:id', nom: 'id', label: 'Nom technique', requis: true, motif: MOTIF_ID, messageMotif: MESSAGE_ID, aide: 'Ex. valider' }),
        champ({ cle: 'transition-nouvelle:label', nom: 'label', label: 'Libellé du bouton', requis: true }),
        champ({ cle: 'transition-nouvelle:de', nom: 'de', type: 'choix', label: 'De l\'état', requis: true, placeholder: 'Choisir un état', options: etats }),
        champ({ cle: 'transition-nouvelle:vers', nom: 'vers', type: 'choix', label: 'Vers l\'état', requis: true, placeholder: 'Choisir un état', options: etats }),
        champ({ cle: 'transition-nouvelle:role', nom: 'roles', type: 'choix', label: 'Rôle qui la déclenche', placeholder: 'Tout rôle qui peut modifier l\'objet', options: (w.rolesModule ?? []).map((r) => ({ valeur: [r.nom], libelle: r.label })) }),
      ],
      op: { op: 'ajouterTransition', ...base, transition: { id: '$id', label: '$label', from: '$de', to: '$vers', roles: '$roles' } },
    }));
  }
  if (ouvert('circuit-nouveau')) {
    const sans = (w.definition?.transitions ?? []).filter((t) => !t.approval && !t.system).map((t) => ({ valeur: t.id, libelle: t.label ?? t.id }));
    sortie.push(formulaire({
      id: 'circuit-nouveau', titre: 'Créer un circuit d\'approbation', element, bouton: 'Créer le circuit',
      aide: 'Un circuit se crée avec sa première étape ; les suivantes s\'ajoutent ensuite.',
      champs: [
        champ({ cle: 'circuit-nouveau:id', nom: 'circuit', label: 'Nom technique du circuit', requis: true, motif: MOTIF_ID, messageMotif: MESSAGE_ID, aide: 'Ex. validation' }),
        champ({ cle: 'circuit-nouveau:label', nom: 'libelleCircuit', label: 'Libellé du circuit', requis: true }),
        champ({ cle: 'circuit-nouveau:mode', nom: 'mode', type: 'choix', label: 'Les étapes se font', valeur: 'sequential', options: optionsDe(MODES) }),
        champ({ cle: 'circuit-nouveau:etape', nom: 'etape', label: 'Première étape : libellé', requis: true }),
        champ({ cle: 'circuit-nouveau:approbateur', nom: 'approbateur', type: 'choix', label: 'Première étape : approbateur', requis: true, placeholder: 'Choisir un rôle ou une règle', options: approbateurs(w) }),
        champ({ cle: 'circuit-nouveau:transition', nom: 'transition', type: 'choix', label: 'Transition qui le demande', placeholder: 'Aucune pour l\'instant', options: sans }),
      ],
      op: { op: 'ajouterEtapeApprobation', ...base, circuit: '$circuit', nouveauCircuit: { label: '$libelleCircuit', mode: '$mode' }, etape: { label: '$etape', approver: '$approbateur' } },
      suite: { op: 'modifierTransition', ...base, transition: '$transition', changements: { approval: '$circuit' } },
      suiteSi: 'transition',
    }));
  }
  return sortie.join('\n');
}

/** Propriétés du cycle (modifierCycle) et ses états, chacun avec son libellé, final et modifiable (modifierEtat). */
function proprietesCycle(w) {
  const element = elementCycle(w);
  const base = { module: w.module, fonctionnalite: w.fonctionnalite };
  const def = w.definition ?? {};
  const k = `cycle:${w.module}:${w.fonctionnalite}`;
  const op = (changements) => ({ element, op: { op: 'modifierCycle', ...base, changements } });
  const etats = (w.etats ?? []).map((e) => ({ valeur: e.code, libelle: e.label }));
  const lignes = (w.etats ?? []).map((e) => {
    const ke = `${k}:etat:${e.code}`;
    const ope = (changements) => ({ element, op: { op: 'modifierEtat', ...base, code: e.code, changements } });
    return `<li class="studio-etat-cycle" data-etat-cycle="${echapper(e.code)}">
  ${champ({ cle: `${ke}:label`, label: `Libellé de l'état « ${e.label ?? e.code} »`, valeur: e.label, vide: 'refus', saisie: ope({ label: '$' }) })}
  <div class="studio-cases-ligne">
  ${champ({ cle: `${ke}:final`, type: 'case', label: 'Final', valeur: (def.final ?? []).includes(e.code), saisie: ope({ final: '$' }) })}
  ${champ({ cle: `${ke}:modifiable`, type: 'case', label: 'Fiche modifiable', valeur: (def.editableStates ?? []).includes(e.code), saisie: ope({ modifiable: '$' }) })}
  </div>
</li>`;
  }).join('');
  return `<details class="studio-proprietes" data-proprietes-cycle open><summary>Propriétés du cycle de vie</summary>
<div class="studio-formulaire-champs">
${champ({ cle: `${k}:label`, label: 'Libellé', valeur: def.label ?? '', saisie: op({ label: '$' }) })}
${champ({ cle: `${k}:description`, type: 'zone', label: 'Description', valeur: def.description ?? '', saisie: op({ description: '$' }) })}
${champ({ cle: `${k}:initial`, type: 'choix', label: 'État initial', valeur: def.initial ?? null, options: etats, vide: 'refus', saisie: op({ initial: '$' }) })}
</div>
<h4>${echapper(`États (${(w.etats ?? []).length})`)}</h4>
<p class="studio-petit">Un code d'état ne se retire ni ne se renomme ici : les données en service s'en servent.</p>
<ul class="studio-etats-cycle" data-etats-cycle>${lignes}</ul>
</details>`;
}

/** Case « sur plusieurs dossiers » (bulk), et ce qu'elle change quand la transition est une décision d'approbation. */
function actionGroupee(w, t, k, op) {
  const decision = Boolean(t.approval) || Object.values(w.definition?.approvals ?? {}).some((c) => c?.onReject === t.id);
  const portee = 'Dans les listes et « Mes tâches », on coche les dossiers, puis on les traite ensemble. Chaque dossier garde ses contrôles et son historique.';
  return champ({
    cle: `${k}:bulk`, type: 'case', label: 'Peut se faire sur plusieurs dossiers à la fois', valeur: t.bulk === true, defaut: false, saisie: op({ bulk: '$' }),
    aide: decision && t.bulk ? `${portee} Un approbateur pourra décider sans ouvrir chaque dossier. Le bon de livraison le mentionnera.` : portee,
  });
}

// ---- Transition ---------------------------------------------------------------------------------------------------

/** Surface de la transition de l'adresse, dans la fiche de son cycle. */
function surfaceTransition(w, id) {
  const t = (w.definition?.transitions ?? []).find((x) => x.id === id);
  if (!t) return '';
  const element = elementCycle(w);
  const base = { module: w.module, fonctionnalite: w.fonctionnalite };
  const k = `transition:${w.module}:${w.fonctionnalite}:${id}`;
  const libelle = t.label ?? id;
  const op = (changements) => ({ element, op: { op: 'modifierTransition', ...base, transition: id, changements } });
  const liste = (cle, code) => ({ element, construire: 'transitionListe', args: { transition: id, cle, code } });
  const etats = (w.etats ?? []).map((e) => ({ valeur: e.code, libelle: e.label }));
  const de = [].concat(t.from ?? []);
  const cases = (cle, items, coches, legende) => `<fieldset class="studio-groupe-cases est-colonnes" data-transition-${cle}><legend>${echapper(legende)}</legend>
${items.map((x) => champ({ cle: `${k}:${cle}:${x.valeur}`, type: 'case', label: x.libelle, valeur: coches.includes(x.valeur), saisie: liste(cle, x.valeur) })).join('\n')}
</fieldset>`;
  const presente = (w.transitions ?? []).find((x) => x.id === id);
  const cond = avecActuelle(reglesDeCondition(w), t.when, `Condition écrite par l'assistant : ${presente?.garde ?? 'expression'}`);
  const circuits = Object.entries(w.definition?.approvals ?? {}).map(([c, d]) => ({ valeur: c, libelle: d?.label ?? c }));
  const menu = menuActions({
    cle: k, sujet: libelle,
    actions: [{ action: 'saisie-geste', libelle: 'Supprimer la transition…', icone: 'trash', danger: true, donnees: { geste: JSON.stringify({ cle: `transition:${id}`, element, op: { op: 'supprimerTransition', ...base, transition: id }, cible: { sorte: 'transition', module: w.module, fonctionnalite: w.fonctionnalite, cycle: w.nom, nom: id }, titre: `Supprimer la transition « ${libelle} » ?`, ouvrir: element }) } }],
  });
  return `<section class="studio-surface studio-surface-membre" data-surface-transition="${echapper(id)}" aria-label="${echapper(`Transition « ${libelle} »`)}">
<div class="studio-surface-tete"><h3>${echapper(`Transition « ${libelle} »`)}</h3>${menu}</div>
${confirmation(`transition:${id}`)}
<div class="studio-formulaire-champs">
${champ({ cle: `${k}:label`, label: 'Libellé du bouton', valeur: t.label ?? '', saisie: op({ label: '$' }) })}
${cases('from', etats, de, 'De l\'état')}
${champ({ cle: `${k}:to`, type: 'choix', label: 'Vers l\'état', valeur: t.to ?? null, options: etats, vide: 'refus', saisie: op({ to: '$' }) })}
${t.system ? '<p class="studio-petit">Transition réservée au système : aucun rôle ne la déclenche.</p>' : cases('roles', (w.rolesModule ?? []).map((r) => ({ valeur: r.nom, libelle: r.label })), t.roles ?? [], 'Rôles qui la déclenchent (aucun : tout rôle qui peut modifier l\'objet)')}
${cases('requires', (w.membres ?? []).map((m) => ({ valeur: m.nom, libelle: m.label })), t.requires ?? [], 'Champs à remplir avant de la franchir')}
${champ({ cle: `${k}:when`, type: 'choix', label: 'Condition', valeur: cond.valeur, placeholder: 'Toujours possible', options: cond.options, saisie: op({ when: '$' }), aide: 'Une condition est une règle nommée du module (usage « condition »).' })}
${zoneNouvelleRegle({ id: `regle:transition:${w.fonctionnalite}:${id}`, module: w.module, fonctionnalite: w.fonctionnalite, usage: 'condition', entite: w.entite ?? null, element, sujet: `la condition de « ${libelle} »`, suite: { op: 'modifierTransition', ...base, transition: id, changements: { when: { rule: '$nomRegle' } } } })}
${champ({ cle: `${k}:approval`, type: 'choix', label: 'Circuit d\'approbation', valeur: t.approval ?? null, placeholder: 'Sans approbation', options: circuits, saisie: op({ approval: '$' }) })}
${t.system ? '' : actionGroupee(w, t, k, op)}
</div>
</section>`;
}

// ---- Circuits d'approbation ---------------------------------------------------------------------------------------

/** Libellé d'un approbateur qu'aucune option ne dit (personne nommée, règle avec argument). */
const texteApprobateur = (a) => (a?.user ? `Personne : ${a.user}` : a?.rule ? `Règle : ${a.rule}${a.of ? ' (avec un argument)' : ''}` : 'Approbateur écrit par l\'assistant');

function surfaceEtape(w, circuit, c, e, position) {
  const element = elementCycle(w);
  const k = `etape:${w.module}:${w.fonctionnalite}:${circuit}:${position}`;
  const s = (args) => ({ element, construire: 'etape', args: { circuit, position, ...args } });
  const appro = avecActuelle(approbateurs(w), e.approver, texteApprobateur(e.approver));
  const presente = (w.transitions ?? []).find((t) => t.approbation && (w.definition?.transitions ?? []).find((x) => x.id === t.id)?.approval === circuit);
  const cond = avecActuelle(reglesDeCondition(w), e.when, `Condition écrite par l'assistant : ${presente?.approbation?.etapes?.[position]?.condition ?? 'expression'}`);
  const jours = /^P(\d+)D$/.exec(e.timeout ?? '');
  const escalade = e.onTimeout === 'escalate' ? avecActuelle(approbateurs(w), e.escalateTo, texteApprobateur(e.escalateTo)) : null;
  const n = c.steps.length;
  const sujet = `l'étape « ${e.label} »`;
  return `<li class="studio-etape-circuit" data-etape-circuit="${position}">
  <div class="studio-surface-tete"><strong>${echapper(`${position + 1}. ${e.label}`)}</strong><span class="studio-actions">
  ${position > 0 ? boutonSaisie({ libelle: 'Monter', sujet, element, construire: 'etapeDeplacer', args: { circuit, position, vers: position - 1 } }) : ''}
  ${position < n - 1 ? boutonSaisie({ libelle: 'Descendre', sujet, element, construire: 'etapeDeplacer', args: { circuit, position, vers: position + 1 } }) : ''}
  ${n > 1 ? boutonGeste({ libelle: 'Retirer', sujet, cle: `etape:${circuit}:${position}`, element, construire: 'etapeRetirer', args: { circuit, position }, titre: `Retirer l'étape « ${e.label} » ?`, verbe: 'Retirer', sansUtilise: true }) : ''}
  </span></div>
  ${confirmation(`etape:${circuit}:${position}`)}
  <div class="studio-formulaire-champs">
  ${champ({ cle: `${k}:label`, label: 'Libellé de l\'étape', valeur: e.label, vide: 'refus', saisie: s({ changements: { label: '$' } }) })}
  ${champ({ cle: `${k}:approver`, type: 'choix', label: 'Approbateur', valeur: appro.valeur, options: appro.options, vide: 'refus', saisie: s({ changements: { approver: '$' } }) })}
  ${zoneNouvelleRegle({ id: `regle:etape:${w.fonctionnalite}:${circuit}:${position}:approver`, module: w.module, fonctionnalite: w.fonctionnalite, usage: 'approver', entite: w.entite ?? null, element, sujet: `l'approbateur de ${sujet}`, suite: { construire: 'etape', args: { circuit, position, changements: { approver: { rule: '$nomRegle' } } } } })}
  ${champ({ cle: `${k}:when`, type: 'choix', label: 'Condition de l\'étape', valeur: cond.valeur, placeholder: 'Toujours', options: cond.options, saisie: s({ changements: { when: '$' } }) })}
  ${zoneNouvelleRegle({ id: `regle:etape:${w.fonctionnalite}:${circuit}:${position}:when`, module: w.module, fonctionnalite: w.fonctionnalite, usage: 'condition', entite: w.entite ?? null, element, sujet: `la condition de ${sujet}`, suite: { construire: 'etape', args: { circuit, position, changements: { when: { rule: '$nomRegle' } } } } })}
  ${champ({ cle: `${k}:timeout`, type: 'nombre', label: 'Délai (en jours)', valeur: jours ? Number(jours[1]) : '', aide: e.timeout && !jours ? `Délai actuel : ${e.timeout}` : 'Vide : pas de délai.', saisie: s({ jours: true }) })}
  ${e.timeout ? champ({ cle: `${k}:onTimeout`, type: 'choix', label: 'Le délai passé', valeur: e.onTimeout ?? null, placeholder: 'Rien', options: optionsDe(A_EXPIRATION), saisie: s({ expiration: true }) }) : ''}
  ${escalade ? champ({ cle: `${k}:escalateTo`, type: 'choix', label: 'Escalader vers', valeur: escalade.valeur, placeholder: 'Choisir un rôle ou une règle', options: escalade.options, saisie: s({ changements: { escalateTo: '$' } }) }) : ''}
  </div>
</li>`;
}

function surfaceCircuit(w, circuit, c) {
  const element = elementCycle(w);
  const base = { module: w.module, fonctionnalite: w.fonctionnalite };
  const k = `circuit:${w.module}:${w.fonctionnalite}:${circuit}`;
  const libelle = c.label ?? circuit;
  const op = (changements) => ({ element, op: { op: 'modifierCircuit', ...base, circuit, changements } });
  const transitions = (w.definition?.transitions ?? []).map((t) => ({ valeur: t.id, libelle: t.label ?? t.id }));
  const cite = (w.definition?.transitions ?? []).filter((t) => t.approval === circuit).map((t) => t.label ?? t.id);
  const menu = menuActions({
    cle: k, sujet: libelle,
    actions: [
      { action: 'panneau-ouvrir', libelle: 'Ajouter une étape', icone: 'plus', donnees: { panneau: `etape-nouvelle:${circuit}` } },
      // Un circuit qu'une transition demande ne se supprime pas : on le retire d'abord de la transition (section 6).
      ...(cite.length ? [] : [{ action: 'saisie-geste', libelle: 'Supprimer le circuit…', icone: 'trash', danger: true, donnees: { geste: JSON.stringify({ cle: `circuit:${circuit}`, element, op: { op: 'supprimerCircuit', ...base, circuit }, titre: `Supprimer le circuit « ${libelle} » ?`, sansUtilise: true }) } }]),
    ],
  });
  const ajout = ouvert(`etape-nouvelle:${circuit}`) ? formulaire({
    id: `etape-nouvelle:${circuit}`, titre: `Ajouter une étape à « ${libelle} »`, element, bouton: 'Ajouter l\'étape', aide: 'L\'étape s\'ajoute à la fin du circuit.',
    champs: [
      champ({ cle: `${k}:nouvelle:label`, nom: 'label', label: 'Libellé', requis: true }),
      champ({ cle: `${k}:nouvelle:approver`, nom: 'approbateur', type: 'choix', label: 'Approbateur', requis: true, placeholder: 'Choisir un rôle ou une règle', options: approbateurs(w) }),
    ],
    op: { op: 'ajouterEtapeApprobation', ...base, circuit, etape: { label: '$label', approver: '$approbateur' } },
  }) : '';
  // Relations vers une personne ; une relation déjà citée reste proposée même si elle n'en est plus une, pour la retirer.
  const personnes = [...(w.personnes ?? []), ...(c.excludeApprovers ?? []).filter((x) => !(w.personnes ?? []).some((p) => p.nom === x)).map((x) => ({ nom: x, label: x }))];
  const ecartes = personnes.length ? `<fieldset class="studio-groupe-cases est-colonnes" data-circuit-ecartes><legend>N'approuvent jamais</legend>
${personnes.map((p) => champ({ cle: `${k}:excludeApprovers:${p.nom}`, type: 'case', label: p.label, valeur: (c.excludeApprovers ?? []).includes(p.nom), saisie: { element, construire: 'circuitExclusion', args: { circuit, relation: p.nom } } })).join('\n')}
</fieldset>
<p class="studio-petit">Une étape dont la personne cochée est la seule à pouvoir approuver attend un autre approbateur.</p>` : '';
  const remplacants = avecActuelle([
    { valeur: true, libelle: 'Oui, par tout utilisateur' },
    ...(w.rolesModule ?? []).map((r) => ({ valeur: { role: r.nom }, libelle: `Oui, par un porteur du rôle « ${r.label} »` })),
  ], c.delegation || null, 'Oui, par un porteur d\'un rôle disparu');
  return `<section class="studio-surface studio-surface-circuit" data-circuit="${echapper(circuit)}" aria-label="${echapper(`Circuit « ${libelle} »`)}">
<div class="studio-surface-tete"><h4>${echapper(libelle)}</h4>${menu}</div>
<p class="studio-petit">${echapper(cite.length ? `Demandé par : ${cite.join(', ')}. Pour le supprimer, choisissez d'abord « Sans approbation » sur ${cite.length > 1 ? 'ces transitions' : 'cette transition'}.` : 'Aucune transition ne le demande encore : choisissez-le sur une transition.')}</p>
${confirmation(`circuit:${circuit}`)}
${ajout}
<div class="studio-formulaire-champs">
${champ({ cle: `${k}:label`, label: 'Libellé du circuit', valeur: c.label ?? '', saisie: op({ label: '$' }) })}
${champ({ cle: `${k}:mode`, type: 'choix', label: 'Les étapes se font', valeur: c.mode ?? 'sequential', options: optionsDe(MODES), saisie: op({ mode: '$' }) })}
${champ({ cle: `${k}:quorum`, type: 'choix', label: 'Pour approuver une étape', valeur: c.quorum ?? 'all', options: optionsDe(QUORUMS), saisie: op({ quorum: '$' }) })}
${champ({ cle: `${k}:onReject`, type: 'choix', label: 'Refuser déclenche', valeur: c.onReject ?? null, placeholder: 'Aucune transition', options: transitions, saisie: op({ onReject: '$' }) })}
${champ({ cle: `${k}:onNoApprover`, type: 'choix', label: 'Quand une étape n\'a aucun approbateur', valeur: c.onNoApprover ?? 'block', options: optionsDe(SANS_APPROBATEUR), saisie: op({ onNoApprover: '$' }) })}
${champ({ cle: `${k}:delegation`, type: 'choix', label: 'Une personne absente peut être remplacée', valeur: remplacants.valeur, placeholder: 'Non', options: remplacants.options, saisie: op({ delegation: '$' }) })}
${champ({ cle: `${k}:allowSelfApproval`, type: 'case', label: 'Le demandeur peut approuver lui-même', valeur: c.allowSelfApproval === true, defaut: false, saisie: op({ allowSelfApproval: '$' }) })}
${ecartes}
</div>
<h4>${echapper(`Étapes (${(c.steps ?? []).length})`)}</h4>
<ol class="studio-etapes-circuit" data-etapes-circuit>${(c.steps ?? []).map((e, i) => surfaceEtape(w, circuit, c, e, i)).join('')}</ol>
</section>`;
}

function surfacesCircuits(w) {
  const circuits = Object.entries(w.definition?.approvals ?? {});
  if (!circuits.length) return '<p class="studio-petit" data-circuits>Aucun circuit d\'approbation : créez-en un par le menu « Actions » du cycle.</p>';
  return `<div data-circuits>${circuits.map(([c, d]) => surfaceCircuit(w, c, d)).join('\n')}</div>`;
}

/**
 * Surfaces de la fiche d'un cycle de vie : menu, tête (garde, ligne d'état, panneaux), propriétés et états,
 * transition de l'adresse, circuits. Rend null pour un cycle sans définition lisible.
 */
export function surfacesCycle(w, transition) {
  if (!w.definition) return null;
  const cle = cleFiche(elementCycle(w));
  return {
    menu: menuCycle(w),
    tete: `${bandeauGarde()}${statutSaisie(cle)}${panneauxCycle(w)}`,
    transition: transition ? surfaceTransition(w, transition) : '',
    proprietes: proprietesCycle(w),
    circuits: surfacesCircuits(w),
  };
}

// ---- Créer un cycle de vie (fiche d'une fonctionnalité) ------------------------------------------------------------

/**
 * Surface de la fiche d'une fonctionnalité : son cycle de vie, ou de quoi le créer sur un attribut de type liste d'un
 * objet du module (l'état initial est la première valeur de la liste ; il se change ensuite sur la fiche du cycle).
 */
export function surfaceCycleDeLaFonctionnalite(f) {
  if (f.cycle) return `<p data-cycle-fonctionnalite>Cycle de vie : ${lienElement({ sorte: 'cycle', module: f.module, fonctionnalite: f.nom, nom: f.cycle.nom }, f.cycle.label)}</p>`;
  // Les cycles de vie sont un type d'élément d'une capacité (business-lifecycle) : sans elle, la surface ne l'offre
  // pas (conception-capacites.md, décision 6, amendée par le chantier 13) ; l'assistant propose de l'activer.
  if (etat.projet?.vues?.cycles === false) return '<p class="studio-petit" data-cycle-fonctionnalite>Pas de cycle de vie : les cycles de vie ne sont pas activés dans ce projet. Activez-les sur la page <a href="#/modele/application">Application</a>.</p>';
  const attributs = f.attributsEtat ?? [];
  if (!attributs.length) return '<p class="studio-petit" data-cycle-fonctionnalite>Pas de cycle de vie : il se crée sur un attribut de type liste d\'un objet du module (son état).</p>';
  const element = { sorte: 'fonctionnalite', module: f.module, nom: f.nom };
  const id = `cycle-nouveau:${f.nom}`;
  if (!ouvert(id)) return `<div class="studio-actions" data-cycle-fonctionnalite>${boutonPanneau(id, 'Créer un cycle de vie')}</div>`;
  return `<div data-cycle-fonctionnalite>${formulaire({
    id, titre: 'Créer un cycle de vie', element, bouton: 'Créer le cycle',
    aide: `L'état de chaque fiche est la valeur de l'attribut choisi ; le cycle commence à sa première valeur. ${pluriel(attributs.length, 'attribut possible', 'attributs possibles')}.`,
    champs: [
      champ({ cle: `${id}:etat`, nom: 'etat', type: 'choix', label: 'Attribut qui porte l\'état', requis: true, placeholder: 'Choisir un attribut', options: attributs.map((a) => ({ valeur: { entite: a.entite, attributEtat: a.attribut, initial: a.etats[0] }, libelle: `${a.entiteLabel} : ${a.label} (${a.etats.length} valeurs)` })) }),
      champ({ cle: `${id}:label`, nom: 'label', label: 'Libellé du cycle', requis: true }),
    ],
    op: { op: 'ajouterWorkflow', module: f.module, fonctionnalite: f.nom, '...$etat': true, label: '$label' },
  })}</div>`;
}
