// Partir de ce qui existe (docs/refonte-studio-defar.md, section 6.2, points 4 et 5) : un tableau que l'on tient déjà, ou
// un formulaire PDF à champs, devient un objet, ses écrans et, pour un formulaire, un document à remplir. Sans l'assistant :
// les colonnes et les champs sont lus, la sorte de chacun est devinée par des règles fermées, et chaque devinette dit sa
// raison. Rien n'est écrit ici, et aucune valeur lue n'est gardée : la page relit, corrige, puis fait du tout une
// proposition, où ce qui reste deviné devient une hypothèse à confirmer.
import { appliquerOperations, ErreurEdition } from '../edition.js';
import { lireDepot } from '../depots.js';
import { inventaireDe } from '../documents.js';
import { choixDeDepart, composerEcran, nomDEcran, objetPourUnEcran } from '../gabarits-ecran.js';
import { libelles } from '../lieux.js';
import { planDUnFormulaire } from '../pdf/pont.js';
import { lecteurAvecCatalogue } from '../phrases-cloisonnement.js';
import { decoderCsv, enregistrementsCsv, ErreurDeLot, rangeesDUneFeuille, SEPARATEURS_CSV } from '../tableur/index.js';
import { DemandeInvalide } from './creation-ecran.js';
import { champDuTitre, champsACollerDe, enregistrementsDesRangees, LIGNES_GARDEES } from './lignes-collees.js';
import { verificationPartagee } from './verification.js';

/** Un tableau lu ici sert d'exemple : mille lignes disent la sorte d'une colonne aussi bien que cent mille. */
const LIGNES_LUES = 1000;
const COLONNES_MAX = 60;
const FICHIER_MAX = 1024 * 1024;
const TEXTE_COURT = 120;
const CHOIX_MAX = 8;
const NOM = /^[A-Za-z0-9_-]{1,120}$/;

// ---- Mots -------------------------------------------------------------------------------------------------------------
const sansAccents = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const forme = (t) => sansAccents(t).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Forme sans pluriel, pour rapprocher un titre d'un nom d'objet : « Salles » et « Salle ». */
const formeSimple = (t) => forme(t).split(' ').map((m) => (m.length > 3 ? m.replace(/[sx]$/, '') : m)).join(' ');
const capitale = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const ABREGES = { obs: 'observations', qte: 'quantité', tel: 'téléphone', ref: 'référence', num: 'numéro', no: 'numéro', nb: 'nombre', nbre: 'nombre', desc: 'description', cat: 'catégorie', dt: 'date', adr: 'adresse', mt: 'montant' };
/** Mots qu'un nom de champ écrit sans accents. */
const ACCENTS = Object.fromEntries(['numéro', 'référence', 'quantité', 'téléphone', 'désignation', 'catégorie', 'prénom', 'début', 'durée', 'matériel', 'bénéficiaire', 'société', 'département', 'échéance', 'intitulé', 'libellé', 'état', 'priorité', 'équipement', 'réservation', 'véhicule', 'mobilité', 'activité', 'spécialité', 'capacité', 'unité', 'propriété', 'créé', 'validé', 'à', 'réception', 'détail', 'détails', 'précisions'].map((m) => [sansAccents(m), m]));
const LIENS = new Set(['de', 'du', 'des', 'd', 'le', 'la', 'les', 'l', 'a', 'au', 'aux', 'en', 'par', 'pour', 'sur']);

/** « N° inventaire » → « Numéro d'inventaire » ; « ref_demande » → « Référence de demande » ; « Valeur (FCFA) » → « Valeur ». */
export function intituleDe(titre) {
  let t = String(titre).replace(/\s+/g, ' ').trim();
  const sansUnite = t.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s*[:*]+$/, '');
  if (sansUnite) t = sansUnite;
  t = t.replace(/^n\s*[°ºo]\.?\s+(?=\S)/i, 'Numéro ');
  if (!/\s/.test(t)) t = t.replace(/[_.\-[\]]+/g, ' ').replace(/([a-z])([A-Z])/g, (_, a, b) => `${a} ${b.toLowerCase()}`).trim();
  const mots = t.split(' ').filter(Boolean).map((m) => {
    const nu = sansAccents(m).replace(/\.$/, '').toLowerCase();
    return ABREGES[nu] && (m.endsWith('.') || !['no', 'num', 'cat', 'desc'].includes(nu) || /[_]/.test(titre)) ? ABREGES[nu] : ACCENTS[m.toLowerCase()] ?? m;
  });
  if (['numéro', 'référence', 'date', 'type', 'nombre'].includes(mots[0]?.toLowerCase()) && mots[1] && !LIENS.has(sansAccents(mots[1]).toLowerCase().replace(/['’].*/, ''))
    && /^[\p{Ll}]/u.test(mots[1])) {
    mots.splice(1, 1, /^[aeiouyh]/i.test(sansAccents(mots[1])) ? `d'${mots[1]}` : `de ${mots[1]}`);
  }
  return capitale(mots.join(' ')).slice(0, 80);
}

// ---- Tableau ----------------------------------------------------------------------------------------------------------
/** Séparateur d'un texte : celui qui coupe le plus la première ligne. Une copie d'un tableur est séparée par des tabulations. */
function separateurDe(texte) {
  const ligne = texte.split(/\r?\n|\r/).find((l) => l.trim()) ?? '';
  const horsGuillemets = ligne.replace(/"[^"]*"/g, '');
  if (horsGuillemets.includes('\t')) return '\t';
  return [...SEPARATEURS_CSV].map((s) => [s, horsGuillemets.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
}

function rangeesDuTexte(texte) {
  const s = separateurDe(texte);
  let lues;
  // Un guillemet isolé dans une cellule collée n'est pas une erreur de l'analyste : la ligne est alors coupée telle quelle.
  try { lues = enregistrementsCsv(texte, s).map((e) => e.champs); } catch { lues = texte.split(/\r?\n|\r/).map((l) => l.split(s)); }
  return lues.map((c) => c.map((x) => x.trim() || null)).filter((c) => c.some((x) => x !== null));
}

function decoder(octets) {
  try { return decoderCsv(octets, 'utf-8'); } catch { return decoderCsv(octets, 'windows-1252'); }
}

/** Rangées d'une demande : { texte } collé, ou { fichier: { nom, contenu (base64) }, feuille? }. */
function rangeesDe({ texte, fichier, feuille }) {
  if (typeof texte === 'string' && texte.trim()) return { rangees: rangeesDuTexte(texte.replace(/^\ufeff/, '')) };
  if (typeof fichier?.contenu !== 'string') throw new DemandeInvalide('collez les cellules, ou choisissez un fichier');
  const octets = Buffer.from(fichier.contenu, 'base64');
  if (octets.length > FICHIER_MAX) throw new DemandeInvalide('ce fichier dépasse 1 Mio : quelques lignes suffisent, collez-les plutôt');
  if (octets.subarray(0, 4).toString('latin1') === 'PK\u0003\u0004') return rangeesDUneFeuille(octets, { sheet: feuille ?? null, lignesMax: LIGNES_LUES + 5 });
  if (octets.subarray(0, 4).toString('hex') === 'd0cf11e0') throw new DemandeInvalide('ancien format Excel (.xls) ou classeur protégé : enregistrez-le en .xlsx, sans mot de passe, ou collez les cellules');
  return { rangees: rangeesDuTexte(decoder(octets)) };
}

const vide = (c) => c === null || c === undefined || (typeof c === 'object');
const BLANCS = /[\s\u00a0\u202f]/g;
const DATE = /^(\d{1,2}[/.-]\d{1,2}[/.-](\d{4}|\d{2})|\d{4}-\d{2}-\d{2})$/;
const MOIS = /^\d{1,2}(er)? (janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre|janv|fevr?|avr|juil|sept?|oct|nov|dec)\.? \d{4}$/;
const estDate = (t) => { if (MOIS.test(sansAccents(t).toLowerCase())) return true; if (!DATE.test(t)) return false; const [a, b] = t.split(/[/.-]/).map(Number); return t.length === 10 && a > 31 ? b <= 12 : a <= 31 && b <= 31 && (a <= 12 || b <= 12); };
const HEURE = /^([01]?\d|2[0-3])(:|h)[0-5]\d(:[0-5]\d)?$/i;
const estInstant = (t) => { const m = /^(\S+)(?: |T| à )(\S+)$/.exec(t); return Boolean(m && estDate(m[1]) && HEURE.test(m[2])); };
const COURRIEL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
const LIEN_WEB = /^(https?:\/\/|www\.)\S+$/i;
const TELEPHONE = /^(\+|00)?\d[\d .\-()]{6,18}\d$/;
/** Nombre écrit à la main, unité monétaire comprise : { entier } ou null. */
function nombre(t) {
  const n = t.replace(BLANCS, '').replace(/(fcfa|xof|cfa|f|€|eur|\$|%)$/i, '');
  if (/^[+-]?\d+$/.test(n)) return { entier: true, zero: /^0\d/.test(n), groupe: /\d[\s\u00a0\u202f]\d{3}/.test(t) };
  if (/^[+-]?\d{1,3}([.,]\d{3}){2,}$/.test(n)) return { entier: true, groupe: true };
  return /^[+-]?\d{1,3}(\.\d{3})*,\d+$/.test(n) || /^[+-]?\d{1,3}(,\d{3})*\.\d+$/.test(n) || /^[+-]?\d+[.,]\d+$/.test(n) ? { entier: false } : null;
}
const OUI = new Set(['oui', 'vrai', 'true', 'yes', 'x', 'ok', '✓', '✔']);
const NON = new Set(['non', 'faux', 'false', 'no']);
const ARGENT = /\b(montant|prix|valeur|cout|budget|total|salaire|fcfa|xof|euros?|tarif|frais|depenses?|solde)\b/;
const REPERE = /\b(numero|n|no|code|matricule|reference|ref|identifiant|id|immatriculation|ifu|rccm)\b/;
const PERSONNE = /\b(demandeur|demandeuse|agent|agents|beneficiaire|responsable|employe|collaborateur|gestionnaire|emprunteur|titulaire|personne|nom demandeur|nom agent)\b/;
const VISA = /\b(visa|signature|signe|signatures|approbation|approuve|emargement|cachet|sign|avis)\b/;

/** Ce que le titre seul dit de la sorte : { sorte, raison } ou null. */
function parLeTitre(titre) {
  const t = forme(titre);
  if (/\b(date|echeance)\b/.test(t) || / le$/.test(t)) return { sorte: { type: 'date' }, raison: /\bdate\b/.test(t) ? 'le nom contient « date »' : 'le nom parle d\'une date' };
  if (/\b(heure|horaire)\b/.test(t)) return { sorte: { type: 'time' }, raison: 'le nom parle d\'une heure' };
  if (/\b(email|e mail|mail|courriel)\b/.test(t)) return { sorte: { type: 'email' }, raison: 'le nom parle d\'une adresse électronique' };
  if (/\b(tel|telephone|portable|mobile)\b/.test(t)) return { sorte: { type: 'phone' }, raison: 'le nom parle d\'un téléphone' };
  if (ARGENT.test(t)) return { sorte: { type: 'amount' }, raison: 'le nom parle d\'une somme' };
  if (/\b(quantite|qte|nombre|nb|nbre|effectif)\b/.test(t)) return { sorte: { type: 'integer' }, raison: 'le nom parle d\'un nombre' };
  return null;
}

/** Objet que nomme un titre : l'objet du même nom, ou l'objet des utilisateurs quand le titre parle d'une personne. */
function objetNomme(titre, contexte) {
  const t = formeSimple(titre);
  const o = contexte.objets.find((x) => [x.label, x.pluriel].some((l) => formeSimple(l) === t));
  if (o) return { sorte: { lien: o.cible }, raison: `même nom que l'objet « ${o.label} », déjà décrit` };
  const agent = contexte.objets.find((x) => x.utilisateurs);
  return agent && PERSONNE.test(forme(titre)) ? { sorte: { lien: agent.cible }, raison: 'le nom parle d\'une personne' } : null;
}

/** Liste du module qui a déjà toutes ces valeurs. */
const listeConnue = (valeurs, contexte) => contexte.listes.find((l) => valeurs.every((v) => l.valeurs.some((x) => forme(x) === forme(v))));

/** Sorte d'une colonne d'après ses valeurs, puis son titre : { sorte, raison, devine?, valeurs?, requis }. */
export function devinerColonne(titre, cellules, contexte) {
  const pleines = cellules.filter((c) => !vide(c));
  const requis = pleines.length > 0 && pleines.length === cellules.length;
  const rendre = (sorte, raison, devine = false, plus = {}) => ({ sorte: typeof sorte === 'string' ? { type: sorte } : sorte, raison, requis, ...(devine ? { devine } : {}), ...plus });
  const lien = objetNomme(titre, contexte);
  if (lien) return rendre(lien.sorte, lien.raison, true);
  const dit = parLeTitre(titre);
  if (!pleines.length) return dit ? rendre(dit.sorte, `aucune valeur, mais ${dit.raison}`, true) : rendre('text', 'aucune valeur : la sorte reste à préciser', true);
  const n = pleines.length;
  const textes = pleines.map((c) => (typeof c === 'number' ? String(c) : c === true ? 'oui' : c === false ? 'non' : c));
  const tous = (f) => textes.every(f);
  const bas = new Set(textes.map((t) => t.toLowerCase()));
  if ([...bas].every((t) => OUI.has(t) || NON.has(t))) {
    return bas.size > 1 ? rendre('boolean', `seulement ${[...bas].slice(0, 2).map((x) => `« ${x} »`).join(' et ')}`) : { ...rendre('boolean', `une seule valeur, « ${[...bas][0]} »`, true), requis: requis && ![...bas].some((t) => ['x', '✓', '✔', 'ok'].includes(t)) };
  }
  if (pleines.every((c) => typeof c === 'number')) {
    // Un classeur garde une date comme un nombre de jours : seul le titre les distingue.
    if (dit?.sorte.type === 'date' && pleines.every((c) => c > 10000 && c < 80000)) return rendre(pleines.every(Number.isInteger) ? 'date' : 'datetime', `des dates du classeur, et ${dit.raison}`, true);
    if (dit?.sorte.type === 'time' && pleines.every((c) => c >= 0 && c < 1)) return rendre('time', `des heures du classeur, et ${dit.raison}`, true);
  }
  if (tous(estDate)) {
    const ambigu = !textes.some((t) => /^\d{4}-/.test(t) || Number(t.split(/[/.-]/)[0]) > 12 || /[a-z]/i.test(t));
    return rendre('date', `${n > 1 ? `${n} dates` : 'une date'}${ambigu ? ', lues jour en premier' : ''}`, ambigu);
  }
  if (tous(estInstant)) return rendre('datetime', 'des dates avec leur heure');
  if (tous((t) => HEURE.test(t))) return rendre('time', 'des heures');
  if (tous((t) => COURRIEL.test(t))) return rendre('email', 'des adresses électroniques');
  if (tous((t) => LIEN_WEB.test(t))) return rendre('url', 'des adresses web');
  const t = forme(titre);
  const distinctes = [...new Map(textes.map((x) => [x.toLowerCase(), x])).values()];
  if (dit?.sorte.type === 'phone' && tous((x) => TELEPHONE.test(x))) return rendre('phone', 'des numéros de téléphone');
  const nombres = textes.map(nombre);
  if (nombres.every(Boolean)) {
    if (nombres.some((x) => x.zero)) return rendre('text', 'des chiffres qui commencent par 0 : un code, pas un nombre');
    if (REPERE.test(t)) return rendre('text', 'des chiffres qui servent de repère, pas à compter', true);
    if (ARGENT.test(t)) return rendre('amount', nombres.some((x) => x.groupe) ? 'des nombres avec séparateur de milliers' : 'des nombres, et le nom parle d\'une somme');
    return nombres.every((x) => x.entier) ? rendre('integer', 'des nombres entiers') : rendre('decimal', 'des nombres à virgule');
  }
  if (tous((x) => TELEPHONE.test(x)) && textes.some((x) => /^(\+|00)/.test(x))) return rendre('phone', 'des numéros de téléphone', true);
  const long = textes.some((x) => x.length > TEXTE_COURT || /[\r\n]/.test(x));
  if (!long && distinctes.length > 1 && distinctes.length <= CHOIX_MAX && distinctes.length <= n / 3 && distinctes.every((x) => x.length <= 40)) {
    const connue = listeConnue(distinctes, contexte);
    if (connue) return rendre({ type: 'enum', enum: connue.nom }, `les valeurs de la liste « ${connue.label} »`, true);
    return rendre({ nouvelleListe: true }, `${distinctes.length} valeurs qui reviennent : ${distinctes.slice(0, 4).join(', ')}${distinctes.length > 4 ? '…' : ''}`, true, { valeurs: distinctes });
  }
  if (long) return rendre({ type: 'text', multiline: true }, 'des textes longs', true);
  if (requis && n > 2 && distinctes.length === n) return rendre('text', `${n} valeurs, toutes différentes`);
  return rendre('text', requis ? 'toujours remplie' : `remplie ${n} fois sur ${cellules.length}`);
}

/** Titres sans doublon : deux colonnes « Montant » se distinguent. */
function titresDistincts(titres) {
  const vus = new Map();
  return titres.map((t) => { const k = t.toLowerCase(); const i = (vus.get(k) ?? 0) + 1; vus.set(k, i); return i > 1 ? `${t} (${i})` : t; });
}

/** Rangées d'un tableau, ses titres et les places de ses colonnes remplies. `titres` : la première ligne donne les titres. */
function decouperTableau(demande) {
  const { rangees, feuille, feuilles } = rangeesDe(demande);
  if (!rangees.length) throw new DemandeInvalide('ce tableau est vide');
  const titres = demande.titres !== false;
  // Au-dessus des titres, un classeur porte souvent une ligne de présentation, seule dans la première colonne.
  const large = Math.max(...rangees.slice(0, 10).map((r) => r.filter((c) => c !== null).length));
  const depart = titres && large > 1 ? Math.max(0, rangees.findIndex((r) => r.filter((c) => c !== null).length > 1)) : 0;
  const entete = titres ? rangees[depart] : [];
  const donnees = rangees.slice(titres ? depart + 1 : 0).slice(0, LIGNES_LUES);
  const n = rangees.slice(depart).reduce((m, r) => Math.max(m, r.length), 0);
  const places = [...Array(n).keys()].filter((i) => !vide(entete[i]) || donnees.some((r) => !vide(r[i])));
  if (places.length > COLONNES_MAX) throw new DemandeInvalide(`ce tableau a ${places.length} colonnes : ${COLONNES_MAX} au plus. Gardez celles qui décrivent un même objet`);
  const noms = titresDistincts(places.map((i) => (vide(entete[i]) ? `Colonne ${i + 1}` : String(entete[i]).replace(/\s+/g, ' ').trim().slice(0, 120))));
  return { noms, rangees: donnees.map((r) => places.map((i) => r[i] ?? null)), feuille, feuilles };
}

/** Valeurs différentes d'une colonne que l'analyste change en liste de choix : elles ne reviennent que pour celle-là. */
const LISTE_MAX = 40;
export function choixDUneColonne(demande) {
  const { noms, rangees } = decouperTableau(demande);
  const i = noms.indexOf(demande.valeursDe);
  const d = [...new Map(rangees.map((r) => r[i]).filter((c) => !vide(c)).map((c) => [forme(c), String(c)])).values()];
  return { valeurs: d.length <= LISTE_MAX && d.every((x) => x.length <= 60) ? d : [] };
}

/** Tableau lu : { colonnes, lignes (nombre), feuilles?, feuille? }. */
export function lireTableau(demande, contexte) {
  const { noms, rangees: donnees, feuille, feuilles } = decouperTableau(demande);
  const labels = titresDistincts(noms.map(intituleDe));
  const colonnes = noms.map((titre, k) => ({ titre, label: labels[k], pris: true, ...devinerColonne(titre, donnees.map((r) => r[k]), contexte) }));
  return { colonnes, lignes: donnees.length, ...(feuilles ? { feuille, feuilles } : {}) };
}

// ---- Formulaire PDF ---------------------------------------------------------------------------------------------------
const SORTES_DE_CHAMP = { text: 'champ de texte', checkbox: 'case à cocher', button: 'emplacement d\'image', signature: 'signature numérique' };

function devinerChamp(c, plan, repetes, contexte) {
  const intitule = plan.intitules[c.name];
  const lu = intitule && intitule.length <= 80 ? intitule : c.name;
  const rendre = (sorte, raison, devine = false, plus = {}) => ({ sorte, raison, ...(devine ? { devine } : {}), requis: plan.obligatoires.includes(c.name), pris: true, ...plus });
  const t = forme(intituleDe(lu));
  const racine = forme(c.name).replace(/\d+/g, '#');
  if (repetes.has(racine)) return { label: lu, ...rendre({ type: 'text' }, 'champ répété de ligne en ligne : ces lignes se décrivent par un objet à part', false, { pris: false }) };
  if (c.type === 'signature' || VISA.test(t) || VISA.test(forme(c.name))) return { label: lu, ...rendre({ visa: true }, c.type === 'signature' ? 'une signature : ce n\'est pas un renseignement à saisir' : 'nom de signature : ce n\'est pas un renseignement à saisir', true, { requis: false }) };
  if (c.type === 'checkbox') return { label: lu, ...rendre({ type: 'boolean' }, SORTES_DE_CHAMP.checkbox, false, { requis: false }) };
  if (c.type === 'button') return { label: lu, ...rendre({ type: 'image' }, SORTES_DE_CHAMP.button, false, { requis: false }) };
  if (c.options) {
    const connue = c.options.length ? listeConnue(c.options, contexte) : null;
    if (connue) return { label: lu, ...rendre({ type: 'enum', enum: connue.nom }, `les choix de la liste « ${connue.label} »`, true) };
    const choix = `un choix parmi ${c.options.slice(0, 3).join(', ')}${c.options.length > 3 ? '…' : ''}`;
    return { label: lu, ...(c.options.length ? rendre({ nouvelleListe: true }, choix, false, { valeurs: c.options }) : rendre({ type: 'text' }, 'liste sans choix')) };
  }
  if (c.multiline) return { label: lu, ...rendre({ type: 'text', multiline: true }, 'champ de plusieurs lignes') };
  const lien = objetNomme(lu, contexte);
  if (lien) return { label: lien.raison.startsWith('le nom') ? lu.replace(/^nom[\s_.-]+(du |de la |de l'|de )?/i, '') : lu, ...rendre(lien.sorte, lien.raison, true) };
  const dit = parLeTitre(lu);
  return { label: lu, ...(dit ? rendre(dit.sorte, dit.raison, true) : rendre({ type: 'text' }, SORTES_DE_CHAMP.text)) };
}

/** Formulaire lu : { colonnes (une par champ), pages: [{ page, cadre, champs: [{ numero, rect, visa }] }] } ; colonnes vide sans champ. */
export function lireFormulaire(octets, contexte) {
  const inventaire = inventaireDe(octets);
  if (inventaire.problemes.length) throw new DemandeInvalide(inventaire.problemes[0], 422);
  if (!inventaire.champs.length) return { colonnes: [], nombreDePages: inventaire.pages, pages: [] };
  const plan = planDUnFormulaire(octets);
  // Dans l'ordre où on le lit : page, puis de haut en bas, puis de gauche à droite.
  const champs = [...inventaire.champs].sort((a, b) => a.page - b.page || (Math.abs((b.rect[1] + b.rect[3]) - (a.rect[1] + a.rect[3])) > 6 ? (b.rect[1] + b.rect[3]) - (a.rect[1] + a.rect[3]) : a.rect[0] - b.rect[0]));
  const compte = new Map();
  for (const c of champs) { const r = forme(c.name).replace(/\d+/g, '#'); if (r.includes('#')) compte.set(r, (compte.get(r) ?? 0) + 1); }
  const repetes = new Set([...compte].filter(([, n]) => n > 1).map(([r]) => r));
  const colonnes = champs.map((c) => { const { label, ...x } = devinerChamp(c, plan, repetes, contexte); return { titre: c.name, champ: c.type, label: intituleDe(label), ...x }; });
  const labels = titresDistincts(colonnes.map((c) => c.label));
  colonnes.forEach((c, i) => { c.label = labels[i]; });
  const pages = [...new Set(champs.map((c) => c.page))].filter((p) => p > 0).map((page) => ({
    page, cadre: plan.cadres[page - 1], champs: champs.flatMap((c, i) => (c.page === page ? [{ numero: i + 1, rect: c.rect }] : [])),
  }));
  return { colonnes, nombreDePages: inventaire.pages, pages };
}

// ---- Contexte et composition --------------------------------------------------------------------------------------------
/** Ce qu'une devinette peut citer : les objets que le module atteint déjà, et ses listes de valeurs. */
export function contexteDe(espace, module) {
  const domaine = espace.fichiers.get(`modules/${module}/domain.json`);
  const descripteur = espace.fichiers.get(`modules/${module}/module.json`);
  if (!descripteur) throw new DemandeInvalide('ce module n\'existe pas dans le modèle actuel', 404);
  const lire = lecteurAvecCatalogue(espace);
  const L = libelles(lire);
  const utilisateurs = espace.fichiers.get('app.json')?.auth?.user?.entity ?? null;
  const objet = (m, nom) => {
    const label = lire(`modules/${m}/domain.json`)?.entities?.[nom]?.label;
    const singulier = label?.singular ?? nom;
    return { cible: m === module ? nom : `${m}:${nom}`, module: m, nom, label: singulier, pluriel: label?.plural ?? singulier, ...(m === module ? {} : { dans: L.module(m) }), ...(`${m}:${nom}` === utilisateurs ? { utilisateurs: true } : {}) };
  };
  const voisins = (descripteur.dependsOn ?? []).flatMap((d) => (d.uses ?? []).map((u) => /^entities\.([^.]+)$/.exec(u)?.[1]).filter(Boolean).filter((n) => lire(`modules/${d.module}/domain.json`)?.entities?.[n]).map((n) => objet(d.module, n)));
  return {
    objets: [...Object.keys(domaine?.entities ?? {}).map((n) => objet(module, n)), ...voisins],
    listes: Object.entries(domaine?.enums ?? {}).map(([nom, e]) => ({ nom, label: typeof e?.label === 'string' ? e.label : nom, valeurs: (e?.values ?? []).map((v) => v?.label ?? v?.code ?? String(v)) })),
  };
}

/** POST /api/objets/lire : { module, texte | fichier, feuille?, titres? } ou { module, depot }. Rien n'est gardé. */
export function lireLExistant(espace, demande, { dossierProjet }) {
  const contexte = contexteDe(espace, demande.module);
  try {
    if (demande.depot === undefined && typeof demande.valeursDe === 'string') return choixDUneColonne(demande);
    if (demande.depot === undefined) return { ...lireTableau(demande, contexte), objets: contexte.objets, listes: contexte.listes };
    const octets = lireDepot(dossierProjet, demande.depot);
    if (!octets) throw new DemandeInvalide('ce fichier n\'est plus en attente : choisissez-le de nouveau', 404);
    return { ...lireFormulaire(octets, contexte), objets: contexte.objets, listes: contexte.listes };
  } catch (e) {
    if (e instanceof ErreurDeLot) throw new DemandeInvalide(e.message, 422);
    throw e;
  }
}

/**
 * POST /api/objets/lignes : des lignes collées sur les données d'essai d'un objet. demande : { module, entite, texte |
 * fichier, feuille?, titres?, colonnes? [champ ou null] }. Sans `colonnes`, chaque titre cherche le champ de son nom.
 * Rend les colonnes, les champs et les opérations qui ajouteraient les lignes ; rien n'est écrit.
 */
export function lireDesLignes(espace, demande) {
  const { module, entite } = demande ?? {};
  if (!NOM.test(module ?? '') || !NOM.test(entite ?? '') || !lecteurAvecCatalogue(espace)(`modules/${module}/domain.json`)?.entities?.[entite]) throw new DemandeInvalide('cet objet n\'existe pas dans le modèle actuel', 404);
  try {
    const t = decouperTableau(demande);
    const champs = champsACollerDe(espace, module, entite);
    const colonnes = Array.isArray(demande.colonnes) && demande.colonnes.length === t.noms.length ? demande.colonnes.map((n) => (champs.some((c) => c.nom === n) ? n : null)) : t.noms.map((n) => champDuTitre(champs, n));
    return {
      colonnes: t.noms.map((titre, i) => ({ titre, champ: colonnes[i], exemple: t.rangees.map((r) => r[i]).find((c) => !vide(c)) ?? null })),
      champs: champs.map(({ nom, label, requis }) => ({ nom, label, ...(requis ? { requis } : {}) })), lignes: t.rangees.length,
      ...(t.feuilles ? { feuille: t.feuille, feuilles: t.feuilles } : {}),
      ...enregistrementsDesRangees(espace, { module, entite, colonnes, rangees: t.rangees }),
    };
  } catch (e) {
    if (e instanceof ErreurDeLot) throw new DemandeInvalide(e.message, 422);
    throw e;
  }
}

const MOTS_DES_TYPES = { text: 'un texte', integer: 'un nombre entier', decimal: 'un nombre à virgule', amount: 'un montant', date: 'une date', datetime: 'une date et une heure', time: 'une heure', boolean: 'oui ou non', email: 'une adresse électronique', phone: 'un téléphone', url: 'une adresse web', file: 'un fichier', image: 'une image' };

/** Source d'un champ du document d'après la ligne reprise, ou null si sa sorte ne se place pas dans ce champ. */
function sourceDuChamp(l, enumeration) {
  const { sorte, champ, nom } = l;
  if (champ === 'text') return ['file', 'image'].includes(sorte.type) ? null : { value: nom };
  if (champ === 'checkbox') return sorte.type === 'boolean' ? { value: nom } : null;
  if (champ === 'button') return sorte.type === 'image' ? { value: nom } : null;
  if (!['radio', 'dropdown', 'list'].includes(champ) || !enumeration) return null;
  const choix = l.choixDuChamp ?? [];
  const options = Object.fromEntries(enumeration.flatMap((v) => { const o = choix.find((x) => forme(x) === forme(v.label)); return o === undefined ? [] : [[v.code, o]]; }));
  return Object.keys(options).length === enumeration.length ? { value: nom, options } : null;
}

const refuser = (message, champ) => { throw new ErreurEdition(message, { code: 'choix-invalide', ...(champ ? { champ } : {}) }); };
const cleDAnomalie = (a) => `${a.gravite}|${a.code}|${a.fichier}|${a.chemin}|${a.message}`;

/**
 * Opérations d'un objet repris de l'existant. demande : { module, objet: { nom, label, pluriel }, lignes: [{ titre, nom,
 * label, sorte, requis, valeurs?, liste?, devine?, raison?, champ?, choixDuChamp? }], ecrans?, essai? { texte | fichier, feuille?, titres? }, document?
 * { depot, fichier }, vides? [champs du formulaire non repris] }. Rend { operations, remarques, apres }.
 */
export function composerObjet(espace, demande) {
  const { module, objet, lignes } = demande;
  const operations = [];
  const faire = (...ops) => { operations.push(...ops); };
  const appliquees = () => ({ ...appliquerOperations(espace, operations).espace, dossier: espace.dossier });
  const champs = lignes.filter((l) => !l.sorte.visa);
  if (!champs.length) refuser('gardez au moins un renseignement');
  if (!objet.label?.trim()) refuser('dites ce que cet objet décrit', 'objet');
  for (const l of champs) if (!l.label?.trim()) refuser(`« ${l.titre} » n'a pas de nom à l'écran`, l.titre);
  const valeurs = new Map();
  for (const l of champs.filter((x) => x.sorte.nouvelleListe)) {
    if (!l.valeurs?.length) refuser(`« ${l.label} » : une liste de choix a au moins une valeur`, l.titre);
    faire({ op: 'ajouterEnumeration', module, enumeration: l.liste, label: l.label, valeurs: l.valeurs });
    valeurs.set(l, l.valeurs);
  }
  const existante = (nom) => espace.fichiers.get(`modules/${module}/domain.json`)?.enums?.[nom]?.values?.map((v) => ({ code: v.code, label: v.label ?? v.code }));
  const attributes = {};
  const relations = {};
  for (const l of champs) {
    const commun = { label: l.label.trim(), ...(l.requis ? { required: true } : {}) };
    if (l.sorte.lien) relations[l.nom] = { kind: 'manyToOne', target: l.sorte.lien, ...commun };
    else attributes[l.nom] = l.sorte.nouvelleListe ? { type: 'enum', enum: l.liste, ...commun } : { ...l.sorte, ...commun };
    if (l.sorte.type === 'enum') valeurs.set(l, existante(l.sorte.enum));
  }
  const textes = Object.entries(attributes).filter(([, a]) => a.type === 'text' && !a.multiline);
  // Ce qui nomme une fiche : son nom ou son libellé plutôt que son code (« Sénégal », pas « SN »).
  const sansAccent = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  const parle = ([, a]) => /^(nom|libelle|designation|intitule|titre|objet|raison sociale)\b/.test(sansAccent(a.label)) || sansAccent(a.label) === sansAccent(objet.label);
  const nomme = (textes.find(parle) ?? textes.find(([, a]) => a.required) ?? textes[0] ?? Object.entries(attributes)[0])?.[0];
  if (!nomme) refuser('un objet a au moins un renseignement à lui : gardez-en un qui ne soit pas un lien');
  faire({ op: 'ajouterEntite', module, entite: objet.nom, definition: { label: { singular: objet.label.trim(), plural: objet.pluriel }, display: nomme, attributes, ...(Object.keys(relations).length ? { relations } : {}) } });
  if (demande.ecrans) {
    const fonctionnalite = nomDEcran(objet.pluriel, espace.fichiers.get(`modules/${module}/module.json`)?.features ?? []);
    faire({ op: 'ajouterFonctionnalite', module, fonctionnalite, label: objet.pluriel });
    const courant = appliquees();
    const choix = choixDeDepart(objetPourUnEcran(courant, module, objet.nom), 'list');
    faire(...composerEcran(courant, { module, fonctionnalite, entite: objet.nom, forme: 'list', titre: choix.titre, choix: { ...choix, ouvre: { nouveau: true } }, menu: null, roles: [] }).operations);
  }
  const remarques = [];
  if (demande.essai) {
    const t = decouperTableau(demande.essai);
    const r = enregistrementsDesRangees(appliquees(), { module, entite: objet.nom, rangees: t.rangees, colonnes: t.noms.map((titre) => champs.find((l) => l.titre === titre)?.nom ?? null) });
    faire(...r.operations);
    const dire = (l) => l.slice(0, 3).map((x) => `ligne ${x.ligne}, ${x.raison}`).join(' ; ') + (l.length > 3 ? '…' : '');
    if (r.ecartees.length) remarques.push(`Lignes laissées de côté (${r.ecartees.length}) : ${dire(r.ecartees)}.`);
    if (r.videes.length) remarques.push(`Cases laissées vides (${r.videes.length}) : ${dire(r.videes)}.`);
    if (r.trop) remarques.push(`Seules les ${LIGNES_GARDEES} premières lignes sont gardées : un jeu d'essai n'en demande pas plus.`);
  }
  if (demande.document) {
    const { depot } = demande.document;
    const document = nomDEcran(objet.label, Object.keys(espace.fichiers.get(`modules/${module}/documents.json`)?.documents ?? {}));
    // Un gabarit du même nom garde sa place : celui-ci prend le suivant.
    const gabarits = [...espace.ressources.keys()].filter((c) => c.startsWith(`modules/${module}/templates/`)).map((c) => c.split('/').at(-1).replace(/\.pdf$/i, ''));
    const fichier = `${nomDEcran(String(demande.document.fichier).replace(/\.pdf$/i, ''), gabarits) ?? document}.pdf`;
    if (!(espace.fichiers.get('app.json')?.activations?.documents)) faire({ op: 'activerCapacite', capacite: 'documents' });
    faire({ op: 'deposerGabarit', module, depot, nom: fichier }, { op: 'ajouterDocument', module, document, label: objet.label.trim(), entite: objet.nom, gabarit: `templates/${fichier}` });
    const laisses = [];
    for (const l of lignes) {
      const source = l.sorte.visa ? null : sourceDuChamp(l, valeurs.get(l));
      if (!source && !l.sorte.visa) laisses.push(l.label);
      if (l.champ === 'signature') continue; // une signature numérique n'est pas un champ que l'on remplit
      faire(source ? { op: 'lierChampDeDocument', module, document, champ: l.titre, source } : { op: 'laisserChampVide', module, document, champ: l.titre });
    }
    for (const champ of demande.vides ?? []) faire({ op: 'laisserChampVide', module, document, champ });
    if (laisses.length) remarques.push(`Champs laissés vides dans le document, parce que la sorte choisie ne s'y place pas : ${laisses.join(', ')}.`);
  }
  // Ce que personne n'a confirmé s'écrit comme une hypothèse : « Besoin » la garde jusqu'à ce qu'on y réponde.
  const pris = new Set(['requirements', 'assumptions'].flatMap((k) => (espace.fichiers.get('requirements.json')?.[k] ?? []).map((x) => x.id)));
  let i = 1;
  const numero = () => { while (pris.has(`H${i}`)) i += 1; pris.add(`H${i}`); return `H${i}`; };
  const L = contexteDe(espace, module);
  const sorteEnMots = (l) => (l.sorte.lien ? `un lien vers « ${L.objets.find((o) => o.cible === l.sorte.lien)?.label ?? l.sorte.lien} »` : l.sorte.nouvelleListe || l.sorte.type === 'enum' ? 'une liste de choix' : l.sorte.multiline ? 'un texte long' : MOTS_DES_TYPES[l.sorte.type] ?? l.sorte.type);
  for (const l of lignes.filter((x) => x.devine)) {
    faire({ op: 'ajouterHypothese', identifiant: numero(), origine: 'analyst', texte: l.sorte.visa
      ? `« ${l.label.trim()} » est une étape de validation de « ${objet.label.trim()} » : dire qui la donne, dans « Cycles de vie ».`
      : `« ${l.label.trim()} » de « ${objet.label.trim()} » est ${sorteEnMots(l)} (deviné : ${l.raison}).` });
  }
  return { operations, remarques, apres: appliquees() };
}

function controler(d) {
  const texte = (v, n = 200) => typeof v === 'string' && v.length <= n;
  if (!d || typeof d !== 'object' || !NOM.test(d.module ?? '')) throw new DemandeInvalide('objet depuis l\'existant : « module » manquant ou illisible');
  if (!NOM.test(d.objet?.nom ?? '') || !texte(d.objet.label) || !texte(d.objet.pluriel)) throw new DemandeInvalide('objet depuis l\'existant : « objet » attend { nom, label, pluriel }');
  if (!Array.isArray(d.lignes) || d.lignes.length > 400 || d.lignes.some((l) => !l || typeof l.sorte !== 'object' || l.sorte === null || !NOM.test(l.nom ?? '') || !texte(l.label) || !texte(l.titre, 400))) throw new DemandeInvalide('objet depuis l\'existant : « lignes » est une liste de renseignements { titre, nom, label, sorte }');
  if (d.document && (!texte(d.document.depot) || !texte(d.document.fichier))) throw new DemandeInvalide('objet depuis l\'existant : « document » attend { depot, fichier }');
}

/**
 * POST /api/objets/preparer : les choix de la page appliqués en mémoire. Rend { operations, remarques, refus } ; un choix
 * qui ne tient pas est un `refus` { message, champ }, pas une erreur.
 */
export async function preparerObjet(espace, demande, { catalogue }) {
  controler(demande);
  contexteDe(espace, demande.module);
  let r;
  try { r = composerObjet(espace, demande); } catch (e) {
    if (!(e instanceof ErreurEdition)) throw e;
    return { operations: null, remarques: [], refus: { message: e.message, champ: e.champ ?? null } };
  }
  const [avant, apres] = await Promise.all([verificationPartagee(espace, catalogue), verificationPartagee(r.apres, catalogue)]);
  const deja = new Set(avant.anomalies.map(cleDAnomalie));
  const nouvelles = apres.anomalies.filter((a) => a.gravite === 'erreur' && !deja.has(cleDAnomalie(a)));
  return { operations: r.operations, remarques: [...r.remarques, ...nouvelles.map((a) => a.message)], refus: null };
}
