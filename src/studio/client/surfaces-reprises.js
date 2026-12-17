// Studio, client : surfaces de saisie d'une reprise de données (docs/conception-reprise.md, section 13, étape 5 ;
// maquette UX-R2), sur le modèle des surfaces du chantier 13 (saisie.js) : libellé, description et forme du fichier ;
// chaque colonne liée (membre rempli, format de date, nombres, oui et non, table des valeurs, délier) ; valeurs fixes ;
// états admis ; identité des lignes et existant ; circuits ; exemptions ; options exceptionnelles ; rôles qui la
// lancent ; renommer, supprimer. Sur le résumé d'un module : déposer un fichier d'essai fictif, ajouter une reprise.
// Jamais de JSON : chaque geste est une opération typée.
import { echapper } from './commun.js';
import { etat } from './etat.js';
import { cleFiche } from './modele.js';
import { bandeauGarde, boutonGeste, champ, confirmation, constructeurs, enLecture, formulaire, menuActions, statutSaisie, valeurDuPanneau } from './saisie.js';

const ouvert = (id) => etat.panneau === id;
const boutonPanneau = (id, libelle, icone = 'plus') => `<wf-button ghost icon="${icone}" data-action="panneau-ouvrir" data-panneau="${echapper(id)}"${enLecture() ? ' disabled' : ''}>${echapper(libelle)}</wf-button>`;
const MOTIF_REPRISE = '^[a-z][a-z0-9]*(-[a-z0-9]+)*$';
const MESSAGE_REPRISE = 'Un nom technique de reprise s\'écrit en minuscules, mots séparés par des tirets, sans accent (ex. demandes).';
const ENCODAGES = [{ valeur: 'utf-8', libelle: 'UTF-8' }, { valeur: 'windows-1252', libelle: 'Windows-1252 (Excel sous Windows)' }];
const SEPARATEURS = [{ valeur: ';', libelle: 'Point-virgule' }, { valeur: ',', libelle: 'Virgule' }, { valeur: '\t', libelle: 'Tabulation' }];
const DECIMALES = [{ valeur: '.', libelle: 'Point (1250.50)' }, { valeur: ',', libelle: 'Virgule (1250,50)' }];
const MILLIERS = [{ valeur: '', libelle: 'Aucun' }, { valeur: ' ', libelle: 'Espace' }, { valeur: '\u00a0', libelle: 'Espace insécable' }, { valeur: '.', libelle: 'Point' }, { valeur: ',', libelle: 'Virgule' }];
const NOMBRES = new Set(['integer', 'decimal', 'amount', 'number']);
const textesDe = (v) => String(v ?? '').split(',').map((x) => x.trim()).filter(Boolean);

/** Membre de la fiche à jour (constructeurs, dans la file). */
const membreDe = (f, nom) => (f?.membres ?? []).find((m) => m.nom === nom);
const colonneDe = (f, entete) => f?.definition?.columns?.[entete];

/** Formats d'une colonne avec un format changé (null le retire). */
function avecFormat(f, args, cle, valeur) {
  const c = colonneDe(f, args.colonne);
  if (!c) return { erreur: 'cette colonne n\'est plus liée' };
  const formats = Object.fromEntries(Object.entries(c).filter(([k]) => k !== 'member' && k !== 'values'));
  if (valeur === null || valeur === undefined || valeur === '' || (Array.isArray(valeur) && !valeur.length)) delete formats[cle]; else formats[cle] = valeur;
  return { op: 'lierColonne', module: args.module, reprise: args.reprise, colonne: args.colonne, membre: c.member, formats };
}
constructeurs.formatDeColonne = (f, args, valeur) => avecFormat(f, args, args.format, args.liste ? textesDe(valeur) : valeur);

/** Membre rempli par une colonne : le relier garde ses formats s'ils valent pour le nouveau membre. */
constructeurs.membreDeColonne = (f, args, valeur) => {
  if (!valeur) return { erreur: 'choisissez le champ que remplit la colonne' };
  return { op: 'lierColonne', module: args.module, reprise: args.reprise, colonne: args.colonne, membre: valeur };
};

/** Code d'un texte de la table des valeurs : la table entière est réécrite (null retire l'entrée). */
constructeurs.codeDeValeur = (f, args, valeur) => {
  const c = colonneDe(f, args.colonne);
  if (!c) return { erreur: 'cette colonne n\'est plus liée' };
  const valeurs = { ...(c.values ?? {}) };
  if (valeur) valeurs[args.texte] = valeur; else delete valeurs[args.texte];
  return { op: 'definirCorrespondanceDeValeurs', module: args.module, reprise: args.reprise, colonne: args.colonne, valeurs: Object.keys(valeurs).length ? valeurs : null };
};
constructeurs.ajoutDeValeur = (f, args, v) => {
  const c = colonneDe(f, args.colonne);
  if (!c) return { erreur: 'cette colonne n\'est plus liée' };
  if (!v?.texte || !v?.code) return { erreur: 'indiquez le texte de l\'ancien outil et la valeur qu\'il donne' };
  return { op: 'definirCorrespondanceDeValeurs', module: args.module, reprise: args.reprise, colonne: args.colonne, valeurs: { ...(c.values ?? {}), [v.texte]: v.code } };
};

/** Valeur fixe lue selon le type du membre (oui/non, nombre, code, texte). */
constructeurs.valeurFixe = (f, args, v) => {
  const m = membreDe(f, v?.membre);
  if (!m) return { erreur: 'choisissez le champ' };
  const brut = String(v.valeur ?? '').trim();
  if (!brut) return { erreur: 'indiquez la valeur' };
  let valeur = brut;
  if (m.type === 'boolean') {
    if (!/^(oui|non|vrai|faux)$/i.test(brut)) return { erreur: 'répondez oui ou non' };
    valeur = /^(oui|vrai)$/i.test(brut);
  } else if (NOMBRES.has(m.type)) {
    valeur = Number(brut.replace(/\s/g, '').replace(',', '.'));
    if (!Number.isFinite(valeur)) return { erreur: 'indiquez un nombre' };
  } else if (m.valeurs) {
    const trouve = m.valeurs.find((x) => x.code === brut || x.label === brut);
    if (!trouve) return { erreur: `valeurs permises : ${m.valeurs.map((x) => x.label).join(', ')}` };
    valeur = trouve.code;
  }
  return { op: 'fixerValeur', module: args.module, reprise: args.reprise, membre: m.nom, valeur };
};

constructeurs.identiteDeReprise = (f, args, valeur) => ({ op: 'modifierReprise', module: args.module, reprise: args.reprise, changements: { match: valeur ? [valeur] : null } });
constructeurs.circuitsDeReprise = (f, args, valeur) => (valeur
  ? { op: 'ouvrirCircuitsALaReprise', module: args.module, reprise: args.reprise, auteur: valeur }
  : { op: 'nePasOuvrirCircuitsALaReprise', module: args.module, reprise: args.reprise });
constructeurs.motifDeCorrection = (f, args, valeur) => ({ op: 'modifierReprise', module: args.module, reprise: args.reprise, changements: { correctClosed: valeur ? { reason: valeur } : null } });

/** Surfaces de la fiche d'une reprise. */
export function surfacesReprise(r) {
  const def = r.definition;
  if (!def) return null;
  const element = { sorte: 'reprise', module: r.module, nom: r.nom };
  const cle = cleFiche(element);
  const k = `reprise:${r.module}:${r.nom}`;
  const args = { module: r.module, reprise: r.nom };
  const op = (changements) => ({ element, op: { op: 'modifierReprise', ...args, changements } });
  const menu = menuActions({
    cle: k, sujet: r.label,
    actions: [
      { action: 'panneau-ouvrir', libelle: 'Renommer…', icone: 'edit', donnees: { panneau: `renommer-reprise:${r.nom}` } },
      { action: 'saisie-geste', libelle: 'Supprimer la reprise…', icone: 'trash', danger: true, donnees: { geste: JSON.stringify({ cle: k, element, op: { op: 'supprimerReprise', ...args }, titre: `Supprimer la reprise « ${r.label} » ?`, ouvrir: { sorte: 'module', module: r.module, vue: 'reprises' } }) } },
    ],
  });
  const idN = `renommer-reprise:${r.nom}`;
  const renommer = ouvert(idN) ? formulaire({
    id: idN, titre: `Renommer la reprise « ${r.label} »`, element, bouton: 'Voir ce qui change',
    aide: 'Le nom technique change partout où la reprise est citée (rôles, scénarios) ; le libellé, lui, se change ci-dessous.',
    champs: [champ({ cle: `${idN}:nouveau`, nom: 'nouveau', label: 'Nouveau nom technique', valeur: r.nom, requis: true, motif: MOTIF_REPRISE, messageMotif: MESSAGE_REPRISE })],
    op: { op: 'renommer', module: r.module, genre: 'reprise', ancien: r.nom, nouveau: '$nouveau' },
    suite: { geste: { cle: k, titre: `Renommer la reprise « ${r.label} » ?`, verbe: 'Renommer', icone: 'edit' } },
  }) : '';
  const source = def.source ?? {};
  const proprietes = `<div class="studio-formulaire-champs" data-proprietes-reprise>
${champ({ cle: `${k}:label`, label: 'Libellé', valeur: def.label ?? '', vide: 'refus', saisie: op({ label: '$' }) })}
${champ({ cle: `${k}:description`, type: 'zone', label: 'Description', valeur: def.description ?? '', saisie: op({ description: '$' }) })}
${champ({ cle: `${k}:encodage`, type: 'choix', label: 'Encodage du fichier', valeur: source.encoding ?? 'utf-8', options: ENCODAGES, saisie: op({ source: { encoding: '$' } }) })}
${champ({ cle: `${k}:separateur`, type: 'choix', label: 'Séparateur', valeur: source.separator ?? ',', options: SEPARATEURS, saisie: op({ source: { separator: '$' } }) })}
${champ({ cle: `${k}:entete`, type: 'nombre', label: 'Ligne d\'en-tête', valeur: source.headerRow ?? 1, saisie: op({ source: { headerRow: '$' } }) })}
</div>`;

  // Colonnes liées : le membre rempli, puis les formats qui valent pour son type.
  const optionsMembres = (r.membres ?? []).filter((m) => !m.calcule && !m.numerote && (m.type !== 'relation' || m.versUn)).map((m) => ({ valeur: m.nom, libelle: m.label }));
  const colonnes = (r.colonnes ?? []).map((c) => {
    const a = { ...args, colonne: c.entete };
    const ck = `${k}:colonne:${c.entete}`;
    const champs = [champ({ cle: `${ck}:membre`, type: 'choix', label: `« ${c.entete} » remplit`, valeur: c.membre, options: optionsMembres, saisie: { element, construire: 'membreDeColonne', args: a } })];
    if (c.type === 'date') champs.push(champ({ cle: `${ck}:date`, type: 'choix', label: 'Format des dates', valeur: c.formats.dateFormat ?? 'YYYY-MM-DD', options: (r.formatsDeDate ?? []).map((x) => ({ valeur: x.code, libelle: x.label })), saisie: { element, construire: 'formatDeColonne', args: { ...a, format: 'dateFormat' } } }));
    if (NOMBRES.has(c.type)) {
      champs.push(champ({ cle: `${ck}:decimal`, type: 'choix', label: 'Décimales après', valeur: c.formats.decimal ?? '.', options: DECIMALES, saisie: { element, construire: 'formatDeColonne', args: { ...a, format: 'decimal' } } }));
      champs.push(champ({ cle: `${ck}:milliers`, type: 'choix', label: 'Milliers séparés par', valeur: c.formats.thousands ?? '', options: MILLIERS, saisie: { element, construire: 'formatDeColonne', args: { ...a, format: 'thousands' } } }));
    }
    if (c.type === 'boolean') {
      champs.push(champ({ cle: `${ck}:vrai`, label: 'Textes qui veulent dire oui', aide: 'Séparés par des virgules (ex. Oui, X)', valeur: (c.formats.true ?? []).join(', '), saisie: { element, construire: 'formatDeColonne', args: { ...a, format: 'true', liste: true } } }));
      champs.push(champ({ cle: `${ck}:faux`, label: 'Textes qui veulent dire non', valeur: (c.formats.false ?? []).join(', '), saisie: { element, construire: 'formatDeColonne', args: { ...a, format: 'false', liste: true } } }));
    }
    const m = (r.membres ?? []).find((x) => x.nom === c.membre);
    let valeurs = '';
    if (m?.valeurs) {
      const options = [{ valeur: '', libelle: 'Retirer cette correspondance' }, ...m.valeurs.map((x) => ({ valeur: x.code, libelle: x.label }))];
      const lignes = (c.valeurs ?? []).map((v) => champ({ cle: `${ck}:valeur:${v.texte}`, type: 'choix', label: `« ${v.texte} » donne`, valeur: v.code, options, saisie: { element, construire: 'codeDeValeur', args: { ...a, texte: v.texte } } })).join('\n');
      const idV = `${ck}:ajout-valeur`;
      const ajout = ouvert(idV) ? formulaire({
        id: idV, titre: `Ajouter une correspondance à « ${c.entete} »`, element, bouton: 'Ajouter',
        aide: 'Le texte tel qu\'il est écrit dans l\'ancien outil, et la valeur qu\'il donne.',
        champs: [
          champ({ cle: `${idV}:texte`, nom: 'texte', label: 'Texte de l\'ancien outil', requis: true, valeur: valeurDuPanneau(idV, 'texte', '') }),
          champ({ cle: `${idV}:code`, nom: 'code', type: 'choix', label: 'Donne', requis: true, valeur: valeurDuPanneau(idV, 'code', null), placeholder: 'Choisir', options: m.valeurs.map((x) => ({ valeur: x.code, libelle: x.label })) }),
        ],
        op: { construire: 'ajoutDeValeur', args: a, valeur: { texte: '$texte', code: '$code' } },
      }) : `<div class="studio-actions">${boutonPanneau(idV, 'Ajouter une correspondance')}</div>`;
      valeurs = `<div class="studio-valeurs-reprise" data-valeurs-colonne="${echapper(c.entete)}">${lignes}${ajout}</div>`;
    }
    const delier = boutonGeste({ libelle: 'Délier', icone: 'x', sujet: `la colonne « ${c.entete} »`, cle: ck, element, op: { op: 'delierColonne', ...a }, titre: `Délier la colonne « ${c.entete} » ?`, verbe: 'Délier', sansUtilise: true });
    return `<details class="studio-technique" data-colonne-reprise="${echapper(c.entete)}"><summary>${echapper(`Changer « ${c.entete} »`)}</summary>${confirmation(ck)}<div class="studio-formulaire-champs">${champs.join('\n')}</div>${valeurs}<div class="studio-actions">${delier}</div></details>`;
  });
  const idL = `${k}:lier`;
  const lier = ouvert(idL) ? formulaire({
    id: idL, titre: 'Lier une colonne', element, bouton: 'Lier',
    aide: 'L\'en-tête tel qu\'il est écrit dans le fichier, et le champ qu\'il remplit. Les formats se règlent ensuite.',
    champs: [
      champ({ cle: `${idL}:colonne`, nom: 'colonne', label: 'En-tête de la colonne', requis: true, valeur: valeurDuPanneau(idL, 'colonne', '') }),
      champ({ cle: `${idL}:membre`, nom: 'membre', type: 'choix', label: 'Remplit', requis: true, valeur: valeurDuPanneau(idL, 'membre', null), placeholder: 'Choisir', options: optionsMembres }),
    ],
    op: { op: 'lierColonne', ...args, colonne: '$colonne', membre: '$membre' },
  }) : `<div class="studio-actions">${boutonPanneau(idL, 'Lier une colonne')}</div>`;

  // Valeurs fixes : retrait, et « Fixer une valeur… » (ouvert sur un membre non couvert).
  const retraitsFixes = (r.constantes ?? []).map((c) => boutonGeste({ libelle: 'Retirer', icone: 'x', sujet: `la valeur fixe de « ${c.label} »`, cle: `${k}:fixe:${c.membre}`, element, op: { op: 'retirerValeurFixe', ...args, membre: c.membre }, titre: `Retirer la valeur fixe de « ${c.label} » ?`, verbe: 'Retirer', sansUtilise: true }));
  const idF = etat.panneau?.startsWith(`${k}:fixer`) ? etat.panneau : null;
  const fixer = idF ? formulaire({
    id: idF, titre: 'Fixer une valeur', element, bouton: 'Fixer',
    aide: 'Toutes les lignes reçoivent cette valeur ; pour une liste, son libellé ou son code ; pour oui ou non, « oui » ou « non ».',
    champs: [
      champ({ cle: `${idF}:membre`, nom: 'membre', type: 'choix', label: 'Champ', requis: true, valeur: valeurDuPanneau(idF, 'membre', idF.split(':fixer:')[1] ?? null), placeholder: 'Choisir', options: (r.membres ?? []).filter((m) => !m.rempli && m.type !== 'relation' && !m.calcule && !m.numerote).map((m) => ({ valeur: m.nom, libelle: m.label })) }),
      champ({ cle: `${idF}:valeur`, nom: 'valeur', label: 'Valeur', requis: true, valeur: valeurDuPanneau(idF, 'valeur', '') }),
    ],
    op: { construire: 'valeurFixe', args, valeur: { membre: '$membre', valeur: '$valeur' } },
  }) : '';

  // États admis : une case par état possible du membre d'état repris.
  const etats = (r.membres ?? []).filter((m) => m.etat && m.rempli).map((m) => {
    const admis = new Set((def.states?.[m.nom] ?? []));
    const cases = (m.valeurs ?? []).map((v) => champ({
      cle: `${k}:etat:${m.nom}:${v.code}`, type: 'case', label: `${v.label}${(m.attente ?? []).includes(v.code) ? ' (attend une approbation)' : ''}`, valeur: admis.has(v.code),
      saisie: { element, siCoche: { op: 'admettreEtat', ...args, membre: m.nom, etat: v.code }, siDecoche: { op: 'retirerEtat', ...args, membre: m.nom, etat: v.code } },
    })).join('\n');
    return `<fieldset class="studio-groupe-cases est-colonnes" data-etats-reprise="${echapper(m.nom)}"><legend>${echapper(`« ${m.label} » : états admis, écrits sans transition`)}</legend>${cases}</fieldset>`;
  }).join('');

  const optionsIdentite = [{ valeur: '', libelle: 'Clé métier de l\'objet' }, ...(r.membres ?? []).filter((m) => m.rempli && m.type !== 'relation').map((m) => ({ valeur: m.nom, libelle: m.label }))];
  const auteurs = [{ valeur: '', libelle: 'Ne pas ouvrir de circuit' }, ...(r.membres ?? []).filter((m) => m.type === 'relation' && m.versUn && m.rempli).map((m) => ({ valeur: m.nom, libelle: `Ouvrir, auteur d'origine : ${m.label}` }))];
  const identite = `<div class="studio-formulaire-champs" data-identite-reprise>
${champ({ cle: `${k}:match`, type: 'choix', label: 'Les lignes sont reconnues par', valeur: def.match?.[0] ?? '', options: optionsIdentite, saisie: { element, construire: 'identiteDeReprise', args } })}
${champ({ cle: `${k}:existant`, type: 'choix', label: 'Enregistrement qui existe déjà', valeur: def.onExisting ?? 'reject', options: [{ valeur: 'reject', libelle: 'Refuser la ligne s\'il diffère' }, { valeur: 'update', libelle: 'Le modifier s\'il vient de cette reprise' }], saisie: op({ onExisting: '$' }) })}
${champ({ cle: `${k}:circuits`, type: 'choix', label: 'Circuits d\'approbation en attente', valeur: def.openCircuits?.author ?? '', options: auteurs, saisie: { element, construire: 'circuitsDeReprise', args } })}
</div>`;

  const exemptions = [
    ...(r.membres ?? []).filter((m) => m.notInPast && m.rempli).map((m) => champ({
      cle: `${k}:exempt:${m.nom}`, type: 'case', label: `« ${m.label} » peut être dans le passé`, valeur: (def.exempt?.notInPast ?? []).includes(m.nom),
      saisie: { element, siCoche: { op: 'exempterDeControle', ...args, membre: m.nom }, siDecoche: { op: 'leverExemption', ...args, membre: m.nom } },
    })),
    ...(r.reglesValidation ?? []).map((x) => champ({
      cle: `${k}:exempt-regle:${x.nom}`, type: 'case', label: `Ne pas appliquer la règle « ${x.label} »`, valeur: (def.exempt?.rules ?? []).includes(x.nom),
      saisie: { element, siCoche: { op: 'exempterDeControle', ...args, regle: x.nom }, siDecoche: { op: 'leverExemption', ...args, regle: x.nom } },
    })),
  ].join('\n');
  const options = `<div class="studio-formulaire-champs" data-options-reprise>
${champ({ cle: `${k}:correctClosed`, type: 'zone', label: 'Motif pour corriger des enregistrements clos', aide: 'Laissez vide : un enregistrement clos n\'est jamais modifié par la reprise. Le motif paraît en réserve au bon de livraison.', valeur: def.correctClosed?.reason ?? '', saisie: { element, construire: 'motifDeCorrection', args } })}
${champ({ cle: `${k}:unscoped`, type: 'case', label: 'Admettre une structure vide (objet cloisonné)', valeur: def.unscoped === 'allow', saisie: { element, siCoche: { op: 'modifierReprise', ...args, changements: { unscoped: 'allow' } }, siDecoche: { op: 'modifierReprise', ...args, changements: { unscoped: null } } } })}
</div>`;

  const roles = (r.roles ?? []).map((x) => champ({
    cle: `${k}:role:${x.nom}`, type: 'case', label: x.label, valeur: x.autorise,
    saisie: { element, siCoche: { op: 'autoriserReprise', module: r.module, role: x.nom, reprise: r.nom }, siDecoche: { op: 'retirerAutorisationDeReprise', module: r.module, role: x.nom, reprise: r.nom } },
  })).join('\n');

  return {
    menu,
    tete: `${bandeauGarde()}${statutSaisie(cle)}${confirmation(k)}${(r.constantes ?? []).map((c) => confirmation(`${k}:fixe:${c.membre}`)).join('')}${renommer}`,
    proprietes,
    colonnes: colonnes.join(''),
    lier,
    boutonFixer: (membre) => (enLecture() ? '' : `<wf-button ghost icon="plus" data-action="panneau-ouvrir" data-panneau="${echapper(`${k}:fixer:${membre ?? ''}`)}">Fixer une valeur…</wf-button>`),
    retraitsFixes,
    fixer,
    etats,
    identite,
    exemptions: exemptions ? `<fieldset class="studio-groupe-cases" data-exemptions-reprise><legend>Exemptions (en réserve au bon de livraison)</legend>${exemptions}</fieldset>` : '',
    options,
    roles: roles ? `<fieldset class="studio-groupe-cases est-colonnes" data-cases-roles-reprise><legend>Qui peut lancer la reprise</legend>${roles}</fieldset>` : '<p class="studio-petit">Le module n\'a aucun rôle.</p>',
  };
}

/**
 * Lier une colonne du fichier d'essai qui n'est pas liée (inventaire) : une liste des champs, qui part à son choix.
 */
export function lierDepuisLInventaire(r, entete) {
  if (!r.definition || enLecture()) return '';
  const element = { sorte: 'reprise', module: r.module, nom: r.nom };
  const options = (r.membres ?? []).filter((m) => !m.calcule && !m.numerote && (m.type !== 'relation' || m.versUn)).map((m) => ({ valeur: m.nom, libelle: m.label }));
  return champ({ cle: `reprise:${r.module}:${r.nom}:inventaire:${entete}`, type: 'choix', label: `Lier « ${entete} » à`, valeur: null, placeholder: 'Colonne ignorée', options, saisie: { element, construire: 'membreDeColonne', args: { module: r.module, reprise: r.nom, colonne: entete } } });
}

/**
 * Surface du résumé d'un module dans la vue « Reprises » : déposer un fichier d'essai fictif (CSV, envoyé à
 * POST /api/ressources puis mis en place par deposerFichierDImport), ajouter une reprise.
 */
export function surfaceModuleReprises(module, fiche, entites) {
  if (!fiche || fiche.erreur || fiche.incomplet) return '';
  const element = { sorte: 'module', module };
  const cle = cleFiche(element);
  const id = `reprise-nouvelle:${module}`;
  const v = (nom, defaut) => valeurDuPanneau(id, nom, defaut);
  const depot = `<div class="studio-depot" data-depot-fichier-import="${echapper(module)}">
  <label class="studio-depot-libelle" for="depot-import-${echapper(module)}">Déposer un fichier d'essai fictif (CSV, au plus 2 000 lignes). Jamais un fichier réel : il entre dans le projet.</label>
  <input type="file" id="depot-import-${echapper(module)}" accept="text/csv,.csv" data-fichier-import${enLecture() ? ' disabled' : ''}>
  <wf-button icon="upload" data-action="deposer-fichier-import" data-module="${echapper(module)}"${enLecture() ? ' disabled' : ''}>Déposer</wf-button>
</div>`;
  // Capacité import non activée : ajouterReprise serait refusée ; l'activation passe par une proposition.
  if (!etat.projet?.vues?.reprises) {
    return `<section class="studio-surface" data-surface-reprises="${echapper(module)}" aria-label="Saisies des reprises du module"><wf-alert variant="info" title="Capacité « Reprise de données » non activée" data-reprise-non-activee>La reprise de données n'est pas activée pour ce projet. L'activer passe par une proposition à garder : demandez-la par « Proposer un changement » (« Activer la reprise de données et ajouter une reprise »).</wf-alert></section>`;
  }
  const creer = ouvert(id) ? formulaire({
    id, titre: 'Ajouter une reprise', element, bouton: 'Ajouter la reprise',
    aide: 'Une reprise remplit un objet depuis un fichier CSV de l\'ancien outil, une fois, au démarrage. Ses colonnes se lient ensuite sur sa fiche.',
    champs: [
      champ({ cle: `${id}:nom`, nom: 'reprise', label: 'Nom technique', requis: true, valeur: v('reprise', ''), motif: MOTIF_REPRISE, messageMotif: MESSAGE_REPRISE, aide: 'Ex. demandes' }),
      champ({ cle: `${id}:label`, nom: 'label', label: 'Libellé', requis: true, valeur: v('label', '') }),
      champ({ cle: `${id}:entite`, nom: 'entite', type: 'choix', label: 'Objet qu\'elle remplit', requis: true, valeur: v('entite', null), placeholder: 'Choisir', options: entites.map((e) => ({ valeur: e.nom, libelle: e.label })) }),
      champ({ cle: `${id}:encodage`, nom: 'encodage', type: 'choix', label: 'Encodage du fichier', requis: true, valeur: v('encodage', 'utf-8'), options: ENCODAGES }),
      champ({ cle: `${id}:separateur`, nom: 'separateur', type: 'choix', label: 'Séparateur', requis: true, valeur: v('separateur', ';'), options: SEPARATEURS }),
    ],
    op: { op: 'ajouterReprise', module, reprise: '$reprise', label: '$label', entite: '$entite', source: { format: 'csv', encoding: '$encodage', separator: '$separateur' } },
  }) : `<div class="studio-actions">${boutonPanneau(id, 'Ajouter une reprise')}</div>`;
  return `<section class="studio-surface" data-surface-reprises="${echapper(module)}" aria-label="Saisies des reprises du module">${bandeauGarde()}${statutSaisie(cle)}${depot}${creer}</section>`;
}
