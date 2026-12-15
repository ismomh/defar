// Studio, client : surfaces de saisie d'une reprise de données (docs/conception-reprise.md, section 13, étape 5), sur
// le modèle des surfaces du chantier 13 (saisie.js) : libellé, description, source, conduite sur l'existant ; le membre
// et le format de chaque colonne (une liste) ; la table des valeurs d'une colonne liée à une liste ou à un état (un
// tableau) ; valeurs fixes, états admis, circuits, exemptions, rôles qui la lancent ; supprimer. Sur le résumé d'un
// module : déposer un fichier d'import d'essai, créer une reprise. Jamais de JSON : chaque geste est une opération typée.
import { echapper } from './commun.js';
import { etat } from './etat.js';
import { cleFiche } from './modele.js';
import { bandeauGarde, boutonGeste, champ, confirmation, constructeurs, enLecture, formulaire, menuActions, statutSaisie, valeurDuPanneau } from './saisie.js';

const ouvert = (id) => etat.panneau === id;
const boutonPanneau = (id, libelle, icone = 'plus') => `<wf-button ghost icon="${icone}" data-action="panneau-ouvrir" data-panneau="${echapper(id)}"${enLecture() ? ' disabled' : ''}>${echapper(libelle)}</wf-button>`;
const MOTIF_REPRISE = '^[a-z][a-z0-9]*(-[a-z0-9]+)*$';
const MESSAGE_REPRISE = 'Un nom technique de reprise s\'écrit en minuscules, mots séparés par des tirets, sans accent (ex. demandes).';

/** Sources proposées à la création d'une reprise : jamais devinées, choisies par l'analyste. */
const SOURCES = [
  { valeur: { format: 'csv', encoding: 'utf-8', separator: ';' }, libelle: 'CSV en UTF-8, point-virgule' },
  { valeur: { format: 'csv', encoding: 'utf-8', separator: ',' }, libelle: 'CSV en UTF-8, virgule' },
  { valeur: { format: 'csv', encoding: 'windows-1252', separator: ';' }, libelle: 'CSV en Windows-1252 (Excel), point-virgule' },
  { valeur: { format: 'csv', encoding: 'windows-1252', separator: ',' }, libelle: 'CSV en Windows-1252 (Excel), virgule' },
  { valeur: { format: 'xlsx' }, libelle: 'Classeur xlsx (préciser la feuille)' },
];
const FORMATS_DE_DATE = ['YYYY-MM-DD', 'DD/MM/YYYY', 'DD-MM-YYYY', 'DD.MM.YYYY', 'MM/DD/YYYY'];
const TYPES = { text: 'texte', integer: 'entier', decimal: 'décimal', amount: 'montant', boolean: 'oui ou non', date: 'date', datetime: 'date et heure', enum: 'liste', state: 'état', relation: 'clé d\'un enregistrement', relations: 'clés de plusieurs enregistrements' };
const libelleMembre = (m) => `${m.label ?? m.nom}${TYPES[m.type] ? ` (${TYPES[m.type]})` : ''}`;

/** Membres reprenables d'une fiche de reprise, et leur nature. */
const reprenables = (d) => (d.choix?.membres ?? []).filter((m) => m.reprenable !== false);
const natureDe = (d, membre) => (d.choix?.membres ?? []).find((m) => m.nom === membre) ?? null;
/** Membres repris par une colonne ou une valeur fixe. */
const repris = (d) => new Set([...Object.values(d.definition?.columns ?? {}).map((c) => c?.member), ...Object.keys(d.definition?.constants ?? {})]);

// ---- Constructeurs (opération construite dans la file, sur la fiche que la page tient alors) ---------------------

/** Membre d'une colonne : « Sans correspondance » délie, un membre lie (formats gardés s'ils valent encore). */
constructeurs.colonneReprise = (f, { module, reprise, colonne }, membre) => {
  if (membre === '') return { op: 'delierColonne', module, reprise, colonne };
  if (!membre) return { erreur: 'choisissez le champ que remplit la colonne' };
  return { op: 'lierColonne', module, reprise, colonne, membre };
};

/** Format de date d'une colonne liée : la correspondance est relue sur la fiche, le format seul change. */
constructeurs.formatReprise = (f, { module, reprise, colonne }, dateFormat) => {
  const c = f?.definition?.columns?.[colonne];
  if (!c) return { erreur: 'la colonne n\'est plus liée' };
  const { member, values: _v, dateFormat: _d, ...formats } = c;
  return { op: 'lierColonne', module, reprise, colonne, membre: member, formats: { ...formats, ...(dateFormat ? { dateFormat } : {}) } };
};

/** Une ligne de la table des valeurs : la table entière est réécrite, relue sur la fiche. */
constructeurs.valeurReprise = (f, { module, reprise, colonne, texte }, code) => {
  const table = { ...(f?.definition?.columns?.[colonne]?.values ?? {}) };
  if (code) table[texte] = code; else delete table[texte];
  return { op: 'definirCorrespondanceDeValeurs', module, reprise, colonne, valeurs: Object.keys(table).length ? table : null };
};

/** Source changée par morceau (encodage, séparateur, feuille, ligne d'en-tête) : le reste de la source est gardé. */
constructeurs.sourceReprise = (f, { module, reprise, cle }, valeur) => {
  const source = { ...(f?.definition?.source ?? {}) };
  if (valeur === null || valeur === '' || valeur === undefined) delete source[cle]; else source[cle] = valeur;
  return { op: 'modifierReprise', module, reprise, changements: { source } };
};

/** Ouverture des circuits : un auteur les ouvre, « aucun » les ferme. */
constructeurs.circuitsReprise = (f, { module, reprise }, auteur) => (auteur
  ? { op: 'ouvrirCircuitsALaReprise', module, reprise, auteur }
  : { op: 'nePasOuvrirCircuitsALaReprise', module, reprise });

/** Valeur fixe : convertie selon la nature du membre (nombre, oui ou non, code). */
constructeurs.valeurFixeReprise = (f, { module, reprise }, { membre, valeur }) => {
  if (!membre) return { erreur: 'choisissez le champ fixé' };
  const t = natureDe(f, membre)?.type;
  let v = valeur;
  if (['integer', 'decimal', 'amount'].includes(t)) v = Number(String(valeur ?? '').replace(',', '.'));
  if (t === 'boolean') v = valeur === true || /^(oui|vrai|true)$/i.test(String(valeur ?? ''));
  if (v === null || v === undefined || v === '' || Number.isNaN(v)) return { erreur: 'précisez la valeur' };
  return { op: 'fixerValeur', module, reprise, membre, valeur: v };
};

/** Exemption : d'un champ (pas dans le passé) ou d'une règle. */
constructeurs.exemptionReprise = (f, { module, reprise }, choix) => (choix ? { op: 'exempterDeControle', module, reprise, ...choix } : { erreur: 'choisissez le contrôle à lever' });

// ---- Fiche d'une reprise -----------------------------------------------------------------------------------

/** Liste du membre d'une colonne du fichier (liée ou sans correspondance). */
export function champColonne(d, colonne, membre) {
  const element = { sorte: 'reprise', module: d.module, nom: d.nom };
  const options = [{ valeur: '', libelle: 'Sans correspondance' }, ...reprenables(d).map((m) => ({ valeur: m.nom, libelle: libelleMembre(m) }))];
  return champ({
    cle: `reprise:${d.module}:${d.nom}:colonne:${colonne}`, type: 'choix', label: `Colonne « ${colonne} »`, valeur: membre ?? '', options,
    saisie: { element, construire: 'colonneReprise', args: { module: d.module, reprise: d.nom, colonne } },
  });
}

/** Format de date d'une colonne liée à une date (liste), ou rien. */
export function champFormat(d, colonne) {
  const c = d.definition?.columns?.[colonne];
  const t = natureDe(d, c?.member)?.type;
  if (!['date', 'datetime'].includes(t)) return '';
  const element = { sorte: 'reprise', module: d.module, nom: d.nom };
  return champ({
    cle: `reprise:${d.module}:${d.nom}:format:${colonne}`, type: 'choix', label: 'Format des dates', valeur: c.dateFormat ?? '',
    options: [{ valeur: '', libelle: 'Format ISO ou date du tableur' }, ...FORMATS_DE_DATE.map((x) => ({ valeur: x, libelle: x }))],
    saisie: { element, construire: 'formatReprise', args: { module: d.module, reprise: d.nom, colonne } },
  });
}

/**
 * Tableau des valeurs d'une colonne liée à une liste ou à un état : une ligne par valeur distincte du fichier (et par
 * texte déjà déclaré), avec le code choisi. Déclarée, la table fait seule foi.
 */
export function tableDesValeurs(d, colonne, distinctes = []) {
  const c = d.definition?.columns?.[colonne];
  const nature = natureDe(d, c?.member);
  if (!nature?.codes?.length) return '';
  const element = { sorte: 'reprise', module: d.module, nom: d.nom };
  const declarees = c.values ?? {};
  const textes = [...new Set([...distinctes.filter((x) => typeof x === 'string' && x !== ''), ...Object.keys(declarees)])];
  if (!textes.length) return '';
  const lignes = textes.map((texte) => `<tr><th scope="row">${echapper(texte)}</th><td>${champ({
    cle: `reprise:${d.module}:${d.nom}:valeur:${colonne}:${texte}`, type: 'choix', label: `« ${texte} » devient`, cache: true, valeur: declarees[texte] ?? '',
    options: [{ valeur: '', libelle: Object.keys(declarees).length ? 'Non déclarée (ligne refusée)' : 'Lue telle quelle' }, ...nature.codes.map((code) => ({ valeur: code, libelle: code }))],
    saisie: { element, construire: 'valeurReprise', args: { module: d.module, reprise: d.nom, colonne, texte } },
  })}</td></tr>`).join('');
  return `<table class="studio-table-valeurs" data-table-valeurs="${echapper(colonne)}"><caption class="studio-petit">${echapper(`Valeurs de « ${colonne} » ${Object.keys(declarees).length ? '(table déclarée : elle fait seule foi)' : '(sans table : chaque texte doit être un code ou un libellé)'}`)}</caption><thead><tr><th scope="col">Texte du fichier</th><th scope="col">Valeur</th></tr></thead><tbody>${lignes}</tbody></table>`;
}

/** Surfaces de la fiche d'une reprise : menu, tête, propriétés, valeurs fixes, états, circuits, exemptions, rôles. */
export function surfacesReprise(d) {
  const def = d.definition;
  if (!def) return null;
  const element = { sorte: 'reprise', module: d.module, nom: d.nom };
  const cle = cleFiche(element);
  const k = `reprise:${d.module}:${d.nom}`;
  const op = (changements) => ({ element, op: { op: 'modifierReprise', module: d.module, reprise: d.nom, changements } });
  const menu = menuActions({
    cle: k, sujet: d.label,
    actions: [{ action: 'saisie-geste', libelle: 'Supprimer la reprise…', icone: 'trash', danger: true, donnees: { geste: JSON.stringify({ cle: k, element, op: { op: 'supprimerReprise', module: d.module, reprise: d.nom }, titre: `Supprimer la reprise « ${d.label} » ?`, ouvrir: { sorte: 'module', module: d.module, vue: 'reprises' } }) } }],
  });
  const source = def.source ?? {};
  const champSource = (cleSource, label, type, valeur, options) => champ({
    cle: `${k}:source:${cleSource}`, type, label, valeur, options,
    saisie: { element, construire: 'sourceReprise', args: { module: d.module, reprise: d.nom, cle: cleSource } },
  });
  const sourceChamps = source.format === 'csv'
    ? `${champSource('encoding', 'Encodage', 'choix', source.encoding ?? 'utf-8', [{ valeur: 'utf-8', libelle: 'UTF-8' }, { valeur: 'windows-1252', libelle: 'Windows-1252 (Excel)' }])}
${champSource('separator', 'Séparateur', 'choix', source.separator ?? ';', [{ valeur: ';', libelle: 'Point-virgule' }, { valeur: ',', libelle: 'Virgule' }, { valeur: '\t', libelle: 'Tabulation' }])}`
    : champSource('sheet', 'Feuille', 'texte', source.sheet ?? '');
  const proprietes = `<div class="studio-formulaire-champs" data-proprietes-reprise>
${champ({ cle: `${k}:label`, label: 'Libellé', valeur: def.label ?? '', vide: 'refus', saisie: op({ label: '$' }) })}
${champ({ cle: `${k}:description`, type: 'zone', label: 'Description', valeur: def.description ?? '', saisie: op({ description: '$' }) })}
${sourceChamps}
${champSource('headerRow', 'Ligne d\'en-tête', 'nombre', source.headerRow ?? 1)}
${champ({ cle: `${k}:onExisting`, type: 'choix', label: 'Enregistrement déjà là', valeur: def.onExisting ?? 'reject', options: [{ valeur: 'reject', libelle: 'Refuser la ligne si ses valeurs diffèrent' }, { valeur: 'update', libelle: 'Le mettre à jour s\'il n\'a été écrit que par cette reprise' }], saisie: op({ onExisting: '$' }) })}
</div>`;

  // Valeurs fixes : retrait par ligne, ajout par un petit formulaire (le champ, puis sa valeur selon sa nature).
  const retraitsFixes = (d.valeursFixes ?? []).map((v) => boutonGeste({
    libelle: 'Retirer', icone: 'x', sujet: v.phrase, cle: `${k}:fixe:${v.membre}`, element,
    op: { op: 'retirerValeurFixe', module: d.module, reprise: d.nom, membre: v.membre }, titre: `Ne plus fixer « ${v.membre} » ?`, verbe: 'Retirer',
  }));
  const idFixe = `${k}:fixer`;
  const membreFixe = valeurDuPanneau(idFixe, 'membre', null);
  const natureFixe = natureDe(d, membreFixe);
  const pris = repris(d);
  const champValeur = natureFixe?.codes?.length
    ? champ({ cle: `${idFixe}:valeur`, nom: 'valeur', type: 'choix', label: 'Valeur', requis: true, valeur: valeurDuPanneau(idFixe, 'valeur', null), placeholder: 'Choisir', options: natureFixe.codes.map((c) => ({ valeur: c, libelle: c })) })
    : natureFixe?.type === 'boolean'
      ? champ({ cle: `${idFixe}:valeur`, nom: 'valeur', type: 'choix', label: 'Valeur', requis: true, valeur: valeurDuPanneau(idFixe, 'valeur', true), options: [{ valeur: true, libelle: 'Oui' }, { valeur: false, libelle: 'Non' }] })
      : champ({ cle: `${idFixe}:valeur`, nom: 'valeur', type: ['integer', 'decimal', 'amount'].includes(natureFixe?.type) ? 'nombre' : 'texte', label: natureFixe?.type === 'relation' ? 'Clé de l\'enregistrement visé' : 'Valeur', requis: true, valeur: valeurDuPanneau(idFixe, 'valeur', '') });
  const fixer = ouvert(idFixe) ? formulaire({
    id: idFixe, titre: 'Fixer une valeur pour toutes les lignes', element, bouton: 'Fixer',
    aide: 'Pour un champ que le fichier ne porte pas (origine des données, catégorie unique…).',
    champs: [
      champ({ cle: `${idFixe}:membre`, nom: 'membre', type: 'choix', label: 'Champ', requis: true, recharger: true, valeur: membreFixe, placeholder: 'Choisir', options: reprenables(d).filter((m) => !pris.has(m.nom) && m.type !== 'relations').map((m) => ({ valeur: m.nom, libelle: libelleMembre(m) })) }),
      ...(membreFixe ? [champValeur] : []),
    ],
    op: { construire: 'valeurFixeReprise', args: { module: d.module, reprise: d.nom }, valeur: { membre: '$membre', valeur: '$valeur' } },
  }) : `<div class="studio-actions">${boutonPanneau(idFixe, 'Fixer une valeur')}</div>`;

  // États admis : une case par état du cycle, pour chaque membre d'état repris.
  const etats = (d.choix?.etats ?? []).filter((e) => pris.has(e.membre)).map((e) => {
    const admis = new Set(def.states?.[e.membre] ?? []);
    const cases = e.codes.map((code) => champ({
      cle: `${k}:etat:${e.membre}:${code}`, type: 'case', label: `${code}${e.attente.includes(code) ? ' (en attente d\'approbation)' : ''}`, valeur: admis.has(code),
      saisie: { element, siCoche: { op: 'admettreEtat', module: d.module, reprise: d.nom, membre: e.membre, etat: code }, siDecoche: { op: 'retirerEtat', module: d.module, reprise: d.nom, membre: e.membre, etat: code } },
    })).join('\n');
    return `<fieldset class="studio-groupe-cases est-colonnes" data-cases-etats="${echapper(e.membre)}"><legend>${echapper(`États admis pour « ${natureDe(d, e.membre)?.label ?? e.membre} »`)}</legend>${cases}</fieldset>`;
  }).join('\n');

  // Circuits : l'auteur parmi les relations reprises ; « aucun » ne les ouvre pas.
  const auteurs = reprenables(d).filter((m) => m.type === 'relation' && pris.has(m.nom));
  const circuits = (d.choix?.etats ?? []).some((e) => e.attente.length) ? champ({
    cle: `${k}:circuits`, type: 'choix', label: 'Circuits des états d\'attente repris', valeur: def.openCircuits?.author ?? '',
    options: [{ valeur: '', libelle: 'Ne pas les ouvrir' }, ...auteurs.map((m) => ({ valeur: m.nom, libelle: `Les ouvrir, auteur : ${m.label ?? m.nom}` }))],
    saisie: { element, construire: 'circuitsReprise', args: { module: d.module, reprise: d.nom } },
  }) : '';

  // Exemptions : levée par ligne, ajout par une liste (champ repris ou règle validation).
  const leves = (d.exemptions ?? []).map((x) => boutonGeste({
    libelle: 'Lever', icone: 'x', sujet: x.phrase, cle: `${k}:exemption:${x.membre ?? x.regle}`, element,
    op: { op: 'leverExemption', module: d.module, reprise: d.nom, ...(x.membre ? { membre: x.membre } : { regle: x.regle }) }, titre: 'Lever cette exemption ?', verbe: 'Lever',
  }));
  const dejaExempts = new Set([...(def.exempt?.notInPast ?? []), ...(def.exempt?.rules ?? []).map((r) => `regle:${r}`)]);
  const optionsExemption = d.entite?.dependance ? [] : [
    ...reprenables(d).filter((m) => pris.has(m.nom) && ['date', 'datetime'].includes(m.type) && !dejaExempts.has(m.nom)).map((m) => ({ valeur: { membre: m.nom }, libelle: `« ${m.label ?? m.nom} » : pas dans le passé` })),
    ...(d.choix?.regles ?? []).filter((r) => !dejaExempts.has(`regle:${r}`)).map((r) => ({ valeur: { regle: r }, libelle: `Règle « ${r} »` })),
  ];
  const exempter = optionsExemption.length ? champ({
    cle: `${k}:exempter`, type: 'choix', label: 'Lever un contrôle pour cette reprise (dit en réserve au bon de livraison)', valeur: null, placeholder: 'Choisir', options: optionsExemption,
    saisie: { element, construire: 'exemptionReprise', args: { module: d.module, reprise: d.nom } },
  }) : '';

  const roles = (d.roles ?? []).map((r) => champ({
    cle: `${k}:role:${r.nom}`, type: 'case', label: r.label, valeur: r.autorise,
    saisie: { element, siCoche: { op: 'autoriserReprise', module: d.module, role: r.nom, reprise: d.nom }, siDecoche: { op: 'retirerAutorisationDeReprise', module: d.module, role: r.nom, reprise: d.nom } },
  })).join('\n');
  const delierLignes = d.lignes ? boutonGeste({
    libelle: 'Ne plus reprendre ces lignes', icone: 'x', sujet: d.lignes.phrase, cle: `${k}:lignes`, element,
    op: { op: 'delierLignesDeComposition', module: d.module, reprise: d.nom }, titre: 'Ne plus reprendre les lignes de composition ?', verbe: 'Retirer',
  }) : '';
  return {
    menu,
    tete: `${bandeauGarde()}${statutSaisie(cle)}${confirmation(k)}${(d.valeursFixes ?? []).map((v) => confirmation(`${k}:fixe:${v.membre}`)).join('')}${(d.exemptions ?? []).map((x) => confirmation(`${k}:exemption:${x.membre ?? x.regle}`)).join('')}${d.lignes ? confirmation(`${k}:lignes`) : ''}`,
    proprietes,
    retraitsFixes,
    fixer,
    etats,
    circuits,
    leves,
    exempter,
    roles: roles ? `<fieldset class="studio-groupe-cases est-colonnes" data-cases-roles-reprise><legend>Qui peut la lancer</legend>${roles}</fieldset>` : '<p class="studio-petit">Le module n\'a aucun rôle.</p>',
    delierLignes,
  };
}

// ---- Résumé d'un module ------------------------------------------------------------------------------------

/**
 * Surface du résumé d'un module dans la vue « Reprises » : déposer un fichier d'import d'essai (envoyé à POST
 * /api/ressources puis mis en place par deposerFichierDImport), créer une reprise.
 */
export function surfaceModuleReprises(module, fiche) {
  if (!fiche || fiche.erreur || fiche.incomplet) return '';
  const element = { sorte: 'module', module };
  const cle = cleFiche(element);
  const id = `reprise-nouvelle:${module}`;
  const v = (nom, defaut) => valeurDuPanneau(id, nom, defaut);
  const entites = fiche.entitesPourReprise ?? [];
  const depot = `<div class="studio-depot" data-depot-import="${echapper(module)}">
  <label class="studio-depot-libelle" for="depot-import-${echapper(module)}">Déposer un fichier d'import d'essai (CSV ou xlsx, 2 000 lignes au plus)</label>
  <input type="file" id="depot-import-${echapper(module)}" accept=".csv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" data-fichier-import${enLecture() ? ' disabled' : ''}>
  <wf-button icon="upload" data-action="deposer-fichier-import" data-module="${echapper(module)}"${enLecture() ? ' disabled' : ''}>Déposer</wf-button>
</div>`;
  const entite = v('entite', null);
  const membres = entites.find((e) => e.ref === entite)?.membres ?? [];
  const source = v('source', null);
  const creer = !entites.length ? '' : ouvert(id) ? formulaire({
    id, titre: 'Ajouter une reprise', element, bouton: 'Ajouter la reprise',
    aide: 'Une reprise lit un fichier de l\'ancien outil, déclaré tel qu\'il est écrit : rien n\'est deviné. Ses autres colonnes se lient ensuite sur sa fiche.',
    champs: [
      champ({ cle: `${id}:nom`, nom: 'reprise', label: 'Nom technique', requis: true, valeur: v('reprise', ''), motif: MOTIF_REPRISE, messageMotif: MESSAGE_REPRISE, aide: 'Ex. demandes' }),
      champ({ cle: `${id}:label`, nom: 'label', label: 'Libellé', requis: true, valeur: v('label', '') }),
      champ({ cle: `${id}:entite`, nom: 'entite', type: 'choix', label: 'Objet repris', requis: true, recharger: true, valeur: entite, placeholder: 'Choisir', options: entites.map((e) => ({ valeur: e.ref, libelle: e.label })) }),
      champ({ cle: `${id}:source`, nom: 'source', type: 'choix', label: 'Fichier', requis: true, recharger: true, valeur: source, placeholder: 'Choisir', options: SOURCES }),
      ...(source?.format === 'xlsx' ? [champ({ cle: `${id}:feuille`, nom: 'feuille', label: 'Feuille', requis: true, valeur: v('feuille', '') })] : []),
      champ({ cle: `${id}:colonne`, nom: 'colonne', label: 'Première colonne (en-tête tel qu\'écrit)', requis: true, valeur: v('colonne', '') }),
      ...(entite ? [champ({ cle: `${id}:membre`, nom: 'membre', type: 'choix', label: 'Champ qu\'elle remplit', requis: true, valeur: v('membre', null), placeholder: 'Choisir', options: membres.map((m) => ({ valeur: m.nom, libelle: m.label ?? m.nom })) })] : []),
    ],
    op: { construire: 'nouvelleReprise', args: { module }, valeur: { reprise: '$reprise', label: '$label', entite: '$entite', source: '$source', feuille: '$feuille', colonne: '$colonne', membre: '$membre' } },
  }) : `<div class="studio-actions">${boutonPanneau(id, 'Ajouter une reprise')}</div>`;
  return `<section class="studio-surface" data-surface-reprises="${echapper(module)}" aria-label="Saisies des reprises du module">${bandeauGarde()}${statutSaisie(cle)}${depot}${creer}</section>`;
}

/** Création d'une reprise : la feuille d'un classeur entre dans la source. */
constructeurs.nouvelleReprise = (_f, { module }, { reprise, label, entite, source, feuille, colonne, membre }) => {
  if (!source) return { erreur: 'choisissez la forme du fichier' };
  const s = source.format === 'xlsx' ? { format: 'xlsx', sheet: typeof feuille === 'string' ? feuille : '' } : source;
  if (s.format === 'xlsx' && !s.sheet) return { erreur: 'précisez la feuille du classeur' };
  return { op: 'ajouterReprise', module, reprise, label, entite, source: s, colonne, membre };
};
