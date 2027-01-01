// Des lignes d'un tableur deviennent des enregistrements d'essai : celles du tableau dont on vient de tirer un objet, ou
// d'autres, collées sur la page de ses données d'essai. Calcul pur : rien n'est écrit, la page montre ce qui sera ajouté
// et ce qui ne l'est pas, avec la raison. Les valeurs n'entrent dans le projet que si l'analyste le demande.
import { nomTechnique } from './etape-scenario.js';
import { champsDe, enregistrementsDe, ficheDesDonnees, nommant } from './fiche-application.js';
import { lecteurAvecCatalogue } from '../phrases-cloisonnement.js';
import { libre } from '../noms.js';
import { dateDeNumeroDeSerie, heureDeTexte } from '../tableur/conversions.js';

/** Un jeu d'essai se lit et se joue : au-delà, c'est une reprise de données. */
export const LIGNES_GARDEES = 50;

const forme = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const vide = (c) => c === null || c === undefined || c === '' || typeof c === 'object';
const MOIS = ['janv', 'fev', 'mars', 'avr', 'mai', 'juin', 'juil', 'aout', 'sep', 'oct', 'nov', 'dec'];
const deux = (n) => String(n).padStart(2, '0');

/** « 1 500 000 FCFA », « 2,5 », « 1.234,50 » → nombre, ou null. */
function nombreLu(c) {
  if (typeof c === 'number') return c;
  let t = String(c).replace(/[\s\u00a0\u202f]/g, '').replace(/(fcfa|xof|cfa|f|€|eur|\$|%)$/i, '');
  const [virgule, point] = [t.lastIndexOf(','), t.lastIndexOf('.')];
  if (virgule >= 0 && point >= 0) t = virgule > point ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (/^[+-]?\d{1,3}([.,]\d{3}){2,}$/.test(t)) t = t.replace(/[.,]/g, '');
  else t = t.replace(',', '.');
  return /^[+-]?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

/** Une date écrite à la main, jour en premier, ou le numéro de jour d'un classeur → AAAA-MM-JJ, ou null. */
function dateLue(c) {
  if (typeof c === 'number') return dateDeNumeroDeSerie(Math.floor(c));
  const t = String(c).trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  let [a, mois, j] = m ? [m[1], m[2], m[3]].map(Number) : [];
  if (!m && (m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(t))) { [j, mois, a] = [m[1], m[2], m[3]].map(Number); if (a < 100) a += 2000; }
  if (!m && (m = /^(\d{1,2})(?:er)? ([a-z]+)\.? (\d{4})$/.exec(forme(t)))) { j = Number(m[1]); mois = MOIS.findIndex((x) => m[2].startsWith(x)) + 1; a = Number(m[3]); }
  if (!m) return null;
  const d = new Date(Date.UTC(a, mois - 1, j));
  return d.getUTCMonth() === mois - 1 && d.getUTCDate() === j ? `${a}-${deux(mois)}-${deux(j)}` : null;
}
const heureLue = (c) => { const h = heureDeTexte(String(c).trim().replace(/h$/i, ':00').replace(/h/i, ':').replace(/^(\d):/, '0$1:')); return h ? h.slice(0, 5) : null; };

/** Valeur d'une cellule pour un champ : { valeur } ou { refus }. */
export function valeurDeCellule(champ, cellule) {
  const montre = `« ${String(cellule).slice(0, 40)} »`;
  const ok = (valeur, attendu) => (valeur === null || valeur === undefined ? { refus: `${champ.label} : ${montre} n'est pas ${attendu}` } : { valeur });
  switch (champ.type) {
    case 'integer': { const n = nombreLu(cellule); return ok(Number.isSafeInteger(n) ? n : null, 'un nombre entier'); }
    case 'decimal': case 'amount': case 'percent': return ok(nombreLu(cellule), 'un nombre');
    case 'boolean': { const t = forme(cellule); return ok(['oui', 'vrai', 'true', 'yes', 'x', 'ok', '1'].includes(t) || /^[✓✔]$/.test(String(cellule)) ? true : ['non', 'faux', 'false', 'no', '0'].includes(t) ? false : null, 'oui ou non'); }
    case 'date': return ok(dateLue(cellule), 'une date');
    case 'time': return ok(heureLue(cellule), 'une heure');
    case 'datetime': { const [, d, h] = /^(\S+)(?: à |T| )(\S+?)(?:Z)?$/.exec(String(cellule)) ?? []; const [jour, heure] = [d && dateLue(d), h && heureLue(h)]; return ok(jour && heure ? `${jour}T${heure}` : null, 'une date et une heure'); }
    case 'enum': return ok(champ.options.find((o) => [o.valeur, o.libelle].some((x) => forme(x) === forme(cellule)))?.valeur, 'un choix de la liste');
    case 'relation': return ok(champ.options.find((o) => [o.libelle, o.libelle.replace(/ \([^)]*\)$/, ''), typeof o.valeur === 'string' ? o.valeur : ''].some((x) => x && forme(x) === forme(cellule)))?.valeur, 'parmi les enregistrements d\'essai');
    default: return { valeur: String(cellule) };
  }
}

/** Champ que nomme un titre de colonne : même libellé, ou même nom. */
export const champDuTitre = (champs, titre) => champs.find((c) => forme(c.label) === forme(titre) || forme(c.nom) === forme(titre))?.nom ?? null;

/** Champs d'un objet qu'une cellule peut remplir. */
export const champsACollerDe = (espace, module, entite) => champsDe(espace, lecteurAvecCatalogue(espace), module, entite).filter((c) => !c.lecture && !['lignes', 'relations'].includes(c.type));

/**
 * Enregistrements tirés de rangées : `colonnes` nomme le champ de chaque place, ou null. Une ligne dont un champ
 * obligatoire manque ou ne se lit pas n'est pas ajoutée ; un champ facultatif illisible est laissé vide. Rend
 * { operations, ecartees: [{ ligne, raison }], videes: [{ ligne, raison }], trop }.
 */
export function enregistrementsDesRangees(espace, { module, entite, colonnes, rangees }) {
  const fiche = ficheDesDonnees(espace, module, entite);
  const champs = new Map(champsACollerDe(espace, module, entite).map((c) => [c.nom, c]));
  const lire = lecteurAvecCatalogue(espace);
  const nom = nommant(lire(`modules/${module}/domain.json`)?.entities?.[entite]);
  const cle = fiche.cleMetier;
  const connus = enregistrementsDe(espace, module, entite).map((e) => e.valeurs);
  const cles = new Set(connus.map((v) => v[cle]).filter((x) => x !== undefined).map(String));
  const renvois = connus.map((v) => v._ref).filter(Boolean);
  const [operations, ecartees, videes] = [[], [], []];
  rangees.slice(0, LIGNES_GARDEES).forEach((rangee, i) => {
    const valeurs = {};
    const fautes = [];
    colonnes.forEach((n, k) => {
      const champ = champs.get(n);
      if (!champ || vide(rangee[k])) return;
      const r = valeurDeCellule(champ, rangee[k]);
      if ('valeur' in r) valeurs[n] = r.valeur; else fautes.push([champ, r.refus]);
    });
    const manque = [...champs.values()].find((c) => c.requis && valeurs[c.nom] === undefined);
    const raison = !Object.keys(valeurs).length ? 'aucune valeur lisible'
      : manque ? fautes.find(([c]) => c === manque)?.[1] ?? `${manque.label} manque`
        : cle && valeurs[cle] === undefined ? `${champs.get(cle)?.label ?? cle} manque` : cle && cles.has(String(valeurs[cle])) ? `${champs.get(cle)?.label ?? cle} « ${valeurs[cle]} » existe déjà` : null;
    if (raison) { ecartees.push({ ligne: i + 1, raison }); return; }
    fautes.forEach(([, r]) => videes.push({ ligne: i + 1, raison: r }));
    if (cle) cles.add(String(valeurs[cle]));
    else { const ref = libre(nomTechnique(valeurs[nom] ?? fiche.label) ?? 'enregistrement', renvois, '-'); renvois.push(ref); valeurs._ref = ref; }
    const { _ref, ...reste } = valeurs;
    operations.push({ op: 'ajouterEnregistrement', ...(fiche.jeux ? { module, jeu: fiche.jeux.sample, entite, sorte: 'sample' } : { entite: `${module}:${entite}` }), valeurs: { ...(_ref ? { _ref } : {}), ...reste } });
  });
  return { operations, ecartees, videes, trop: Math.max(0, rangees.length - LIGNES_GARDEES) };
}
